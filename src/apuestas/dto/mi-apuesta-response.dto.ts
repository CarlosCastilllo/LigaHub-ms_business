import {
  PartidoResumenDto,
  toPartidoResumen,
} from '../../partidos/dto/partido-resumen.dto';
import { gananciaPotencial, partidoSinIniciar } from '../cuotas';
import {
  EstadoApuesta,
  type Apuesta,
  type MotivoAnulacionApuesta,
  type PronosticoApuesta,
} from '../entities/apuesta.entity';

/** Apuesta vista por su dueño; no repite el aficionado (HU-GC-11). */
export class MiApuestaResponseDto {
  id!: string;
  fecha_apuesta!: Date;
  monto!: number;
  pronostico!: PronosticoApuesta;
  cuota!: number;
  ganancia_potencial!: number;
  estado!: EstadoApuesta;
  /** Pagado (ganada/perdida) o devuelto (anulada); null si está pendiente. */
  valor_liquidado!: number | null;
  fecha_liquidacion!: Date | null;
  motivo_anulacion!: MotivoAnulacionApuesta | null;
  /** Se puede cancelar: pendiente y con el partido sin iniciar. */
  cancelable!: boolean;
  partido!: PartidoResumenDto;
  metodo_pago_aficionado_id!: string;
  metodo_pago_referencia!: string;
  metodo_pago_nombre!: string | null;
}

export function toMiApuestaResponse(
  apuesta: Apuesta,
  ahora: Date = new Date(),
): MiApuestaResponseDto {
  const metodo = apuesta.metodo_pago_aficionado;
  return {
    id: apuesta.id,
    fecha_apuesta: apuesta.fecha_apuesta,
    monto: apuesta.monto,
    pronostico: apuesta.pronostico,
    cuota: apuesta.cuota,
    ganancia_potencial: gananciaPotencial(apuesta.monto, apuesta.cuota),
    estado: apuesta.estado,
    valor_liquidado: apuesta.valor_liquidado ?? null,
    fecha_liquidacion: apuesta.fecha_liquidacion ?? null,
    motivo_anulacion: apuesta.motivo_anulacion ?? null,
    cancelable:
      apuesta.estado === EstadoApuesta.PENDIENTE &&
      partidoSinIniciar(apuesta.partido, ahora),
    partido: toPartidoResumen(apuesta.partido),
    metodo_pago_aficionado_id: metodo.id,
    metodo_pago_referencia: metodo.referencia,
    metodo_pago_nombre: metodo.metodo_pago?.nombre ?? null,
  };
}
