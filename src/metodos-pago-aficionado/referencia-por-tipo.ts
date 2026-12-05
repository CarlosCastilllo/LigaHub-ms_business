import { TipoMetodoPago } from '../metodos-pago/entities/metodo-pago.entity';

// Tarjetas: solo los ultimos 4 digitos precedidos de 4 asteriscos ("**** 4242").
const FORMATO_TARJETA = /^\*{4} ?\d{4}$/;

/**
 * Valida los datos obligatorios de la referencia segun el tipo de metodo de pago.
 * Devuelve el mensaje de error o undefined si es valida.
 * (El enmascaramiento general, sin 5+ digitos seguidos, lo valida el DTO.)
 */
export function validarReferenciaPorTipo(
  tipo: TipoMetodoPago,
  referencia: string | undefined,
): string | undefined {
  const valor = referencia?.trim() ?? '';
  switch (tipo) {
    case TipoMetodoPago.TARJETA_CREDITO:
    case TipoMetodoPago.TARJETA_DEBITO:
      if (!valor) return 'La referencia es obligatoria para tarjetas';
      if (!FORMATO_TARJETA.test(valor)) {
        return 'Para tarjetas la referencia debe tener el formato **** 1234 (últimos 4 dígitos)';
      }
      return undefined;
    case TipoMetodoPago.PSE:
      return valor ? undefined : 'La referencia es obligatoria para PSE (p. ej. banco y cuenta enmascarada)';
    case TipoMetodoPago.BILLETERA_DIGITAL:
      return valor ? undefined : 'La referencia es obligatoria para billeteras digitales (p. ej. Nequi ***1234)';
    case TipoMetodoPago.EFECTIVO:
      return undefined;
  }
}
