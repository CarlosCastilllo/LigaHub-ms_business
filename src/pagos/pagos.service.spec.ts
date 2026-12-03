import { jest } from '@jest/globals';
import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EntityManager, Repository } from 'typeorm';
import { Aficionado } from '../aficionados/entities/aficionado.entity';
import { Boleta, EstadoBoleta } from '../boletas/entities/boleta.entity';
import { NotificationsClient } from '../common/notifications/notifications.client';
import { Equipo } from '../equipos/entities/equipo.entity';
import { Escenario } from '../escenarios/entities/escenario.entity';
import { Localidad } from '../localidades/entities/localidad.entity';
import { Partido } from '../partidos/entities/partido.entity';
import { EstadoPago, Pago } from './entities/pago.entity';
import { calcularFirmaEpayco } from './epayco/epayco-firma';
import { ConfiguracionEpayco, EpaycoClient } from './epayco/epayco.client';
import { PagosService } from './pagos.service';

type AnyFn = (...args: unknown[]) => unknown;

describe('PagosService (HU-GE-04)', () => {
  const pagoId = '550e8400-e29b-41d4-a716-446655440070';
  const boletaId = '550e8400-e29b-41d4-a716-446655440090';
  const config: ConfiguracionEpayco = {
    custIdCliente: '9999',
    pKey: 'llave-secreta',
    publicKey: 'pub',
    privateKey: 'priv',
    test: true,
    publicBaseUrl: 'https://liga.ngrok-free.app',
    frontendOrigin: 'http://localhost:3000',
  };

  let pago: Pago;
  let boleta: Boleta;
  let manager: {
    findOne: jest.Mock<AnyFn>;
    save: jest.Mock<AnyFn>;
    update: jest.Mock<AnyFn>;
    count: jest.Mock<AnyFn>;
  };
  let pagosRepository: {
    find: jest.Mock<AnyFn>;
    findOne: jest.Mock<AnyFn>;
    update: jest.Mock<AnyFn>;
    manager: { transaction: jest.Mock<AnyFn> };
  };
  let boletasRepository: { findOne: jest.Mock<AnyFn> };
  let epayco: { configuracion: jest.Mock<AnyFn>; crearSesion: jest.Mock<AnyFn> };
  let notifications: { enviarBoletaPagada: jest.Mock<AnyFn> };
  let service: PagosService;

  function confirmacion(campos: Record<string, string> = {}) {
    const base = {
      x_ref_payco: '123456',
      x_transaction_id: 'tx-789',
      x_amount: '45000.00',
      x_currency_code: 'COP',
      x_id_invoice: pagoId,
      x_cod_response: '1',
      x_response: 'Aceptada',
      x_franchise: 'VS',
      ...campos,
    };
    return {
      ...base,
      x_signature: calcularFirmaEpayco(config.custIdCliente, config.pKey, base),
      ...(campos.x_signature ? { x_signature: campos.x_signature } : {}),
    };
  }

  beforeEach(() => {
    pago = Object.assign(new Pago(), {
      id: pagoId,
      boleta_id: boletaId,
      monto: 45000,
      moneda: 'COP',
      estado: EstadoPago.PENDIENTE,
      fecha_vencimiento: new Date(Date.now() + 10 * 60 * 1000),
    });
    boleta = Object.assign(new Boleta(), {
      id: boletaId,
      estado: EstadoBoleta.PENDIENTE_PAGO,
      precio: 45000,
      partido: Object.assign(new Partido(), {
        id: 'partido-1',
        fecha_hora: new Date('2026-12-06T01:00:00Z'),
        equipo_local: Object.assign(new Equipo(), { nombre: 'Tigres' }),
        equipo_visitante: Object.assign(new Equipo(), { nombre: 'Leones' }),
        escenario: Object.assign(new Escenario(), { nombre: 'Estadio' }),
      }),
      localidad: Object.assign(new Localidad(), {
        id: 'localidad-1',
        nombre: 'Oriental',
        capacidad: 10,
      }),
      aficionado: Object.assign(new Aficionado(), {
        email: 'ana@example.com',
        nombre: 'Ana',
      }),
    });
    manager = {
      findOne: jest.fn<AnyFn>(async (entity: unknown) => {
        if (entity === Pago) return pago;
        if (entity === Boleta) return boleta;
        if (entity === Localidad) return boleta.localidad;
        return null;
      }),
      save: jest.fn<AnyFn>(async (entity: unknown) => entity),
      update: jest.fn<AnyFn>(async () => ({})),
      count: jest.fn<AnyFn>(async () => 0),
    };
    pagosRepository = {
      find: jest.fn<AnyFn>(async () => []),
      findOne: jest.fn<AnyFn>(async () => pago),
      update: jest.fn<AnyFn>(async () => ({})),
      manager: {
        transaction: jest.fn<AnyFn>(async (cb: unknown) =>
          (cb as (m: EntityManager) => Promise<unknown>)(
            manager as unknown as EntityManager,
          ),
        ),
      },
    };
    boletasRepository = { findOne: jest.fn<AnyFn>(async () => boleta) };
    epayco = {
      configuracion: jest.fn<AnyFn>(() => config),
      crearSesion: jest.fn<AnyFn>(async () => 'sesion-1'),
    };
    notifications = { enviarBoletaPagada: jest.fn<AnyFn>(async () => true) };
    service = new PagosService(
      pagosRepository as unknown as Repository<Pago>,
      boletasRepository as unknown as Repository<Boleta>,
      epayco as unknown as EpaycoClient,
      notifications as unknown as NotificationsClient,
    );
  });

  describe('confirmación de ePayco (webhook)', () => {
    it('approves the payment, activates the boleta and sends the email', async () => {
      await expect(service.confirmarEpayco(confirmacion())).resolves.toEqual({
        message: 'Confirmación de ePayco registrada',
      });

      expect(pago.estado).toBe(EstadoPago.APROBADO);
      expect(pago.ref_payco).toBe('123456');
      expect(pago.transaction_id).toBe('tx-789');
      expect(pago.cod_respuesta).toBe(1);
      expect(pago.franquicia).toBe('VS');
      expect(pago.fecha_confirmacion).toBeInstanceOf(Date);
      expect(pago.respuesta_raw).toMatchObject({ x_ref_payco: '123456' });
      expect(boleta.estado).toBe(EstadoBoleta.ACTIVA);
      expect(manager.findOne).toHaveBeenCalledWith(Pago, {
        where: { id: pagoId },
        lock: { mode: 'pessimistic_write' },
      });
      await new Promise(process.nextTick);
      expect(notifications.enviarBoletaPagada).toHaveBeenCalledWith(
        { email: 'ana@example.com', nombre: 'Ana' },
        expect.objectContaining({
          codigo: boletaId,
          equipo_local: 'Tigres',
          localidad: 'Oriental',
          precio: 45000,
          ref_payco: '123456',
        }),
      );
    });

    it('rejects a request whose signature was not made with our P_KEY', async () => {
      await expect(
        service.confirmarEpayco(confirmacion({ x_signature: 'f'.repeat(64) })),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(manager.save).not.toHaveBeenCalled();
      expect(pago.estado).toBe(EstadoPago.PENDIENTE);
    });

    it('rejects an amount different from the registered payment', async () => {
      await expect(
        service.confirmarEpayco(confirmacion({ x_amount: '100.00' })),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('rejects an incomplete confirmation', async () => {
      const { x_ref_payco: _omitido, ...incompleta } = confirmacion();

      await expect(service.confirmarEpayco(incompleta)).rejects.toThrow(
        'x_ref_payco',
      );
    });

    it('returns 404 for an unknown invoice', async () => {
      manager.findOne.mockResolvedValue(null);

      await expect(service.confirmarEpayco(confirmacion())).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('is idempotent: a repeated approval changes nothing and sends no email', async () => {
      pago.estado = EstadoPago.APROBADO;

      await service.confirmarEpayco(confirmacion());

      expect(manager.save).not.toHaveBeenCalled();
      expect(notifications.enviarBoletaPagada).not.toHaveBeenCalled();
    });

    it('annuls the boleta when ePayco rejects the payment', async () => {
      await service.confirmarEpayco(
        confirmacion({ x_cod_response: '2', x_response: 'Rechazada' }),
      );

      expect(pago.estado).toBe(EstadoPago.RECHAZADO);
      expect(boleta.estado).toBe(EstadoBoleta.ANULADA);
      expect(notifications.enviarBoletaPagada).not.toHaveBeenCalled();
    });

    it('marks a failed transaction as FALLIDO', async () => {
      await service.confirmarEpayco(confirmacion({ x_cod_response: '4' }));

      expect(pago.estado).toBe(EstadoPago.FALLIDO);
      expect(boleta.estado).toBe(EstadoBoleta.ANULADA);
    });

    it('keeps the reservation one more day while ePayco reports it pending', async () => {
      await service.confirmarEpayco(confirmacion({ x_cod_response: '3' }));

      expect(pago.estado).toBe(EstadoPago.PENDIENTE);
      expect(boleta.estado).toBe(EstadoBoleta.PENDIENTE_PAGO);
      expect(pago.fecha_vencimiento.getTime()).toBeGreaterThan(
        Date.now() + 23 * 60 * 60 * 1000,
      );
    });

    it('reactivates an expired reservation if there is still room', async () => {
      pago.estado = EstadoPago.EXPIRADO;
      boleta.estado = EstadoBoleta.ANULADA;

      await service.confirmarEpayco(confirmacion());

      expect(pago.estado).toBe(EstadoPago.APROBADO);
      expect(boleta.estado).toBe(EstadoBoleta.ACTIVA);
    });

    it('records the approval but leaves the boleta annulled if the localidad sold out', async () => {
      pago.estado = EstadoPago.EXPIRADO;
      boleta.estado = EstadoBoleta.ANULADA;
      manager.count.mockResolvedValue(10);

      await service.confirmarEpayco(confirmacion());

      expect(pago.estado).toBe(EstadoPago.APROBADO);
      expect(boleta.estado).toBe(EstadoBoleta.ANULADA);
      expect(notifications.enviarBoletaPagada).not.toHaveBeenCalled();
    });
  });

  describe('checkout', () => {
    const reserva = () => ({
      boleta,
      pago,
      aficionado: boleta.aficionado,
    });

    it('creates the ePayco session with the server-side amount', async () => {
      await expect(service.iniciarCheckout(reserva())).resolves.toEqual({
        session_id: 'sesion-1',
        test: true,
      });
      expect(epayco.crearSesion).toHaveBeenCalledWith({
        invoice: pagoId,
        monto: 45000,
        descripcion: 'Boleta Tigres vs Leones - Oriental',
        boletaId,
        comprador: { email: 'ana@example.com', nombre: 'Ana' },
      });
      expect(pagosRepository.update).toHaveBeenCalledWith(pagoId, {
        session_id: 'sesion-1',
      });
    });

    it('releases the seat if ePayco does not create the session', async () => {
      epayco.crearSesion.mockRejectedValue(
        new ServiceUnavailableException('ePayco caído'),
      );

      await expect(service.iniciarCheckout(reserva())).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(manager.update).toHaveBeenCalledWith(
        Pago,
        { id: pagoId },
        { estado: EstadoPago.FALLIDO },
      );
      expect(manager.update).toHaveBeenCalledWith(
        Boleta,
        { id: boletaId, estado: EstadoBoleta.PENDIENTE_PAGO },
        { estado: EstadoBoleta.ANULADA },
      );
    });
  });

  describe('reservas vencidas', () => {
    it('expires unpaid reservations and frees their seats', async () => {
      pagosRepository.find.mockResolvedValue([pago]);

      await expect(service.liberarReservasVencidas()).resolves.toBe(1);
      expect(manager.update).toHaveBeenCalledTimes(2);
    });

    it('does nothing when no reservation expired', async () => {
      await expect(service.liberarReservasVencidas()).resolves.toBe(0);
      expect(pagosRepository.manager.transaction).not.toHaveBeenCalled();
    });
  });

  it('returns 404 for a payment of another fan', async () => {
    pagosRepository.findOne.mockResolvedValue(null);

    await expect(service.findOwned(pagoId, 'otro')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(pagosRepository.findOne).toHaveBeenCalledWith({
      where: { id: pagoId, boleta: { aficionado: { id: 'otro' } } },
    });
  });
});
