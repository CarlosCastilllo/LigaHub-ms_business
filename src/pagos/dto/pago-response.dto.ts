import {
  MiBoletaResponseDto,
  toMiBoletaResponse,
} from '../../boletas/dto/mi-boleta-response.dto';
import type { Boleta } from '../../boletas/entities/boleta.entity';
import type { EstadoPago, Pago } from '../entities/pago.entity';

/** Datos que el front necesita para abrir el checkout de ePayco. */
export class CheckoutEpaycoDto {
  session_id!: string;
  /** true: modo pruebas de ePayco (tarjetas ficticias). */
  test!: boolean;
}

export class MiPagoResumenDto {
  id!: string;
  estado!: EstadoPago;
  monto!: number;
  moneda!: string;
  ref_payco!: string | null;
  respuesta!: string | null;
  fecha_creacion!: Date;
  fecha_vencimiento!: Date;
  fecha_confirmacion!: Date | null;
}

/** Respuesta de la compra: la boleta reservada y cómo pagarla. */
export class CompraBoletaResponseDto {
  boleta!: MiBoletaResponseDto;
  pago!: MiPagoResumenDto;
  checkout!: CheckoutEpaycoDto;
}

/** Estado del pago para la página de respuesta del front. */
export class MiPagoResponseDto extends MiPagoResumenDto {
  boleta!: MiBoletaResponseDto;
}

export function toMiPagoResumen(pago: Pago): MiPagoResumenDto {
  return {
    id: pago.id,
    estado: pago.estado,
    monto: pago.monto,
    moneda: pago.moneda,
    ref_payco: pago.ref_payco ?? null,
    respuesta: pago.respuesta ?? null,
    fecha_creacion: pago.fecha_creacion,
    fecha_vencimiento: pago.fecha_vencimiento,
    fecha_confirmacion: pago.fecha_confirmacion ?? null,
  };
}

export function toMiPagoResponse(pago: Pago, boleta: Boleta): MiPagoResponseDto {
  return { ...toMiPagoResumen(pago), boleta: toMiBoletaResponse(boleta) };
}
