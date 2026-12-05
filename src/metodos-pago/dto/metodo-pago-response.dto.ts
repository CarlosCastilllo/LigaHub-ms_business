import { TipoMetodoPago } from '../entities/metodo-pago.entity';

export class MetodoPagoResponseDto {
  id!: string;
  nombre!: string;
  tipo!: TipoMetodoPago;
  activo!: boolean;
  /**
   * HU-GC-10: cuántos registros de aficionados lo usan. Si es mayor que 0 no
   * se puede eliminar ni cambiar de tipo, solo desactivar.
   */
  total_registros!: number;
}
