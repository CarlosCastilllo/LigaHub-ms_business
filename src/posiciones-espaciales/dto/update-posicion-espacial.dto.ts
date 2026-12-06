import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreatePosicionEspacialDto } from './create-posicion-espacial.dto';

export class UpdatePosicionEspacialDto extends OmitType(
  PartialType(CreatePosicionEspacialDto),
  ['partido_id'] as const,
) {}
