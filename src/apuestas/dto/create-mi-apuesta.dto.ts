import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { MONTO_MAXIMO_APUESTA, MONTO_MINIMO_APUESTA } from '../cuotas';
import { PronosticoApuesta } from '../entities/apuesta.entity';

/**
 * HU-GC-11: apuesta del aficionado de la sesión. El aficionado, la cuota (la
 * del partido) y el estado (PENDIENTE) los fija el servidor: enviarlos
 * responde 400.
 */
export class CreateMiApuestaDto {
  @IsUUID(undefined, { message: 'El partido seleccionado no es válido' })
  partido_id!: string;

  @IsEnum(PronosticoApuesta, {
    message: 'La selección debe ser LOCAL, EMPATE o VISITANTE',
  })
  pronostico!: PronosticoApuesta;

  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'El valor de la apuesta debe ser un número' },
  )
  @Min(MONTO_MINIMO_APUESTA, {
    message: 'El valor mínimo de una apuesta es $ 10.000',
  })
  @Max(MONTO_MAXIMO_APUESTA, {
    message: 'El valor máximo de una apuesta es $ 1.000.000',
  })
  monto!: number;

  @IsUUID(undefined, { message: 'El método de pago seleccionado no es válido' })
  metodo_pago_aficionado_id!: string;

  /**
   * Cuota que el aficionado vio al apostar. Si el administrador la cambió
   * entretanto, se rechaza la apuesta (409) para que la revise.
   */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'La cuota debe ser un número' })
  cuota_vista?: number;
}
