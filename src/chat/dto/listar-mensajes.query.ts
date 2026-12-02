import { Type } from 'class-transformer';
import { IsInt, IsISO8601, IsOptional, Max, Min } from 'class-validator';

export const LIMITE_HISTORIAL_POR_DEFECTO = 50;

// Historial paginado hacia atrás: los `limite` mensajes anteriores a `antes`.
export class ListarMensajesQuery {
  @IsOptional()
  @IsISO8601({}, { message: 'antes debe ser una fecha ISO 8601' })
  antes?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limite debe ser un entero' })
  @Min(1, { message: 'limite debe ser al menos 1' })
  @Max(100, { message: 'limite no puede superar 100' })
  limite?: number;
}
