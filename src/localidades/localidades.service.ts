import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Not, Repository } from 'typeorm';
import { isDuplicateEntry } from '../common/database/is-duplicate-entry';
import { isReferencedRow } from '../common/database/is-referenced-row';
import { bloquearEscenario, cuposAsignados } from '../escenarios/aforo';
import { CreateLocalidadDto } from './dto/create-localidad.dto';
import { LocalidadResponseDto } from './dto/localidad-response.dto';
import { UpdateLocalidadDto } from './dto/update-localidad.dto';
import { Localidad } from './entities/localidad.entity';
import { LocalidadMapper } from './mappers/localidad.mapper';
import { recortarNombreLocalidad } from './nombre-localidad';

const LOCALIDAD_RELATIONS = { escenario: true, boletas: true } as const;

@Injectable()
export class LocalidadesService {
  constructor(
    @InjectRepository(Localidad)
    private readonly localidadesRepository: Repository<Localidad>,
  ) {}

  async create(dto: CreateLocalidadDto): Promise<LocalidadResponseDto> {
    return this.localidadesRepository.manager.transaction(
      'READ COMMITTED',
      async (tx) => {
        const escenario = await bloquearEscenario(tx, dto.escenario_id);
        const localidad = LocalidadMapper.toEntity(dto, escenario);
        return this.guardar(tx, localidad, 0);
      },
    );
  }

  async findAll(): Promise<LocalidadResponseDto[]> {
    const localidades = await this.localidadesRepository.find({
      relations: LOCALIDAD_RELATIONS,
    });
    return LocalidadMapper.toResponseDtoList(localidades);
  }

  async findOne(id: string): Promise<LocalidadResponseDto> {
    return LocalidadMapper.toResponseDto(await this.findLocalidad(id));
  }

  async update(
    id: string,
    dto: UpdateLocalidadDto,
  ): Promise<LocalidadResponseDto> {
    return this.localidadesRepository.manager.transaction(
      'READ COMMITTED',
      async (tx) => {
        const repo = tx.getRepository(Localidad);
        const localidad = await repo.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!localidad)
          throw new NotFoundException('La localidad no fue encontrada');
        const destino = await bloquearEscenario(
          tx,
          dto.escenario_id ?? localidad.escenario_id,
        );
        const capacidadAnterior =
          destino.id === localidad.escenario_id ? localidad.capacidad : 0;
        localidad.escenario = destino;
        await this.guardar(
          tx,
          LocalidadMapper.mergeEntity(localidad, dto),
          capacidadAnterior,
        );
        return LocalidadMapper.toResponseDto(
          await this.findLocalidad(id, repo),
        );
      },
    );
  }

  private async guardar(
    tx: EntityManager,
    localidad: Localidad,
    capacidadAnterior: number,
  ): Promise<LocalidadResponseDto> {
    const repo = tx.getRepository(Localidad);
    const escenario = localidad.escenario;
    if (localidad.capacidad > capacidadAnterior) {
      const asignados = await cuposAsignados(tx, escenario.id);
      const disponibles = Math.max(0, escenario.capacidad - asignados);
      if (localidad.capacidad - capacidadAnterior > disponibles) {
        throw new ConflictException(
          `Quedan ${disponibles} cupos disponibles en el escenario. El máximo para esta localidad es ${capacidadAnterior + disponibles}.`,
        );
      }
    }
    const conflicto = () =>
      new ConflictException(
        `Ya existe una localidad con el nombre "${localidad.nombre}" en este escenario`,
      );
    const ocupada = await repo.existsBy({
      escenario: { id: localidad.escenario.id },
      nombreNormalizado: recortarNombreLocalidad(localidad.nombre),
      ...(localidad.id && { id: Not(localidad.id) }),
    });
    if (ocupada) throw conflicto();

    try {
      const saved = await repo.save(localidad);
      return LocalidadMapper.toResponseDto(saved);
    } catch (error) {
      if (isDuplicateEntry(error)) throw conflicto();
      throw error;
    }
  }

  async remove(id: string): Promise<{ message: string }> {
    const localidad = await this.findLocalidad(id);
    // La FK de boletas hacia localidades usa ON DELETE NO ACTION.
    if (localidad.boletas?.length) {
      throw new ConflictException(
        `La localidad "${localidad.nombre}" tiene boletas asociadas. Elimine esas boletas primero`,
      );
    }
    try {
      await this.localidadesRepository.remove(localidad);
    } catch (error) {
      if (isReferencedRow(error)) {
        throw new ConflictException(
          `La localidad "${localidad.nombre}" tiene información asociada y no se puede eliminar`,
        );
      }
      throw error;
    }
    return {
      message: `Se eliminó la localidad "${localidad.nombre}" correctamente`,
    };
  }

  private async findLocalidad(
    id: string,
    repo = this.localidadesRepository,
  ): Promise<Localidad> {
    const localidad = await repo.findOne({
      where: { id },
      relations: LOCALIDAD_RELATIONS,
    });
    if (!localidad) {
      throw new NotFoundException('La localidad no fue encontrada');
    }
    return localidad;
  }
}
