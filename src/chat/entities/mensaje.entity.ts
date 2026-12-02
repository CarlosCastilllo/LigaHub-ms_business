import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import type { Relation } from 'typeorm';
import { decimalToNumber } from '../../common/transformers/decimal.transformer';
import { Conversacion } from './conversacion.entity';

export const LONGITUD_MAXIMA_MENSAJE = 1000;

/** HU-GH-01: mensaje de texto con remitente y fecha de envío (CA-09, CA-10). */
@Entity('mensajes')
@Index('IDX_mensajes_conversacion_enviado', ['conversacion_id', 'enviado_en'])
export class Mensaje {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 36 })
  conversacion_id!: string;

  @ManyToOne(() => Conversacion, (conversacion) => conversacion.mensajes, {
    nullable: false,
    onDelete: 'NO ACTION',
    onUpdate: 'NO ACTION',
  })
  @JoinColumn({
    name: 'conversacion_id',
    foreignKeyConstraintName: 'FK_mensajes_conversacion_id_conversaciones_id',
  })
  conversacion?: Relation<Conversacion>;

  @Column({ type: 'bigint', transformer: decimalToNumber })
  remitente_user_id!: number;

  @Column({ type: 'varchar', length: LONGITUD_MAXIMA_MENSAJE })
  contenido!: string;

  @Column({ type: 'datetime', precision: 6, default: () => 'CURRENT_TIMESTAMP(6)' })
  enviado_en!: Date;
}
