import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { EquipoJugador } from '../equipo-jugador/entities/equipo-jugador.entity';
import { Pelota } from '../pelotas/entities/pelota.entity';
import { Jugador } from '../jugadores/entities/jugador.entity';
import { EstadoPartido, Partido } from '../partidos/entities/partido.entity';
import { PlantillaCancha } from '../deportes/plantilla-cancha';
import { PosicionEspacial } from './entities/posicion-espacial.entity';
import { PosicionesEspacialesService } from './posiciones-espaciales.service';

describe('PosicionesEspacialesService', () => {
  let service: PosicionesEspacialesService;
  let posicionesRepository: jest.Mocked<
    Pick<Repository<PosicionEspacial>, 'save' | 'find' | 'findOne' | 'remove'>
  >;
  let jugadoresRepository: jest.Mocked<Pick<Repository<Jugador>, 'findOne'>>;
  let pelotasRepository: jest.Mocked<Pick<Repository<Pelota>, 'findOne'>>;
  let partidosRepository: jest.Mocked<Pick<Repository<Partido>, 'findOne'>>;
  let equipoJugadorRepository: jest.Mocked<
    Pick<Repository<EquipoJugador>, 'findOne'>
  >;

  const jugadorId = '550e8400-e29b-41d4-a716-446655440210';
  const pelotaId = '550e8400-e29b-41d4-a716-446655440211';
  const posicionId = '550e8400-e29b-41d4-a716-446655440212';
  const partidoId = '550e8400-e29b-41d4-a716-446655440213';
  const equipoLocalId = '550e8400-e29b-41d4-a716-446655440214';
  const equipoVisitanteId = '550e8400-e29b-41d4-a716-446655440215';
  const dto = {
    x: 23.5,
    y: 17,
    tiempo_segundos: 42,
    partido_id: partidoId,
    jugador_id: jugadorId,
  };

  beforeEach(() => {
    posicionesRepository = {
      save: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn(),
      remove: jest.fn(),
    };
    jugadoresRepository = { findOne: jest.fn() };
    pelotasRepository = { findOne: jest.fn() };
    partidosRepository = { findOne: jest.fn() };
    equipoJugadorRepository = { findOne: jest.fn() };
    posicionesRepository.save.mockImplementation(
      async (entity) => entity as PosicionEspacial,
    );
    jugadoresRepository.findOne.mockResolvedValue(
      Object.assign(new Jugador(), { id: jugadorId }),
    );
    pelotasRepository.findOne.mockResolvedValue(
      Object.assign(new Pelota(), {
        id: pelotaId,
        partido: { id: partidoId },
      }),
    );
    partidosRepository.findOne.mockResolvedValue(
      Object.assign(new Partido(), {
        id: partidoId,
        estado: EstadoPartido.EN_JUEGO,
        equipo_local: { id: equipoLocalId },
        equipo_visitante: { id: equipoVisitanteId },
        fase: {
          torneo: {
            deporte: { plantilla_cancha: PlantillaCancha.FUTBOL },
          },
        },
      }),
    );
    equipoJugadorRepository.findOne.mockResolvedValue(
      Object.assign(new EquipoJugador(), {
        jugador: { id: jugadorId },
        equipo: { id: equipoLocalId },
        activo: true,
      }),
    );
    service = new PosicionesEspacialesService(
      posicionesRepository as unknown as Repository<PosicionEspacial>,
      jugadoresRepository as unknown as Repository<Jugador>,
      pelotasRepository as unknown as Repository<Pelota>,
      partidosRepository as unknown as Repository<Partido>,
      equipoJugadorRepository as unknown as Repository<EquipoJugador>,
    );
  });

  it('creates a position for one jugador', async () => {
    await expect(service.create(dto)).resolves.toEqual(
      expect.objectContaining({
        x: 23.5,
        y: 17,
        tiempo_segundos: 42,
        partido_id: partidoId,
        jugador_id: jugadorId,
        pelota_id: null,
      }),
    );
    expect(jugadoresRepository.findOne).toHaveBeenCalledWith({
      where: { id: jugadorId },
    });
  });

  it('creates a position for the pelota', async () => {
    const result = await service.create({
      x: 10,
      y: 20,
      tiempo_segundos: 45,
      partido_id: partidoId,
      pelota_id: pelotaId,
    });
    expect(result.pelota_id).toBe(pelotaId);
    expect(result.jugador_id).toBeNull();
  });

  it('accepts coordinates on the outer court boundary', async () => {
    await expect(
      service.create({
        ...dto,
        x: 105,
        y: 68,
      }),
    ).resolves.toEqual(expect.objectContaining({ x: 105, y: 68 }));
  });

  it('rejects coordinates outside the selected court template', async () => {
    await expect(service.create({ ...dto, x: 105.01 })).rejects.toThrow(
      'Las coordenadas deben estar dentro de la cancha FUTBOL: x entre 0 y 105 m, y entre 0 y 68 m',
    );
    expect(posicionesRepository.save).not.toHaveBeenCalled();
  });

  it('rejects updating a position with coordinates outside its match court', async () => {
    posicionesRepository.findOne.mockResolvedValue(
      Object.assign(new PosicionEspacial(), {
        id: posicionId,
        x: 23,
        y: 17,
        tiempo_segundos: 42,
        jugador: Object.assign(new Jugador(), { id: jugadorId }),
        pelota: null,
        partido: Object.assign(new Partido(), { id: partidoId }),
      }),
    );

    await expect(service.update(posicionId, { x: 106 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(posicionesRepository.save).not.toHaveBeenCalled();
  });

  it('uses the basketball court dimensions for coordinate validation', async () => {
    partidosRepository.findOne.mockResolvedValue(
      Object.assign(new Partido(), {
        id: partidoId,
        estado: EstadoPartido.EN_JUEGO,
        equipo_local: { id: equipoLocalId },
        equipo_visitante: { id: equipoVisitanteId },
        fase: {
          torneo: {
            deporte: { plantilla_cancha: PlantillaCancha.BALONCESTO },
          },
        },
      }),
    );

    await expect(service.create({ ...dto, x: 28, y: 15 })).resolves.toEqual(
      expect.objectContaining({ x: 28, y: 15 }),
    );
    await expect(
      service.create({ ...dto, x: 28.01, y: 15 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('uses the doubles boundary for tennis coordinates including singles lines', async () => {
    partidosRepository.findOne.mockResolvedValue(
      Object.assign(new Partido(), {
        id: partidoId,
        estado: EstadoPartido.EN_JUEGO,
        equipo_local: { id: equipoLocalId },
        equipo_visitante: { id: equipoVisitanteId },
        fase: {
          torneo: {
            deporte: { plantilla_cancha: PlantillaCancha.TENIS },
          },
        },
      }),
    );

    await expect(
      service.create({ ...dto, x: 23.77, y: 10.97 }),
    ).resolves.toEqual(expect.objectContaining({ x: 23.77, y: 10.97 }));
    await expect(
      service.create({ ...dto, x: 23.78, y: 10.97 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects registering positions when the sport has no supported court template', async () => {
    partidosRepository.findOne.mockResolvedValue(
      Object.assign(new Partido(), {
        id: partidoId,
        estado: EstadoPartido.EN_JUEGO,
        equipo_local: { id: equipoLocalId },
        equipo_visitante: { id: equipoVisitanteId },
        fase: { torneo: { deporte: { plantilla_cancha: null } } },
      }),
    );

    await expect(service.create(dto)).rejects.toThrow(
      'No se puede registrar el seguimiento: el deporte del torneo no tiene una plantilla de cancha válida (FUTBOL, BALONCESTO o TENIS)',
    );
    expect(posicionesRepository.save).not.toHaveBeenCalled();
  });

  it.each([
    ['neither subject', {}],
    ['both subjects', { jugador_id: jugadorId, pelota_id: pelotaId }],
  ])('rejects a position with %s', async (_label, subject) => {
    await expect(
      service.create({
        x: 10,
        y: 20,
        tiempo_segundos: 45,
        ...subject,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(posicionesRepository.save).not.toHaveBeenCalled();
  });

  it('returns 404 when the referenced jugador does not exist', async () => {
    jugadoresRepository.findOne.mockResolvedValue(null);

    await expect(service.create(dto)).rejects.toBeInstanceOf(NotFoundException);
    expect(posicionesRepository.save).not.toHaveBeenCalled();
  });

  it('rejects a player who is not registered to either team in the match', async () => {
    equipoJugadorRepository.findOne.mockResolvedValue(null);

    await expect(service.create(dto)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(posicionesRepository.save).not.toHaveBeenCalled();
  });

  it('rejects a ball assigned to a different match', async () => {
    pelotasRepository.findOne.mockResolvedValue(
      Object.assign(new Pelota(), {
        id: pelotaId,
        partido: { id: '550e8400-e29b-41d4-a716-446655440216' },
      }),
    );

    await expect(
      service.create({
        x: 10,
        y: 20,
        tiempo_segundos: 45,
        partido_id: partidoId,
        pelota_id: pelotaId,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(posicionesRepository.save).not.toHaveBeenCalled();
  });

  it('rejects tracking positions for a match that is not in progress', async () => {
    partidosRepository.findOne.mockResolvedValue(
      Object.assign(new Partido(), {
        id: partidoId,
        estado: EstadoPartido.PROGRAMADO,
        equipo_local: { id: equipoLocalId },
        equipo_visitante: { id: equipoVisitanteId },
        fase: {
          torneo: {
            deporte: { plantilla_cancha: PlantillaCancha.FUTBOL },
          },
        },
      }),
    );

    await expect(service.create(dto)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(posicionesRepository.save).not.toHaveBeenCalled();
  });

  it('returns positions filtered by an existing match', async () => {
    posicionesRepository.find.mockResolvedValue([]);

    await service.findByPartido(partidoId);

    expect(posicionesRepository.find).toHaveBeenCalledWith({
      where: { partido: { id: partidoId } },
      relations: { jugador: true, pelota: true, partido: true },
      order: { tiempo_segundos: 'ASC' },
    });
  });

  it('changes the position subject from jugador to pelota', async () => {
    posicionesRepository.findOne.mockResolvedValue(
      Object.assign(new PosicionEspacial(), {
        id: posicionId,
        x: 1,
        y: 2,
        tiempo_segundos: 3,
        jugador: Object.assign(new Jugador(), { id: jugadorId }),
        pelota: null,
      }),
    );

    const result = await service.update(posicionId, {
      jugador_id: null,
      pelota_id: pelotaId,
    });

    expect(result.jugador_id).toBeNull();
    expect(result.pelota_id).toBe(pelotaId);
  });

  it('does not allow clearing the only subject', async () => {
    posicionesRepository.findOne.mockResolvedValue(
      Object.assign(new PosicionEspacial(), {
        id: posicionId,
        jugador: Object.assign(new Jugador(), { id: jugadorId }),
        pelota: null,
      }),
    );

    await expect(
      service.update(posicionId, { jugador_id: null }),
    ).rejects.toThrow(
      'La posición debe estar asociada exactamente a un jugador o a una pelota',
    );
    expect(posicionesRepository.save).not.toHaveBeenCalled();
  });

  it('lists positions with their subject relations loaded', async () => {
    posicionesRepository.find.mockResolvedValue([]);

    await service.findAll();

    expect(posicionesRepository.find).toHaveBeenCalledWith({
      relations: { jugador: true, pelota: true, partido: true },
    });
  });
});
