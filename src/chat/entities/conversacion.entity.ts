import { Column, Entity, Index, OneToMany, PrimaryGeneratedColumn, Unique } from 'typeorm';
import type { Relation } from 'typeorm';
import { decimalToNumber } from '../../common/transformers/decimal.transformer';
import { Mensaje } from './mensaje.entity';

/**
 * HU-GH-01. Conversación privada entre exactamente dos cuentas de ms-security
 * (CA-06, CA-14). Los participantes se guardan normalizados (menor < mayor),
 * de modo que el índice único impide una segunda conversación del mismo par
 * (CA-07). Nombre y correo son una copia de la cuenta, refrescada al iniciar.
 */
@Entity('conversaciones')
@Unique('UQ_conversaciones_usuarios', ['usuario_menor_id', 'usuario_mayor_id'])
export class Conversacion {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'bigint', transformer: decimalToNumber })
  usuario_menor_id!: number;

  @Index('IDX_conversaciones_usuario_mayor_id')
  @Column({ type: 'bigint', transformer: decimalToNumber })
  usuario_mayor_id!: number;

  @Column({ type: 'varchar', length: 100 })
  usuario_menor_nombre!: string;

  @Column({ type: 'varchar', length: 150 })
  usuario_menor_email!: string;

  @Column({ type: 'varchar', length: 100 })
  usuario_mayor_nombre!: string;

  @Column({ type: 'varchar', length: 150 })
  usuario_mayor_email!: string;

  @Column({ type: 'datetime', precision: 6, default: () => 'CURRENT_TIMESTAMP(6)' })
  creada_en!: Date;

  @Column({ type: 'datetime', precision: 6, nullable: true })
  ultimo_mensaje_en!: Date | null;

  @OneToMany(() => Mensaje, (mensaje) => mensaje.conversacion, { cascade: false })
  mensajes?: Relation<Mensaje[]>;
}
