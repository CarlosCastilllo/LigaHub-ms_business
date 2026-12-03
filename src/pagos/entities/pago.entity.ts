import { Boleta } from '../../boletas/entities/boleta.entity';
import { decimalToNumber } from '../../common/transformers/decimal.transformer';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  RelationId,
} from 'typeorm';
import type { Relation } from 'typeorm';

export enum EstadoPago {
  PENDIENTE = 'PENDIENTE',
  APROBADO = 'APROBADO',
  RECHAZADO = 'RECHAZADO',
  FALLIDO = 'FALLIDO',
  // La reserva venció sin que ePayco confirmara el pago.
  EXPIRADO = 'EXPIRADO',
}

/**
 * HU-GE-04: intento de pago de una boleta en ePayco. El id viaja a ePayco
 * como `invoice` y vuelve en la confirmación como `x_id_invoice`.
 */
@Entity('pagos')
export class Pago {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @OneToOne(() => Boleta, { nullable: false, onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'boleta_id' })
  boleta!: Relation<Boleta>;

  @RelationId((pago: Pago) => pago.boleta)
  boleta_id!: string;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: decimalToNumber,
  })
  monto!: number;

  @Column({ type: 'varchar', length: 3, default: 'COP' })
  moneda!: string;

  @Column({ type: 'enum', enum: EstadoPago, default: EstadoPago.PENDIENTE })
  estado!: EstadoPago;

  // Sesión del checkout de ePayco (Smart Checkout v2).
  @Column({ type: 'varchar', length: 100, nullable: true })
  session_id!: string | null;

  // Datos que ePayco envía en la confirmación.
  @Column({ type: 'varchar', length: 50, nullable: true })
  ref_payco!: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  transaction_id!: string | null;

  @Column({ type: 'int', nullable: true })
  cod_respuesta!: number | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  respuesta!: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  franquicia!: string | null;

  // Copia de la última confirmación recibida (sin datos de la tarjeta).
  @Column({ type: 'json', nullable: true })
  respuesta_raw!: Record<string, string> | null;

  @CreateDateColumn({ type: 'datetime' })
  fecha_creacion!: Date;

  // Hasta cuándo la boleta reserva el cupo sin pago confirmado.
  @Column({ type: 'datetime' })
  fecha_vencimiento!: Date;

  @Column({ type: 'datetime', nullable: true })
  fecha_confirmacion!: Date | null;
}
