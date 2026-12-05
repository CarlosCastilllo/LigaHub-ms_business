import { jest } from '@jest/globals';
import { Repository } from 'typeorm';
import { Aficionado } from '../aficionados/entities/aficionado.entity';
import { Anotacion } from '../anotaciones/entities/anotacion.entity';
import type { NotificationsClient } from '../common/notifications/notifications.client';
import { Equipo } from '../equipos/entities/equipo.entity';
import { MetodoPagoAficionado } from '../metodos-pago-aficionado/entities/metodo-pago-aficionado.entity';
import { MetodoPago } from '../metodos-pago/entities/metodo-pago.entity';
import { EstadoPartido, Partido } from '../partidos/entities/partido.entity';
import { ApuestaNotificacionesService } from './apuesta-notificaciones.service';
import {
  Apuesta,
  EstadoApuesta,
  MotivoAnulacionApuesta,
  PronosticoApuesta,
} from './entities/apuesta.entity';

describe('ApuestaNotificacionesService (HU-GC-11)', () => {
  const local = Object.assign(new Equipo(), { id: 'l', nombre: 'Once Caldas' });
  const visitante = Object.assign(new Equipo(), { id: 'v', nombre: 'Manizales FC' });

  function apuesta(cambios: Partial<Apuesta> = {}): Apuesta {
    return Object.assign(new Apuesta(), {
      id: 'apuesta-1',
      monto: 20000,
      cuota: 2.5,
      pronostico: PronosticoApuesta.LOCAL,
      estado: EstadoApuesta.PENDIENTE,
      valor_liquidado: null,
      motivo_anulacion: null,
      aficionado: Object.assign(new Aficionado(), {
        nombre: 'Ana',
        email: 'ana@example.com',
      }),
      partido: Object.assign(new Partido(), {
        estado: EstadoPartido.PROGRAMADO,
        fecha_hora: new Date('2026-12-06T01:00:00.000Z'),
        equipo_local: local,
        equipo_visitante: visitante,
        anotaciones: [],
      }),
      metodo_pago_aficionado: Object.assign(new MetodoPagoAficionado(), {
        referencia: '**** 4242',
        metodo_pago: Object.assign(new MetodoPago(), { nombre: 'Visa' }),
      }),
      ...cambios,
    });
  }

  let repo: { findOne: jest.Mock<any>; find: jest.Mock<any> };
  let client: {
    enviarApuestaRegistrada: jest.Mock<any>;
    enviarApuestaLiquidada: jest.Mock<any>;
  };
  let service: ApuestaNotificacionesService;

  beforeEach(() => {
    repo = { findOne: jest.fn<any>(), find: jest.fn<any>() };
    client = {
      enviarApuestaRegistrada: jest.fn<any>().mockResolvedValue(true),
      enviarApuestaLiquidada: jest.fn<any>().mockResolvedValue(true),
    };
    service = new ApuestaNotificacionesService(
      repo as unknown as Repository<Apuesta>,
      client as unknown as NotificationsClient,
    );
  });

  it('avisa el registro con la selección, la cuota y el método de pago', async () => {
    repo.findOne.mockResolvedValue(apuesta());

    await service.notificarRegistro('apuesta-1');

    expect(client.enviarApuestaRegistrada).toHaveBeenCalledWith(
      { email: 'ana@example.com', nombre: 'Ana' },
      {
        codigo: 'apuesta-1',
        equipo_local: 'Once Caldas',
        equipo_visitante: 'Manizales FC',
        fecha_hora: '2026-12-06T01:00:00.000Z',
        seleccion: 'Gana Once Caldas',
        monto: 20000,
        cuota: 2.5,
        ganancia_potencial: 50000,
        metodo_pago: 'Visa · **** 4242',
      },
    );
  });

  it('avisa la apuesta ganada con el marcador oficial', async () => {
    const gol = Object.assign(new Anotacion(), { equipo: local });
    const ganada = apuesta({
      estado: EstadoApuesta.GANADA,
      valor_liquidado: 50000,
    });
    Object.assign(ganada.partido, {
      estado: EstadoPartido.FINALIZADO,
      anotaciones: [gol],
    });
    repo.find.mockResolvedValue([ganada]);

    await expect(service.notificarLiquidacion(['apuesta-1'])).resolves.toBe(1);
    expect(client.enviarApuestaLiquidada).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        estado: 'GANADA',
        valor_liquidado: 50000,
        marcador: 'Once Caldas 1 - 0 Manizales FC',
        motivo: null,
      }),
    );
  });

  it('avisa la anulación con el motivo y sin marcador', async () => {
    repo.find.mockResolvedValue([
      apuesta({
        estado: EstadoApuesta.ANULADA,
        valor_liquidado: 20000,
        motivo_anulacion: MotivoAnulacionApuesta.PARTIDO_CANCELADO,
        pronostico: PronosticoApuesta.EMPATE,
      }),
    ]);

    await service.notificarLiquidacion(['apuesta-1']);

    expect(client.enviarApuestaLiquidada).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        estado: 'ANULADA',
        seleccion: 'Empate',
        motivo: 'El partido fue cancelado',
        marcador: null,
      }),
    );
  });

  it('no envía nada por apuestas pendientes ni sin ids', async () => {
    repo.find.mockResolvedValue([apuesta()]);

    await expect(service.notificarLiquidacion([])).resolves.toBe(0);
    await expect(service.notificarLiquidacion(['apuesta-1'])).resolves.toBe(0);
    expect(client.enviarApuestaLiquidada).not.toHaveBeenCalled();
  });
});
