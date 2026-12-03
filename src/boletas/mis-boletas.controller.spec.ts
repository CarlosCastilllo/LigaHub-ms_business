import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
  ValidationPipe,
} from '@nestjs/common';
import { EstadoPago, Pago } from '../pagos/entities/pago.entity';
import type { PagosService } from '../pagos/pagos.service';
import type { MiAficionadoService } from '../aficionados/mi-aficionado/mi-aficionado.service';
import { Equipo } from '../equipos/entities/equipo.entity';
import { Escenario } from '../escenarios/entities/escenario.entity';
import { Localidad } from '../localidades/entities/localidad.entity';
import { EstadoPartido, Partido } from '../partidos/entities/partido.entity';
import type { BoletasService } from './boletas.service';
import { CreateMiBoletaDto } from './dto/create-mi-boleta.dto';
import { Boleta, EstadoBoleta } from './entities/boleta.entity';
import { MisBoletasController } from './mis-boletas.controller';

describe('MisBoletasController', () => {
  const userId = 42;
  const aficionadoId = 'aficionado-propio';
  const partidoId = '550e8400-e29b-41d4-a716-446655440060';
  const localidadId = '550e8400-e29b-41d4-a716-446655440050';
  const dto = { partido_id: partidoId, localidad_id: localidadId };
  const boleta = Object.assign(new Boleta(), {
    id: 'boleta-propia',
    fecha_compra: new Date('2026-11-20T10:00:00Z'),
    precio: 45000,
    estado: EstadoBoleta.ACTIVA,
    partido: Object.assign(new Partido(), {
      id: partidoId,
      fecha_hora: new Date('2026-12-01T20:00:00Z'),
      estado: EstadoPartido.PROGRAMADO,
      equipo_local: Object.assign(new Equipo(), { nombre: 'Tigres' }),
      equipo_visitante: Object.assign(new Equipo(), { nombre: 'Leones' }),
      escenario: Object.assign(new Escenario(), { nombre: 'Estadio' }),
    }),
    localidad: Object.assign(new Localidad(), {
      id: localidadId,
      nombre: 'Oriental',
    }),
  });

  const pago = Object.assign(new Pago(), {
    id: 'pago-propio',
    estado: EstadoPago.PENDIENTE,
    monto: 45000,
    moneda: 'COP',
    ref_payco: null,
    respuesta: null,
    fecha_creacion: new Date('2026-11-20T10:00:00Z'),
    fecha_vencimiento: new Date('2026-11-20T10:30:00Z'),
    fecha_confirmacion: null,
  });

  const resolverAficionado = jest.fn<MiAficionadoService['resolverAficionado']>();
  const service = {
    reservarParaPago: jest.fn<BoletasService['reservarParaPago']>(),
    findByAficionado: jest.fn<BoletasService['findByAficionado']>(),
    findOwned: jest.fn<BoletasService['findOwned']>(),
    partidosDisponibles: jest.fn<BoletasService['partidosDisponibles']>(),
  };
  const pagos = {
    assertConfigurado: jest.fn<PagosService['assertConfigurado']>(),
    liberarReservasVencidas: jest.fn<PagosService['liberarReservasVencidas']>(),
    iniciarCheckout: jest.fn<PagosService['iniciarCheckout']>(),
    findOwned: jest.fn<PagosService['findOwned']>(),
  };
  const controller = new MisBoletasController(
    { resolverAficionado } as unknown as MiAficionadoService,
    service as unknown as BoletasService,
    pagos as unknown as PagosService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    resolverAficionado.mockResolvedValue(
      { id: aficionadoId } as Awaited<ReturnType<typeof resolverAficionado>>,
    );
    pagos.liberarReservasVencidas.mockResolvedValue(0);
  });

  it('reserves the boleta for the fan of the session and opens the ePayco checkout', async () => {
    const reservada = Object.assign(new Boleta(), boleta, {
      estado: EstadoBoleta.PENDIENTE_PAGO,
    });
    const reserva = {
      boleta: reservada,
      pago,
      aficionado: { id: aficionadoId },
    } as Awaited<ReturnType<typeof service.reservarParaPago>>;
    service.reservarParaPago.mockResolvedValue(reserva);
    pagos.iniciarCheckout.mockResolvedValue({ session_id: 'sesion-1', test: true });
    service.findOwned.mockResolvedValue(reservada);

    const result = await controller.comprar(userId, dto);

    expect(resolverAficionado).toHaveBeenCalledWith(userId);
    expect(pagos.assertConfigurado).toHaveBeenCalled();
    expect(pagos.liberarReservasVencidas).toHaveBeenCalled();
    expect(service.reservarParaPago).toHaveBeenCalledWith(
      aficionadoId,
      partidoId,
      localidadId,
    );
    expect(pagos.iniciarCheckout).toHaveBeenCalledWith(reserva);
    expect(service.findOwned).toHaveBeenCalledWith(boleta.id, aficionadoId);
    expect(result).toEqual({
      boleta: {
        id: boleta.id,
        fecha_compra: boleta.fecha_compra,
        precio: 45000,
        estado: EstadoBoleta.PENDIENTE_PAGO,
        partido: {
          id: partidoId,
          fecha_hora: boleta.partido.fecha_hora,
          estado: EstadoPartido.PROGRAMADO,
          equipo_local_nombre: 'Tigres',
          equipo_visitante_nombre: 'Leones',
        },
        escenario_nombre: 'Estadio',
        localidad_id: localidadId,
        localidad_nombre: 'Oriental',
      },
      pago: {
        id: 'pago-propio',
        estado: EstadoPago.PENDIENTE,
        monto: 45000,
        moneda: 'COP',
        ref_payco: null,
        respuesta: null,
        fecha_creacion: pago.fecha_creacion,
        fecha_vencimiento: pago.fecha_vencimiento,
        fecha_confirmacion: null,
      },
      checkout: { session_id: 'sesion-1', test: true },
    });
  });

  it('does not reserve anything when ePayco is not configured', async () => {
    pagos.assertConfigurado.mockImplementation(() => {
      throw new ServiceUnavailableException('sin configurar');
    });

    await expect(controller.comprar(userId, dto)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(service.reservarParaPago).not.toHaveBeenCalled();
  });

  it('propagates the sold-out conflict', async () => {
    service.reservarParaPago.mockRejectedValue(new ConflictException('agotada'));

    await expect(controller.comprar(userId, dto)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(pagos.iniciarCheckout).not.toHaveBeenCalled();
  });

  it('lists only the boletas of the fan of the session', async () => {
    service.findByAficionado.mockResolvedValue([boleta]);

    await expect(controller.findMine(userId)).resolves.toHaveLength(1);
    expect(service.findByAficionado).toHaveBeenCalledWith(aficionadoId);
  });

  it('returns the payment only to its owner', async () => {
    pagos.findOwned.mockResolvedValue(
      {} as Awaited<ReturnType<typeof pagos.findOwned>>,
    );

    await controller.miPago(userId, 'pago-propio');

    expect(pagos.findOwned).toHaveBeenCalledWith('pago-propio', aficionadoId);
  });

  it('returns 404 before reading boletas if the user is not a fan', async () => {
    resolverAficionado.mockRejectedValue(
      new NotFoundException('Tu usuario todavía no es aficionado'),
    );

    await expect(controller.findMine(userId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(service.findByAficionado).not.toHaveBeenCalled();
  });

  it('rejects owner, price and state fields in the purchase body', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    for (const extra of [
      { aficionado_id: aficionadoId },
      { precio: 1 },
      { estado: EstadoBoleta.USADA },
    ]) {
      await expect(
        pipe.transform(
          { ...dto, ...extra },
          { type: 'body', metatype: CreateMiBoletaDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });
});
