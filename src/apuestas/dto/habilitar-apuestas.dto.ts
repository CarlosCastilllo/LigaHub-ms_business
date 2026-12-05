import { Type } from 'class-transformer';
import { IsBoolean, IsNumber, IsOptional, Max, Min, ValidateNested } from 'class-validator';
import { CUOTA_MAXIMA, CUOTA_MINIMA } from '../cuotas';

const NUMERO = { maxDecimalPlaces: 2 } as const;
const MINIMO = { message: 'Cada cuota debe ser mínimo 1,01' };
const MAXIMO = { message: 'Cada cuota debe ser máximo 50' };

export class CuotasPartidoDto {
  @IsNumber(NUMERO, { message: 'La cuota del local debe ser un número con máximo 2 decimales' })
  @Min(CUOTA_MINIMA, MINIMO)
  @Max(CUOTA_MAXIMA, MAXIMO)
  local!: number;

  @IsNumber(NUMERO, { message: 'La cuota del empate debe ser un número con máximo 2 decimales' })
  @Min(CUOTA_MINIMA, MINIMO)
  @Max(CUOTA_MAXIMA, MAXIMO)
  empate!: number;

  @IsNumber(NUMERO, { message: 'La cuota del visitante debe ser un número con máximo 2 decimales' })
  @Min(CUOTA_MINIMA, MINIMO)
  @Max(CUOTA_MAXIMA, MAXIMO)
  visitante!: number;
}

/**
 * HU-GC-11: el administrador abre o cierra las apuestas del partido. Sin
 * cuotas se conservan las actuales o, si no hay, se usa la tabla fija.
 */
export class HabilitarApuestasDto {
  @IsBoolean({ message: 'Indica si las apuestas quedan habilitadas' })
  habilitadas!: boolean;

  @IsOptional()
  @ValidateNested()
  @Type(() => CuotasPartidoDto)
  cuotas?: CuotasPartidoDto;
}
