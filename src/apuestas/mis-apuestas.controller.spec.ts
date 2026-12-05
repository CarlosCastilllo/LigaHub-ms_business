import { jest } from '@jest/globals';
import { ArgumentMetadata, BadRequestException, ValidationPipe } from '@nestjs/common';
import type { MiAficionadoService } from '../aficionados/mi-aficionado/mi-aficionado.service';
import { Equipo } from '../equipos/entities/equipo.entity';
import { MetodoPagoAficionado } from '../metodos-pago-aficionado/entities/metodo-pago-aficionado.entity';
import { MetodoPago } from '../metodos-pago/entities/metodo-pago.entity';
import { EstadoPartido, Partido } from '../partidos/entities/partido.entity';
import type { ApuestaNotificacionesService } from './apuesta-notificaciones.service';
import type { ApuestasService } from './apuestas.service';
import { CreateMiApuestaDto } from './dto/create-mi-apuesta.dto';
import {
  Apuesta,
  EstadoApuesta,
  MotivoAnulacionApuesta,
  PronosticoApuesta,
} from './entities/apuesta.entity';
import { MisApuestasController } from './mis-apuestas.controller';

describe('MisApuestasController (HU-GC-11)', () => {
  const userId = 42;
  const aficionadoId = 'aficionado-propio';
  const partidoId = '550e8400-e29b-41d4-a716-446655440060';
  const metodoId = '550e8400-e29b-41d4-a716-446655440120';
  const apuestaId = '550e8400-e29b-41d4-a716-446655440095';
  const futuro = new Date(Date.now() + 86_400_000);

  const dto = {
    partido_id: partidoId,
    pronostico: PronosticoApuesta.EMPATE,
    monto: 10000,
    metodo_pago_aficionado_id: metodoId,
  };

  function apuesta(cambios: Partial<Apuesta> = {}): Apuesta {
    return Object.assign(new Apuesta(), {
      id: apuestaId,
      fecha_apuesta: new Date('2026-11-20T10:00:00Z'),
      monto: 10000,
      pronostico: PronosticoApuesta.EMPATE,
      cuota: 3.2,
      estado: EstadoApuesta.PENDIENTE,
      valor_liquidado: null,
      fecha_liquidacion: null,
      motivo_anulacion: null,
      partido: Object.assign(new Partido(), {
        id: partidoId,
        fecha_hora: futuro,
        estado: EstadoPartido.PROGRAMADO,
        equipo_local: Object.assign(new Equipo(), { nombre: 'Tigres' }),
        equipo_visitante: Object.assign(new Equipo(), { nombre: 'Leones' }),
      }),
      metodo_pago_aficionado: Object.assign(new MetodoPagoAficionado(), {
        id: metodoId,
        referencia: '**** 4242',
        metodo_pago: Object.assign(new MetodoPago(), { nombre: 'Visa' }),
      }),
      ...cambios,
    });
  }

  const resolverAficionado = jest.fn<any>();
  const service = {
    apostar: jest.fn<any>(),
    cancelar: jest.fn<any>(),
    findByAficionado: jest.fn<any>(),
    partidosApostables: jest.fn<any>(),
    resumen: jest.fn<any>(),
  };
  const notificaciones = {
    notificarRegistro: jest.fn<any>(),
    notificarLiquidacion: jest.fn<any>(),
  };
  const controller = new MisApuestasController(
    { resolverAficionado } as unknown as MiAficionadoService,
    service as unknown as ApuestasService,
    notificaciones as unknown as ApuestaNotificacionesService,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    resolverAficionado.mockResolvedValue({ id: aficionadoId });
    notificaciones.notificarRegistro.mockResolvedValue(undefined);
    notificaciones.notificarLiquidacion.mockResolvedValue(0);
  });

  it('apuesta a nombre del aficionado de la sesión y le avisa por correo', async () => {
    service.apostar.mockResolvedValue(apuesta());

    const result = await controller.apostar(userId, dto);

    expect(resolverAficionado).toHaveBeenCalledWith(userId);
    expect(service.apostar).toHaveBeenCalledWith(aficionadoId, dto);
    expect(notificaciones.notificarRegistro).toHaveBeenCalledWith(apuestaId);
    expect(result).toEqual(
      expect.objectContaining({
        id: apuestaId,
        cuota: 3.2,
        ganancia_potencial: 32000,
        estado: EstadoApuesta.PENDIENTE,
        cancelable: true,
        valor_liquidado: null,
        metodo_pago_nombre: 'Visa',
      }),
    );
  });

  it('un fallo del correo no hace fallar la apuesta', async () => {
    service.apostar.mockResolvedValue(apuesta());
    notificaciones.notificarRegistro.mockRejectedValue(new Error('caído'));

    await expect(controller.apostar(userId, dto)).resolves.toBeDefined();
  });

  it('cancela la apuesta propia y avisa la anulación', async () => {
    service.cancelar.mockResolvedValue(
      apuesta({
        estado: EstadoApuesta.ANULADA,
        valor_liquidado: 10000,
        motivo_anulacion: MotivoAnulacionApuesta.CANCELADA_POR_AFICIONADO,
      }),
    );

    const result = await controller.cancelar(userId, apuestaId);

    expect(service.cancelar).toHaveBeenCalledWith(apuestaId, aficionadoId);
    expect(notificaciones.notificarLiquidacion).toHaveBeenCalledWith([apuestaId]);
    expect(result).toEqual(
      expect.objectContaining({
        estado: EstadoApuesta.ANULADA,
        valor_liquidado: 10000,
        cancelable: false,
      }),
    );
  });

  it('marca como no cancelable una apuesta de un partido en juego', async () => {
    service.findByAficionado.mockResolvedValue([
      apuesta({
        partido: Object.assign(new Partido(), {
          id: partidoId,
          fecha_hora: new Date('2026-01-01T00:00:00Z'),
          estado: EstadoPartido.EN_JUEGO,
        }),
      }),
    ]);

    const [result] = await controller.findMine(userId);

    expect(result.cancelable).toBe(false);
  });

  it('consulta el resumen solo del aficionado de la sesión', async () => {
    service.resumen.mockResolvedValue({ ganancia_neta: 5000 });

    await expect(controller.resumen(userId)).resolves.toEqual({
      ganancia_neta: 5000,
    });
    expect(service.resumen).toHaveBeenCalledWith(aficionadoId);
  });

  describe('CreateMiApuestaDto', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const metadata: ArgumentMetadata = {
      type: 'body',
      metatype: CreateMiApuestaDto,
    };
    const validar = (body: object) => pipe.transform(body, metadata);

    it('acepta montos entre 10.000 y 1.000.000', async () => {
      await expect(validar({ ...dto, monto: 10000 })).resolves.toBeDefined();
      await expect(validar({ ...dto, monto: 1000000 })).resolves.toBeDefined();
    });

    it.each([9999, 1000001, 0, -5])('rechaza el monto %d', async (monto) => {
      await expect(validar({ ...dto, monto })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it.each(['cuota', 'estado', 'aficionado_id'])(
      'rechaza que el cliente envíe %s',
      async (campo) => {
        await expect(
          validar({ ...dto, [campo]: campo === 'cuota' ? 50 : 'x' }),
        ).rejects.toBeInstanceOf(BadRequestException);
      },
    );
  });
});
