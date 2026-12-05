import {
  PartidoResumenDto,
  toPartidoResumen,
} from '../../partidos/dto/partido-resumen.dto';
import type { Partido } from '../../partidos/entities/partido.entity';
import { Cuotas } from '../cuotas';

/** HU-GC-11: partido abierto a apuestas, con las cuotas vigentes. */
export class PartidoApostableDto extends PartidoResumenDto {
  cuotas!: Cuotas;
}

export function toPartidoApostable(
  partido: Partido,
  cuotas: Cuotas,
): PartidoApostableDto {
  return Object.assign(toPartidoResumen(partido), { cuotas });
}
