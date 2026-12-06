import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { isDuplicateEntry } from '../common/database/is-duplicate-entry';
import { Escenario } from '../escenarios/entities/escenario.entity';
import { EstadoPartido, Partido } from '../partidos/entities/partido.entity';
import { EstadoTorneo, Torneo } from '../torneos/entities/torneo.entity';
import { CreateEscenarioTorneoDto } from './dto/create-escenario-torneo.dto';
import { EscenarioTorneoResponseDto } from './dto/escenario-torneo-response.dto';
import { TorneoEscenariosReportDto } from './dto/torneo-escenarios-report.dto';
import { UpdateEscenarioTorneoDto } from './dto/update-escenario-torneo.dto';
import { EscenarioTorneoMapper } from './mappers/escenario-torneo.mapper';
import { EscenariosTorneoRepository } from './repositories/escenarios-torneo.repository';
import {
  EscenarioTorneo,
  EstadoAsignacionEscenario,
} from './entities/escenario-torneo.entity';

@Injectable()
export class EscenariosTorneoService {
  constructor(
    @InjectRepository(EscenarioTorneo)
    private readonly escenariosTorneoRepository: Repository<EscenarioTorneo>,
    @InjectRepository(Torneo)
    private readonly torneosRepository: Repository<Torneo>,
    @InjectRepository(Escenario)
    private readonly escenariosRepository: Repository<Escenario>,
    @InjectRepository(Partido)
    private readonly partidosRepository: Repository<Partido>,
    private readonly customEscenariosTorneoRepository: EscenariosTorneoRepository,
  ) {}

  async create(
    dto: CreateEscenarioTorneoDto,
  ): Promise<EscenarioTorneoResponseDto> {
    if (dto.estado !== EstadoAsignacionEscenario.ACTIVO) {
      throw new BadRequestException(
        'Una asignación nueva debe quedar activa para disponer del escenario',
      );
    }
    const torneo = await this.findTorneo(dto.torneo_id);
    this.assertTorneoAdmiteAsignaciones(torneo);
    const escenario = await this.findEscenario(dto.escenario_id);
    await this.assertAsignacionNoExistente(dto.torneo_id, dto.escenario_id);
    const entity = EscenarioTorneoMapper.toEntity(dto, torneo, escenario);
    try {
      const saved = await this.escenariosTorneoRepository.save(entity);
      return EscenarioTorneoMapper.toResponseDto(saved);
    } catch (error) {
      if (isDuplicateEntry(error)) {
        throw new ConflictException(
          'El escenario ya está asignado a este torneo',
        );
      }
      throw error;
    }
  }

  async findAll(): Promise<EscenarioTorneoResponseDto[]> {
    const asignaciones = await this.escenariosTorneoRepository.find({
      relations: { torneo: true, escenario: true },
    });
    return EscenarioTorneoMapper.toResponseDtoList(asignaciones);
  }

  async findOne(id: string): Promise<EscenarioTorneoResponseDto> {
    return EscenarioTorneoMapper.toResponseDto(await this.findAsignacion(id));
  }

  async findByTorneo(
    torneoId: string,
  ): Promise<EscenarioTorneoResponseDto[]> {
    await this.findTorneo(torneoId);
    const asignaciones = await this.escenariosTorneoRepository.find({
      where: { torneo: { id: torneoId } },
      relations: { torneo: true, escenario: true },
      order: { fecha_asignacion: 'ASC' },
    });
    return EscenarioTorneoMapper.toResponseDtoList(asignaciones);
  }

  async findByEscenario(
    escenarioId: string,
  ): Promise<EscenarioTorneoResponseDto[]> {
    await this.findEscenario(escenarioId);
    const asignaciones = await this.escenariosTorneoRepository.find({
      where: { escenario: { id: escenarioId } },
      relations: { torneo: true, escenario: true },
      order: { fecha_asignacion: 'ASC' },
    });
    return EscenarioTorneoMapper.toResponseDtoList(asignaciones);
  }

