import { createHash, timingSafeEqual } from 'crypto';

/** Campos de la confirmación que entran en la firma de ePayco. */
export interface DatosFirmaEpayco {
  x_ref_payco: string;
  x_transaction_id: string;
  x_amount: string;
  x_currency_code: string;
}

/**
 * x_signature = sha256(p_cust_id_cliente^p_key^x_ref_payco^x_transaction_id^x_amount^x_currency_code)
 * La P_KEY solo la conocen ePayco y este servicio: nadie más puede generar
 * una firma válida ni alterar el monto sin que deje de coincidir.
 */
export function calcularFirmaEpayco(
  custIdCliente: string,
  pKey: string,
  datos: DatosFirmaEpayco,
): string {
  const cadena = [
    custIdCliente,
    pKey,
    datos.x_ref_payco,
    datos.x_transaction_id,
    datos.x_amount,
    datos.x_currency_code,
  ].join('^');
  return createHash('sha256').update(cadena).digest('hex');
}

/** Compara en tiempo constante para no filtrar la firma por tiempos. */
export function firmaEpaycoValida(
  custIdCliente: string,
  pKey: string,
  datos: DatosFirmaEpayco,
  firmaRecibida: string,
): boolean {
  const esperada = Buffer.from(calcularFirmaEpayco(custIdCliente, pKey, datos));
  const recibida = Buffer.from(firmaRecibida.trim().toLowerCase());
  return (
    esperada.length === recibida.length && timingSafeEqual(esperada, recibida)
  );
}

/** Estados de transacción de ePayco que maneja la boletería. */
export enum ResultadoEpayco {
  ACEPTADA = 'ACEPTADA',
  PENDIENTE = 'PENDIENTE',
  RECHAZADA = 'RECHAZADA',
  FALLIDA = 'FALLIDA',
}

// Tabla de códigos de ePayco: 1 Aceptada, 2 Rechazada, 3 Pendiente,
// 4 Fallida, 6 Reversada, 7 Retenida, 8 Iniciada, 9 Caducada,
// 10 Abandonada, 11 Cancelada.
const POR_CODIGO: Record<number, ResultadoEpayco> = {
  1: ResultadoEpayco.ACEPTADA,
  2: ResultadoEpayco.RECHAZADA,
  3: ResultadoEpayco.PENDIENTE,
  4: ResultadoEpayco.FALLIDA,
  6: ResultadoEpayco.RECHAZADA,
  7: ResultadoEpayco.PENDIENTE,
  8: ResultadoEpayco.PENDIENTE,
  9: ResultadoEpayco.FALLIDA,
  10: ResultadoEpayco.RECHAZADA,
  11: ResultadoEpayco.RECHAZADA,
};

const POR_TEXTO: Record<string, ResultadoEpayco> = {
  aceptada: ResultadoEpayco.ACEPTADA,
  pendiente: ResultadoEpayco.PENDIENTE,
  rechazada: ResultadoEpayco.RECHAZADA,
  fallida: ResultadoEpayco.FALLIDA,
};

/**
 * Código numérico de la confirmación. ePayco lo ha enviado con distintos
 * nombres según la versión del checkout.
 */
export function codigoRespuestaEpayco(
  datos: Record<string, string | undefined>,
): number | null {
  for (const campo of [
    'x_cod_response',
    'x_cod_respuesta',
    'x_cod_transaction_state',
  ]) {
    const codigo = Number(datos[campo]);
    if (datos[campo] !== undefined && Number.isInteger(codigo)) return codigo;
  }
  return null;
}

/** Resultado de la transacción; null si ePayco no envió un estado conocido. */
export function resultadoEpayco(
  datos: Record<string, string | undefined>,
): ResultadoEpayco | null {
  const codigo = codigoRespuestaEpayco(datos);
  if (codigo !== null) return POR_CODIGO[codigo] ?? null;
  const texto = (datos.x_response ?? datos.x_transaction_state ?? '')
    .trim()
    .toLowerCase();
  return POR_TEXTO[texto] ?? null;
}
