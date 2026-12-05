import type { Marcador } from '../partidos/marcador';
import { EstadoPartido, type Partido } from '../partidos/entities/partido.entity';
import { EstadoApuesta, PronosticoApuesta } from './entities/apuesta.entity';

export type Cuotas = Readonly<Record<PronosticoApuesta, number>>;

/** HU-GC-11: valor permitido por apuesta (pesos). */
export const MONTO_MINIMO_APUESTA = 10_000;
export const MONTO_MAXIMO_APUESTA = 1_000_000;

/** HU-GC-11: rango de cuotas que el administrador puede fijar. */
export const CUOTA_MINIMA = 1.01;
export const CUOTA_MAXIMA = 50;

/**
 * Cuotas fijas que se usan si el administrador habilita las apuestas sin
 * definir las suyas.
 */
export const CUOTAS_POR_PRONOSTICO: Cuotas = Object.freeze({
  [PronosticoApuesta.LOCAL]: 2.0,
  [PronosticoApuesta.EMPATE]: 3.0,
  [PronosticoApuesta.VISITANTE]: 2.5,
});

export function redondear(valor: number): number {
  return Math.round(valor * 100) / 100;
}

export function gananciaPotencial(monto: number, cuota: number): number {
  return redondear(monto * cuota);
}

/**
 * El partido no ha iniciado: sigue programado y su hora no ha llegado. Fuera
 * de eso las apuestas quedan cerradas (no se registran ni se cancelan).
 */
export function partidoSinIniciar(
  partido: Pick<Partido, 'estado' | 'fecha_hora'>,
  ahora: Date = new Date(),
): boolean {
  return (
    partido.estado === EstadoPartido.PROGRAMADO &&
    new Date(partido.fecha_hora).getTime() > ahora.getTime()
  );
}

/** Cuotas del partido; null si el administrador aún no las fijó. */
export function cuotasDelPartido(
  partido: Pick<Partido, 'cuota_local' | 'cuota_empate' | 'cuota_visitante'>,
): Cuotas | null {
  const { cuota_local, cuota_empate, cuota_visitante } = partido;
  if (cuota_local == null || cuota_empate == null || cuota_visitante == null) {
    return null;
  }
  return {
    [PronosticoApuesta.LOCAL]: cuota_local,
    [PronosticoApuesta.EMPATE]: cuota_empate,
    [PronosticoApuesta.VISITANTE]: cuota_visitante,
  };
}

/**
 * Resultado oficial: el marcador por anotaciones, sin penales. Sin goles es
 * empate.
 */
export function resultadoDelMarcador(marcador: Marcador): PronosticoApuesta {
  if (marcador.goles_local > marcador.goles_visitante) {
    return PronosticoApuesta.LOCAL;
  }
  if (marcador.goles_local < marcador.goles_visitante) {
    return PronosticoApuesta.VISITANTE;
  }
  return PronosticoApuesta.EMPATE;
}

/**
 * Valor de la liquidación con la cuota guardada en la apuesta: ganada paga
 * monto x cuota, perdida paga 0 y anulada devuelve el monto.
 */
export function valorLiquidado(
  estado: EstadoApuesta,
  monto: number,
  cuota: number,
): number {
  switch (estado) {
    case EstadoApuesta.GANADA:
      return gananciaPotencial(monto, cuota);
    case EstadoApuesta.PERDIDA:
      return 0;
    case EstadoApuesta.ANULADA:
      return redondear(monto);
    default:
      throw new Error(`Una apuesta ${estado} no tiene valor liquidado`);
  }
}
