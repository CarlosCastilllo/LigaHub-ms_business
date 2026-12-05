/** HU-GC-11: totales de las apuestas del aficionado (solo los ve él). */
export class ResumenApuestasDto {
  total_apuestas!: number;
  pendientes!: number;
  ganadas!: number;
  perdidas!: number;
  anuladas!: number;
  /** Suma de lo apostado en apuestas ganadas y perdidas. */
  total_apostado!: number;
  /** Lo que pagaron las apuestas ganadas (monto x cuota). */
  total_pagado!: number;
  /** Ganancia neta de las apuestas ganadas: pagado - apostado en ellas. */
  ganancia_neta!: number;
}
