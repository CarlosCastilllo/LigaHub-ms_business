import { IsOptional, IsUUID } from 'class-validator';

export class FindApuestasQueryDto {
  /** HU-GC-11: el administrador consulta las apuestas de un partido. */
  @IsOptional()
  @IsUUID(undefined, { message: 'El partido seleccionado no es válido' })
  partido_id?: string;
}
