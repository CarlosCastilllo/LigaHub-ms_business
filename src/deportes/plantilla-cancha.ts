export enum PlantillaCancha {
  FUTBOL = 'FUTBOL',
  BALONCESTO = 'BALONCESTO',
  TENIS = 'TENIS',
}

export interface DimensionesCancha {
  largo_m: number;
  ancho_m: number;
  ancho_individuales_m?: number;
  lineas_individuales_y_m?: [number, number];
  lineas_dobles_y_m?: [number, number];
}

export const DIMENSIONES_PLANTILLA: Record<PlantillaCancha, DimensionesCancha> =
  {
    [PlantillaCancha.FUTBOL]: {
      largo_m: 105,
      ancho_m: 68,
    },
    [PlantillaCancha.BALONCESTO]: {
      largo_m: 28,
      ancho_m: 15,
    },
    [PlantillaCancha.TENIS]: {
      largo_m: 23.77,
      ancho_m: 10.97,
      ancho_individuales_m: 8.23,
      lineas_individuales_y_m: [1.37, 9.6],
      lineas_dobles_y_m: [0, 10.97],
    },
  };

export const SISTEMA_COORDENADAS = {
  unidad: 'm',
  origen: 'esquina inferior izquierda',
  eje_x: 'largo',
  eje_y: 'ancho',
} as const;

export function dimensionesDeCancha(
  plantilla: PlantillaCancha,
): DimensionesCancha | null {
  return Object.values(PlantillaCancha).includes(plantilla)
    ? DIMENSIONES_PLANTILLA[plantilla]
    : null;
}
