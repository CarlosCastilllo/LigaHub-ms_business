import { jest } from '@jest/globals';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { Repository } from 'typeorm';
import { PlantillaCancha } from '../../deportes/plantilla-cancha';
import { EquipoJugador } from '../../equipo-jugador/entities/equipo-jugador.entity';
import { EstadoPartido, Partido } from '../../partidos/entities/partido.entity';
import {
  PythonSimulatorProcess,
  PythonSimulatorRunner,
} from './python-simulator.runner';
import { SeguimientoSimulatorService } from './seguimiento-simulator.service';

describe('SeguimientoSimulatorService', () => {
  let service: SeguimientoSimulatorService;
  let partidosRepository: jest.Mocked<Pick<Repository<Partido>, 'findOne'>>;
  let equipoJugadorRepository: jest.Mocked<
    Pick<Repository<EquipoJugador>, 'find'>
  >;
  let runner: jest.Mocked<Pick<PythonSimulatorRunner, 'launch'>>;
  let child: ChildProcess;
  let kill: jest.Mock;

  const partidoId = '550e8400-e29b-41d4-a716-446655440213';
  const localId = '550e8400-e29b-41d4-a716-446655440214';
  const visitanteId = '550e8400-e29b-41d4-a716-446655440215';
  const jugadorId = '550e8400-e29b-41d4-a716-446655440210';
  const authorization = 'Bearer test-token';

  beforeEach(() => {
    partidosRepository = { findOne: jest.fn() };
    equipoJugadorRepository = { find: jest.fn() };
    runner = { launch: jest.fn<PythonSimulatorRunner['launch']>() };
    partidosRepository.findOne.mockResolvedValue(
      Object.assign(new Partido(), {
        id: partidoId,
        estado: EstadoPartido.EN_JUEGO,
        equipo_local: { id: localId },
        equipo_visitante: { id: visitanteId },
        pelota: { id: '550e8400-e29b-41d4-a716-446655440216' },
        fase: {
          torneo: {
            deporte: { plantilla_cancha: PlantillaCancha.FUTBOL },
          },
        },
      }),
    );
    equipoJugadorRepository.find.mockResolvedValue([
      Object.assign(new EquipoJugador(), {
        jugador: { id: jugadorId },
      }),
      Object.assign(new EquipoJugador(), {
        jugador: { id: jugadorId },
      }),
    ]);

    const emitter = new EventEmitter();
    kill = jest.fn(() => true);
    child = Object.assign(emitter, { kill }) as unknown as ChildProcess;
    runner.launch.mockReturnValue({
      process: child,
      ready: Promise.resolve(),
    } as PythonSimulatorProcess);

    service = new SeguimientoSimulatorService(
      partidosRepository as unknown as Repository<Partido>,
      equipoJugadorRepository as unknown as Repository<EquipoJugador>,
      runner as unknown as PythonSimulatorRunner,
    );
  });

  it('starts the simulator using active players and the match ball', async () => {
    await expect(service.iniciar(partidoId, authorization)).resolves.toEqual({
      partido_id: partidoId,
      estado: 'activo',
      jugadores: 1,
      pelota: true,
      plantilla_cancha: PlantillaCancha.FUTBOL,
      dimensiones_cancha: { largo_m: 105, ancho_m: 68 },
      sistema_coordenadas: {
        unidad: 'm',
        origen: 'esquina inferior izquierda',
        eje_x: 'largo',
        eje_y: 'ancho',
      },
    });

    expect(runner.launch).toHaveBeenCalledWith(
      partidoId,
      [jugadorId],
      '550e8400-e29b-41d4-a716-446655440216',
      PlantillaCancha.FUTBOL,
      'test-token',
    );
    await expect(service.estado(partidoId)).resolves.toEqual({
      partido_id: partidoId,
      activo: true,
      plantilla_cancha: PlantillaCancha.FUTBOL,
      dimensiones_cancha: { largo_m: 105, ancho_m: 68 },
      sistema_coordenadas: {
        unidad: 'm',
        origen: 'esquina inferior izquierda',
        eje_x: 'largo',
        eje_y: 'ancho',
      },
    });
  });

  it('rejects starting a simulator for a match that is not in progress', async () => {
    partidosRepository.findOne.mockResolvedValue(
      Object.assign(new Partido(), {
        id: partidoId,
        estado: EstadoPartido.PROGRAMADO,
        equipo_local: { id: localId },
        equipo_visitante: { id: visitanteId },
        fase: {
          torneo: {
            deporte: { plantilla_cancha: PlantillaCancha.FUTBOL },
          },
        },
      }),
    );

    await expect(
      service.iniciar(partidoId, authorization),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(runner.launch).not.toHaveBeenCalled();
  });

  it('rejects starting when the tournament sport has no supported court template', async () => {
    partidosRepository.findOne.mockResolvedValue(
      Object.assign(new Partido(), {
        id: partidoId,
        estado: EstadoPartido.EN_JUEGO,
        equipo_local: { id: localId },
        equipo_visitante: { id: visitanteId },
        fase: { torneo: { deporte: { plantilla_cancha: null } } },
      }),
    );

    await expect(service.iniciar(partidoId, authorization)).rejects.toThrow(
      'No se puede iniciar el seguimiento: el deporte del torneo no tiene una plantilla de cancha válida (FUTBOL, BALONCESTO o TENIS)',
    );
    expect(runner.launch).not.toHaveBeenCalled();
  });

  it('passes the tennis template and its dimensions to the simulator response', async () => {
    partidosRepository.findOne.mockResolvedValue(
      Object.assign(new Partido(), {
        id: partidoId,
        estado: EstadoPartido.EN_JUEGO,
        equipo_local: { id: localId },
        equipo_visitante: { id: visitanteId },
        pelota: { id: '550e8400-e29b-41d4-a716-446655440216' },
        fase: {
          torneo: {
            deporte: { plantilla_cancha: PlantillaCancha.TENIS },
          },
        },
      }),
    );

    await expect(service.iniciar(partidoId, authorization)).resolves.toEqual(
      expect.objectContaining({
        plantilla_cancha: PlantillaCancha.TENIS,
        dimensiones_cancha: {
          largo_m: 23.77,
          ancho_m: 10.97,
          ancho_individuales_m: 8.23,
          lineas_individuales_y_m: [1.37, 9.6],
          lineas_dobles_y_m: [0, 10.97],
        },
      }),
    );
    expect(runner.launch).toHaveBeenCalledWith(
      partidoId,
      [jugadorId],
      '550e8400-e29b-41d4-a716-446655440216',
      PlantillaCancha.TENIS,
      'test-token',
    );
  });

  it('reports a missing match without starting the simulator', async () => {
    partidosRepository.findOne.mockResolvedValue(null);

    await expect(
      service.iniciar(partidoId, authorization),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(runner.launch).not.toHaveBeenCalled();
  });

  it('rejects a second simulator for the same match', async () => {
    await service.iniciar(partidoId, authorization);

    await expect(
      service.iniciar(partidoId, authorization),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(runner.launch).toHaveBeenCalledTimes(1);
  });

  it('stops an active simulator', async () => {
    await service.iniciar(partidoId, authorization);

    expect(service.detener(partidoId)).toEqual({
      partido_id: partidoId,
      activo: false,
    });
    expect(kill).toHaveBeenCalledTimes(1);
    await expect(service.estado(partidoId)).resolves.toEqual(
      expect.objectContaining({ activo: false }),
    );
  });
});