  async update(
    id: string,
    dto: UpdateEscenarioTorneoDto,
  ): Promise<EscenarioTorneoResponseDto> {
    const asignacion = await this.findAsignacion(id);
    const torneoId = dto.torneo_id ?? asignacion.torneo_id;
    const escenarioId = dto.escenario_id ?? asignacion.escenario_id;
    const cambiaPareja =
      torneoId !== asignacion.torneo_id ||
      escenarioId !== asignacion.escenario_id;
    const desactiva =
      dto.estado === EstadoAsignacionEscenario.INACTIVO &&
      asignacion.estado === EstadoAsignacionEscenario.ACTIVO;

    if (cambiaPareja) {
      await this.assertSinPartidosProgramados(asignacion);
      await this.assertAsignacionNoExistente(torneoId, escenarioId, id);
    }
    if (desactiva) {
      await this.assertSinPartidosProgramados(asignacion);
    }

    let torneoDestino = asignacion.torneo;
    if (dto.torneo_id !== undefined) {
      torneoDestino = await this.findTorneo(dto.torneo_id);
      this.assertTorneoAdmiteAsignaciones(torneoDestino);
      asignacion.torneo = torneoDestino;
    }
    if (dto.escenario_id !== undefined) {
      asignacion.escenario = await this.findEscenario(dto.escenario_id);
    }
    if (dto.estado === EstadoAsignacionEscenario.ACTIVO) {
      this.assertTorneoAdmiteAsignaciones(torneoDestino);
    }

    try {
      const saved = await this.escenariosTorneoRepository.save(
        EscenarioTorneoMapper.mergeEntity(asignacion, dto),
      );
      return EscenarioTorneoMapper.toResponseDto(saved);
    } catch (error) {
      if (isDuplicateEntry(error)) {
        throw new ConflictException(
          'El escenario ya está asignado a este torneo',
        );
      }
      throw error;
    }
  }

  async remove(id: string): Promise<{ message: string }> {
    const asignacion = await this.findAsignacion(id);
    await this.assertSinPartidosProgramados(asignacion);
    await this.escenariosTorneoRepository.remove(asignacion);
    return { message: 'La asignación del escenario al torneo se eliminó correctamente' };
  }

  async getCountByTorneo(
    torneoId: string,
  ): Promise<TorneoEscenariosReportDto> {
    await this.findTorneo(torneoId);
    return {
      torneo_id: torneoId,
      total_escenarios:
        await this.customEscenariosTorneoRepository.countByTorneo(torneoId),
    };
  }

  private async findAsignacion(id: string): Promise<EscenarioTorneo> {
    const asignacion = await this.escenariosTorneoRepository.findOne({
      where: { id },
      relations: { torneo: true, escenario: true },
    });
    if (!asignacion) {
      throw new NotFoundException(
        'La asignación del escenario al torneo no fue encontrada',
      );
    }
    return asignacion;
  }

  private async findTorneo(id: string): Promise<Torneo> {
    const torneo = await this.torneosRepository.findOne({ where: { id } });
    if (!torneo) {
      throw new NotFoundException('El torneo no fue encontrado');
    }
    return torneo;
  }

  private async findEscenario(id: string): Promise<Escenario> {
    const escenario = await this.escenariosRepository.findOne({
      where: { id },
    });
    if (!escenario) {
      throw new NotFoundException('El escenario no fue encontrado');
    }
    return escenario;
  }

  private assertTorneoAdmiteAsignaciones(torneo: Torneo): void {
    if (!torneo.activo) {
      throw new ConflictException(
        `El torneo "${torneo.nombre}" está inactivo y no admite asignaciones`,
      );
    }
    if (torneo.estado === EstadoTorneo.FINALIZADO) {
      throw new ConflictException(
        `El torneo "${torneo.nombre}" ya finalizó y no admite asignaciones`,
      );
    }
  }

  private async assertAsignacionNoExistente(
    torneoId: string,
    escenarioId: string,
    excluirId?: string,
  ): Promise<void> {
    const existente = await this.escenariosTorneoRepository.findOne({
      where: {
        torneo: { id: torneoId },
        escenario: { id: escenarioId },
      },
    });
    if (existente && existente.id !== excluirId) {
      throw new ConflictException(
        'El escenario ya está asignado a este torneo',
      );
    }
  }

  private async assertSinPartidosProgramados(
    asignacion: EscenarioTorneo,
  ): Promise<void> {
    const torneoId =
      asignacion.torneo?.id ?? asignacion.torneo_id;
    const escenarioId =
      asignacion.escenario?.id ?? asignacion.escenario_id;
    const partido = await this.partidosRepository.findOne({
      where: {
        escenario: { id: escenarioId },
        fase: { torneo: { id: torneoId } },
        estado: In([EstadoPartido.PROGRAMADO, EstadoPartido.EN_JUEGO]),
      },
      relations: { escenario: true, fase: { torneo: true } },
    });
    if (partido) {
      throw new ConflictException(
        'El escenario no se puede retirar: tiene partidos programados o en juego en este torneo',
      );
    }
  }
}
