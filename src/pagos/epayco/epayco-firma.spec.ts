import { createHash } from 'crypto';
import {
  calcularFirmaEpayco,
  codigoRespuestaEpayco,
  firmaEpaycoValida,
  resultadoEpayco,
  ResultadoEpayco,
} from './epayco-firma';

describe('firma de ePayco (HU-GE-04)', () => {
  const datos = {
    x_ref_payco: '123456',
    x_transaction_id: 'tx-789',
    x_amount: '45000',
    x_currency_code: 'COP',
  };

  it('is sha256 of cust_id^p_key^ref^transaction^amount^currency', () => {
    const esperada = createHash('sha256')
      .update('9999^llave-secreta^123456^tx-789^45000^COP')
      .digest('hex');

    expect(calcularFirmaEpayco('9999', 'llave-secreta', datos)).toBe(esperada);
  });

  it('accepts the signature made with the same P_KEY (any case)', () => {
    const firma = calcularFirmaEpayco('9999', 'llave-secreta', datos);

    expect(firmaEpaycoValida('9999', 'llave-secreta', datos, firma)).toBe(true);
    expect(
      firmaEpaycoValida('9999', 'llave-secreta', datos, firma.toUpperCase()),
    ).toBe(true);
  });

  it('rejects a forged signature or a tampered amount', () => {
    const firma = calcularFirmaEpayco('9999', 'otra-llave', datos);
    expect(firmaEpaycoValida('9999', 'llave-secreta', datos, firma)).toBe(false);

    const valida = calcularFirmaEpayco('9999', 'llave-secreta', datos);
    expect(
      firmaEpaycoValida(
        '9999',
        'llave-secreta',
        { ...datos, x_amount: '1' },
        valida,
      ),
    ).toBe(false);
    expect(firmaEpaycoValida('9999', 'llave-secreta', datos, 'abc')).toBe(false);
  });

  it.each([
    [{ x_cod_response: '1' }, ResultadoEpayco.ACEPTADA],
    [{ x_cod_respuesta: '2' }, ResultadoEpayco.RECHAZADA],
    [{ x_cod_transaction_state: '3' }, ResultadoEpayco.PENDIENTE],
    [{ x_cod_response: '4' }, ResultadoEpayco.FALLIDA],
    [{ x_cod_response: '11' }, ResultadoEpayco.RECHAZADA],
    [{ x_response: 'Aceptada' }, ResultadoEpayco.ACEPTADA],
    [{ x_response: 'Rechazada' }, ResultadoEpayco.RECHAZADA],
    [{ x_cod_response: '99' }, null],
    [{}, null],
  ])('maps %j to %s', (campos, esperado) => {
    expect(resultadoEpayco(campos)).toBe(esperado);
  });

  it('reads the numeric code from any of its names', () => {
    expect(codigoRespuestaEpayco({ x_cod_respuesta: '1' })).toBe(1);
    expect(codigoRespuestaEpayco({ x_response: 'Aceptada' })).toBeNull();
  });
});
