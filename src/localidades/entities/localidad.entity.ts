import { Boleta } from '../../boletas/entities/boleta.entity';
import { decimalToNumber } from '../../common/transformers/decimal.transformer';
import { Escenario } from '../../escenarios/entities/escenario.entity';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  RelationId,
} from 'typeorm';
import type { Relation } from 'typeorm';

@Entity('localidades')
@Index('UQ_localidades_nombre_escenario', ['nombreNormalizado', 'escenario'], {
  unique: true,
})
export class Localidad {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 100 })
  nombre!: string;

  @Column({
    name: 'nombre_normalizado',
    type: 'varchar',
    length: 100,
    charset: 'utf8mb4',
    collation: 'utf8mb4_unicode_ci',
    asExpression: "REGEXP_REPLACE(nombre, '^[[:space:]]+|[[:space:]]+$', '')",
    generatedType: 'STORED',
    select: false,
    insert: false,
    update: false,
  })
  nombreNormalizado!: string;

  @Column({ type: 'int' })
  capacidad!: number;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 2,
    transformer: decimalToNumber,
  })
  precio!: number;

  // Lado dueno de la relacion 1:N Escenario -> Localidad (FK escenario_id).
  @ManyToOne(() => Escenario, (escenario) => escenario.localidades, {
    cascade: false,
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'escenario_id' })
  escenario!: Relation<Escenario>;

  @RelationId((localidad: Localidad) => localidad.escenario)
  escenario_id!: string;

  // Lado inverso de la relacion 1:N Localidad -> Boleta.
  @OneToMany(() => Boleta, (boleta) => boleta.localidad, { cascade: false })
  boletas?: Boleta[];
}
