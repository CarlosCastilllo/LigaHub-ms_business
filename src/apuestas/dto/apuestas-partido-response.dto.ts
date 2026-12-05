import type { Partido } from '../../partidos/entities/partido.entity';
import { Cuotas, cuotasDelPartido } from '../cuotas';

/** HU-GC-11: estado de las apuestas de un partido para el administrador. */
export class ApuestasPartidoResponseDto {
  partido_id!: string;
  apuestas_habilitadas!: boolean;
  cuotas!: Cuotas | null;
  total_apuestas!: number;
}

export function toApuestasPartido(
  partido: Partido,
  totalApuestas: number,
): ApuestasPartidoResponseDto {
  return {
    partido_id: partido.id,
    apuestas_habilitadas: partido.apuestas_habilitadas === true,
    cuotas: cuotasDelPartido(partido),
    total_apuestas: totalApuestas,
  };
}
