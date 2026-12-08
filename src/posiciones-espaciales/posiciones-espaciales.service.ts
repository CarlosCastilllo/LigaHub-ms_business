import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EquipoJugador } from '../equipo-jugador/entities/equipo-jugador.entity';
import { Jugador } from '../jugadores/entities/jugador.entity';
import { EstadoPartido, Partido } from '../partidos/entities/partido.entity';
import { Pelota } from '../pelotas/entities/pelota.entity';
import {
  dimensionesDeCancha,
  PlantillaCancha,
} from '../deportes/plantilla-cancha';
import { CreatePosicionEspacialDto } from './dto/create-posicion-espacial.dto';
import { PosicionEspacialResponseDto } from './dto/posicion-espacial-response.dto';
import { UpdatePosicionEspacialDto } from './dto/update-posicion-espacial.dto';
import { PosicionEspacial } from './entities/posicion-espacial.entity';
import { PosicionEspacialMapper } from './mappers/posicion-espacial.mapper';

@Injectable()
export class PosicionesEspacialesService {
  constructor(
    @InjectRepository(PosicionEspacial)
    private readonly posicionesRepository: Repository<PosicionEspacial>,
    @InjectRepository(Jugador)
    private readonly jugadoresRepository: Repository<Jugador>,
    @InjectRepository(Pelota)
    private readonly pelotasRepository: Repository<Pelota>,
    @InjectRepository(Partido)
    private readonly partidosRepository: Repository<Partido>,
    @InjectRepository(EquipoJugador)
    private readonly equipoJugadorRepository: Repository<EquipoJugador>,
  ) {}

  async create(
    dto: CreatePosicionEspacialDto,
  ): Promise<PosicionEspacialResponseDto> {
    this.validateSubject(dto.jugador_id, dto.pelota_id);
    const partido = await this.findPartido(dto.partido_id);
    if (partido.estado !== EstadoPartido.EN_JUEGO) {
      throw new BadRequestException(
        'Solo se pueden registrar posiciones de un partido en juego',
      );
    }
    const plantillaCancha = this.plantillaDelPartido(partido);
    this.validateCoordinates(plantillaCancha, dto.x, dto.y);
    const jugador = dto.jugador_id
      ? await this.findJugador(dto.jugador_id)
      : null;
    const pelota = dto.pelota_id ? await this.findPelota(dto.pelota_id) : null;
    await this.validateSubjectForPartido(partido, jugador, pelota);
    const saved = await this.posicionesRepository.save(
      PosicionEspacialMapper.toEntity(dto, jugador, pelota, partido),
    );
    return PosicionEspacialMapper.toResponseDto(saved);
  }

  async findAll(): Promise<PosicionEspacialResponseDto[]> {
    const posiciones = await this.posicionesRepository.find({
      relations: { jugador: true, pelota: true, partido: true },
    });
    return PosicionEspacialMapper.toResponseDtoList(posiciones);
  }

  async findByPartido(
    partidoId: string,
  ): Promise<PosicionEspacialResponseDto[]> {
    await this.findPartido(partidoId);
    const posiciones = await this.posicionesRepository.find({
      where: { partido: { id: partidoId } },
      relations: { jugador: true, pelota: true, partido: true },
      order: { tiempo_segundos: 'ASC' },
    });
    return PosicionEspacialMapper.toResponseDtoList(posiciones);
  }

  async findOne(id: string): Promise<PosicionEspacialResponseDto> {
    return PosicionEspacialMapper.toResponseDto(await this.findPosicion(id));
  }

  async update(
    id: string,
    dto: UpdatePosicionEspacialDto,
  ): Promise<PosicionEspacialResponseDto> {
    const posicion = await this.findPosicion(id);
    const jugadorId =
      dto.jugador_id !== undefined
        ? dto.jugador_id
        : (posicion.jugador?.id ?? posicion.jugador_id ?? null);
    const pelotaId =
      dto.pelota_id !== undefined
        ? dto.pelota_id
        : (posicion.pelota?.id ?? posicion.pelota_id ?? null);
    this.validateSubject(jugadorId, pelotaId);

    if (dto.jugador_id !== undefined) {
      posicion.jugador = dto.jugador_id
        ? await this.findJugador(dto.jugador_id)
        : null;
    }
    if (dto.pelota_id !== undefined) {
      posicion.pelota = dto.pelota_id
        ? await this.findPelota(dto.pelota_id)
        : null;
    }
    const partidoId = posicion.partido?.id ?? posicion.partido_id;
    if (partidoId) {
      const partido = await this.findPartido(partidoId);
      if (dto.x !== undefined || dto.y !== undefined) {
        const plantillaCancha = this.plantillaDelPartido(partido);
        this.validateCoordinates(
          plantillaCancha,
          dto.x ?? posicion.x,
          dto.y ?? posicion.y,
        );
      }
      await this.validateSubjectForPartido(
        partido,
        posicion.jugador ?? null,
        posicion.pelota ?? null,
      );
    }
    const saved = await this.posicionesRepository.save(
      PosicionEspacialMapper.mergeEntity(posicion, dto),
    );
    return PosicionEspacialMapper.toResponseDto(saved);
  }

