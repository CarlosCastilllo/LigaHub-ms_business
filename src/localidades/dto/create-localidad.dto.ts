import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { recortarNombreLocalidad } from '../nombre-localidad';

export class CreateLocalidadDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? recortarNombreLocalidad(value) : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nombre!: string;

  @IsInt()
  @Min(1)
  capacidad!: number;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  precio!: number;

  @IsUUID()
  escenario_id!: string;
}
