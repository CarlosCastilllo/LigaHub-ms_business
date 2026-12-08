import { CreateDeporteDto } from '../dto/create-deporte.dto';
import { DeporteResponseDto } from '../dto/deporte-response.dto';
import { UpdateDeporteDto } from '../dto/update-deporte.dto';
import { Deporte } from '../entities/deporte.entity';

export class DeporteMapper {
  static toEntity(
    dto: CreateDeporteDto,
    deportePadre?: Deporte | null,
  ): Deporte {
    return Object.assign(new Deporte(), {
      nombre: dto.nombre,
      descripcion: dto.descripcion,
      plantilla_cancha: dto.plantilla_cancha,
      deporte_padre: deportePadre ?? null,
    });
  }

  static mergeEntity(entity: Deporte, dto: UpdateDeporteDto): Deporte {
    if (dto.nombre !== undefined) entity.nombre = dto.nombre;
    if (dto.descripcion !== undefined) entity.descripcion = dto.descripcion;
    if (dto.plantilla_cancha !== undefined) {
      entity.plantilla_cancha = dto.plantilla_cancha;
    }
    return entity;
  }

  static toResponseDto(entity: Deporte): DeporteResponseDto {
    return {
      id: entity.id,
      nombre: entity.nombre,
      descripcion: entity.descripcion,
      plantilla_cancha: entity.plantilla_cancha,
      deporte_padre_id:
        entity.deporte_padre?.id ?? entity.deporte_padre_id ?? null,
    };
  }

  static toResponseDtoList(entities: Deporte[]): DeporteResponseDto[] {
    return entities.map((entity) => this.toResponseDto(entity));
  }
}