  async remove(id: string): Promise<{ message: string }> {
    const posicion = await this.findPosicion(id);
    await this.posicionesRepository.remove(posicion);
    return { message: 'La posición espacial se eliminó correctamente' };
  }

  private validateSubject(
    jugadorId: string | null | undefined,
    pelotaId: string | null | undefined,
  ): void {
    if (Boolean(jugadorId) === Boolean(pelotaId)) {
      throw new BadRequestException(
        'La posición debe estar asociada exactamente a un jugador o a una pelota',
      );
    }
  }

  private async findPosicion(id: string): Promise<PosicionEspacial> {
    const posicion = await this.posicionesRepository.findOne({
      where: { id },
      relations: { jugador: true, pelota: true, partido: true },
    });
    if (!posicion) {
      throw new NotFoundException('La posición espacial no fue encontrada');
    }
    return posicion;
  }

  private async findJugador(id: string): Promise<Jugador> {
    const jugador = await this.jugadoresRepository.findOne({ where: { id } });
    if (!jugador) {
      throw new NotFoundException('El jugador no fue encontrado');
    }
    return jugador;
  }

  private async findPelota(id: string): Promise<Pelota> {
    const pelota = await this.pelotasRepository.findOne({
      where: { id },
      relations: { partido: true },
    });
    if (!pelota) {
      throw new NotFoundException('La pelota no fue encontrada');
    }
    return pelota;
  }

  private async findPartido(id: string): Promise<Partido> {
    const partido = await this.partidosRepository.findOne({
      where: { id },
      relations: {
        equipo_local: true,
        equipo_visitante: true,
        fase: { torneo: { deporte: true } },
      },
    });
    if (!partido) {
      throw new NotFoundException('El partido no fue encontrado');
    }
    return partido;
  }

  private plantillaDelPartido(partido: Partido): PlantillaCancha {
    const plantilla = partido.fase?.torneo?.deporte?.plantilla_cancha;
    if (!plantilla || !dimensionesDeCancha(plantilla)) {
      throw new BadRequestException(
        'No se puede registrar el seguimiento: el deporte del torneo no tiene una plantilla de cancha válida (FUTBOL, BALONCESTO o TENIS)',
      );
    }
    return plantilla;
  }

  private validateCoordinates(
    plantilla: PlantillaCancha,
    x: number,
    y: number,
  ): void {
    const dimensiones = dimensionesDeCancha(plantilla);
    if (
      !dimensiones ||
      x < 0 ||
      x > dimensiones.largo_m ||
      y < 0 ||
      y > dimensiones.ancho_m
    ) {
      throw new BadRequestException(
        `Las coordenadas deben estar dentro de la cancha ${plantilla}: x entre 0 y ${dimensiones?.largo_m ?? 0} m, y entre 0 y ${dimensiones?.ancho_m ?? 0} m`,
      );
    }
  }

  private async validateSubjectForPartido(
    partido: Partido,
    jugador: Jugador | null,
    pelota: Pelota | null,
  ): Promise<void> {
    if (jugador) {
      const vinculo = await this.equipoJugadorRepository.findOne({
        where: [
          {
            jugador: { id: jugador.id },
            equipo: { id: partido.equipo_local.id },
            activo: true,
          },
          {
            jugador: { id: jugador.id },
            equipo: { id: partido.equipo_visitante.id },
            activo: true,
          },
        ],
      });
      if (!vinculo) {
        throw new BadRequestException(
          'El jugador no pertenece a los equipos que disputan el partido',
        );
      }
    }
    if (pelota) {
      const pelotaPartidoId = pelota.partido?.id ?? pelota.partido_id;
      if (pelotaPartidoId !== partido.id) {
        throw new BadRequestException(
          'La pelota no está asignada a este partido',
        );
      }
    }
  }
}
