import { jest } from '@jest/globals';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Anotacion } from '../anotaciones/entities/anotacion.entity';
import { Equipo } from '../equipos/entities/equipo.entity';
import { EstadoPartido, Partido } from '../partidos/entities/partido.entity';
import type { ApuestaNotificacionesService } from './apuesta-notificaciones.service';
import { ApuestasLiquidacionService } from './apuestas-liquidacion.service';
import {
  Apuesta,
  EstadoApuesta,
  MotivoAnulacionApuesta,
  PronosticoApuesta,
} from './entities/apuesta.entity';

describe('ApuestasLiquidacionService (HU-GC-11)', () => {
  const partidoId = '550e8400-e29b-41d4-a716-446655440060';
  const localId = 'equipo-local';
  const visitanteId = 'equipo-visitante';

  let apuestasRepository: { find: jest.Mock<any>; update: jest.Mock<any> };
  let partidosRepository: { findOne: jest.Mock<any> };
  let notificaciones: { notificarLiquidacion: jest.Mock<any> };
  let service: ApuestasLiquidacionService;

  function gol(equipoId: string): Anotacion {
    return Object.assign(new Anotacion(), {
      equipo: Object.assign(new Equipo(), { id: equipoId }),
    });
  }

  function partido(
    estado: EstadoPartido,
    goles: { local: number; visitante: number } = { local: 0, visitante: 0 },
  ): Partido {
    return Object.assign(new Partido(), {
      id: partidoId,
      estado,
      equipo_local: Object.assign(new Equipo(), { id: localId }),
      equipo_visitante: Object.assign(new Equipo(), { id: visitanteId }),
      anotaciones: [
        ...Array.from({ length: goles.local }, () => gol(localId)),
        ...Array.from({ length: goles.visitante }, () => gol(visitanteId)),
      ],
    });
  }

  function apuesta(
    id: string,
    pronostico: PronosticoApuesta,
    monto: number,
    cuota: number,
  ): Apuesta {
    return Object.assign(new Apuesta(), {
      id,
      pronostico,
      monto,
      cuota,
      estado: EstadoApuesta.PENDIENTE,
    });
  }

  const apuestas = () => [
    apuesta('a-local', PronosticoApuesta.LOCAL, 20000, 1.85),
    apuesta('a-empate', PronosticoApuesta.EMPATE, 10000, 3),
    apuesta('a-visitante', PronosticoApuesta.VISITANTE, 50000, 4.5),
  ];

  function cambiosDe(id: string) {
    const llamada = apuestasRepository.update.mock.calls.find(
      ([where]) => (where as { id: string }).id === id,
    );
    return llamada?.[1];
  }

  beforeEach(() => {
    apuestasRepository = {
      find: jest.fn<any>().mockResolvedValue(apuestas()),
      update: jest.fn<any>().mockResolvedValue({ affected: 1 }),
    };
    partidosRepository = { findOne: jest.fn<any>() };
    notificaciones = {
      notificarLiquidacion: jest.fn<any>().mockResolvedValue(0),
    };
    service = new ApuestasLiquidacionService(
      apuestasRepository as unknown as Repository<Apuesta>,
      partidosRepository as unknown as Repository<Partido>,
      notificaciones as unknown as ApuestaNotificacionesService,
    );
  });

  it('gana el local: paga monto x cuota guardada y las demás pagan 0', async () => {
    partidosRepository.findOne.mockResolvedValue(
      partido(EstadoPartido.FINALIZADO, { local: 2, visitante: 1 }),
    );

    const result = await service.liquidarPartido(partidoId);

    expect(result).toEqual({
      partido_id: partidoId,
      resultado: PronosticoApuesta.LOCAL,
      liquidadas: 3,
      ganadas: 1,
      perdidas: 2,
      anuladas: 0,
    });
    expect(cambiosDe('a-local')).toEqual(
      expect.objectContaining({
        estado: EstadoApuesta.GANADA,
        valor_liquidado: 37000,
        motivo_anulacion: null,
      }),
    );
    expect(cambiosDe('a-empate')).toEqual(
      expect.objectContaining({ estado: EstadoApuesta.PERDIDA, valor_liquidado: 0 }),
    );
    expect(cambiosDe('a-visitante')).toEqual(
      expect.objectContaining({ estado: EstadoApuesta.PERDIDA, valor_liquidado: 0 }),
    );
    expect(notificaciones.notificarLiquidacion).toHaveBeenCalledWith([
      'a-local',
      'a-empate',
      'a-visitante',
    ]);
  });

  it('sin goles el resultado es empate', async () => {
    partidosRepository.findOne.mockResolvedValue(partido(EstadoPartido.FINALIZADO));

    const result = await service.liquidarPartido(partidoId);

    expect(result.resultado).toBe(PronosticoApuesta.EMPATE);
    expect(cambiosDe('a-empate')).toEqual(
      expect.objectContaining({ estado: EstadoApuesta.GANADA, valor_liquidado: 30000 }),
    );
  });

  it('gana el visitante', async () => {
    partidosRepository.findOne.mockResolvedValue(
      partido(EstadoPartido.FINALIZADO, { local: 0, visitante: 3 }),
    );

    await service.liquidarPartido(partidoId);

    expect(cambiosDe('a-visitante')).toEqual(
      expect.objectContaining({ estado: EstadoApuesta.GANADA, valor_liquidado: 225000 }),
    );
  });

  it('solo actualiza apuestas pendientes (no liquida dos veces)', async () => {
    partidosRepository.findOne.mockResolvedValue(partido(EstadoPartido.FINALIZADO));
    // Otra ejecución ya liquidó la primera apuesta.
    apuestasRepository.update
      .mockResolvedValueOnce({ affected: 0 })
      .mockResolvedValue({ affected: 1 });

    const result = await service.liquidarPartido(partidoId);

    expect(apuestasRepository.find).toHaveBeenCalledWith({
      where: { partido: { id: partidoId }, estado: EstadoApuesta.PENDIENTE },
    });
    for (const [where] of apuestasRepository.update.mock.calls) {
      expect(where).toEqual(
        expect.objectContaining({ estado: EstadoApuesta.PENDIENTE }),
      );
    }
    expect(result.liquidadas).toBe(2);
    expect(notificaciones.notificarLiquidacion).toHaveBeenCalledWith([
      'a-empate',
      'a-visitante',
    ]);
  });

  it('no liquida si el partido no ha finalizado', async () => {
    partidosRepository.findOne.mockResolvedValue(partido(EstadoPartido.EN_JUEGO));

    await expect(service.liquidarPartido(partidoId)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.liquidar(partidoId)).rejects.toThrow(
      'solo se liquidan cuando el partido haya finalizado',
    );
    expect(apuestasRepository.update).not.toHaveBeenCalled();
  });

  it('partido cancelado: anula y devuelve el monto con el motivo', async () => {
    partidosRepository.findOne.mockResolvedValue(partido(EstadoPartido.CANCELADO));

    const result = await service.anularPartido(partidoId);

    expect(result).toEqual(
      expect.objectContaining({ resultado: null, liquidadas: 3, anuladas: 3 }),
    );
    expect(cambiosDe('a-visitante')).toEqual(
      expect.objectContaining({
        estado: EstadoApuesta.ANULADA,
        valor_liquidado: 50000,
        motivo_anulacion: MotivoAnulacionApuesta.PARTIDO_CANCELADO,
      }),
    );
  });

  it('liquidar() decide según el estado del partido', async () => {
    partidosRepository.findOne.mockResolvedValue(partido(EstadoPartido.CANCELADO));

    await expect(service.liquidar(partidoId)).resolves.toEqual(
      expect.objectContaining({ anuladas: 3 }),
    );
  });

  it('un fallo del correo no hace fallar la liquidación', async () => {
    partidosRepository.findOne.mockResolvedValue(partido(EstadoPartido.FINALIZADO));
    notificaciones.notificarLiquidacion.mockRejectedValue(new Error('caído'));

    await expect(service.liquidarPartido(partidoId)).resolves.toEqual(
      expect.objectContaining({ liquidadas: 3 }),
    );
  });

  it('responde 404 si el partido no existe', async () => {
    partidosRepository.findOne.mockResolvedValue(null);

    await expect(service.liquidar(partidoId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
