import { OmitType, PartialType } from '@nestjs/mapped-types';
import { IsEnum, ValidateIf } from 'class-validator';
import { CreateDeporteDto } from './create-deporte.dto';
import { PlantillaCancha } from '../plantilla-cancha';

export class UpdateDeporteDto extends PartialType(
  OmitType(CreateDeporteDto, ['plantilla_cancha'] as const),
) {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsEnum(PlantillaCancha)
  plantilla_cancha?: PlantillaCancha;
}
