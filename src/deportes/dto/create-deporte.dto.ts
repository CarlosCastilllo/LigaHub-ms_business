import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PlantillaCancha } from '../plantilla-cancha';

export class CreateDeporteDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  nombre!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  descripcion!: string;

  @IsEnum(PlantillaCancha)
  plantilla_cancha!: PlantillaCancha;

  @IsOptional()
  @IsUUID()
  deporte_padre_id?: string | null;
}
