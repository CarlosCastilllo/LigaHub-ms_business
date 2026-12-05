import { Anotacion } from '../../anotaciones/entities/anotacion.entity';
import { decimalToNumber } from '../../common/transformers/decimal.transformer';
import { Apuesta } from '../../apuestas/entities/apuesta.entity';
import { Boleta } from '../../boletas/entities/boleta.entity';
import { Escenario } from '../../escenarios/entities/escenario.entity';
import { Pelota } from '../../pelotas/entities/pelota.entity';
import { Equipo } from '../../equipos/entities/equipo.entity';
import { Fase } from '../../fases/entities/fase.entity';
import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  RelationId,
} from 'typeorm';
import type { Relation } from 'typeorm';

export enum EstadoPartido {
  PROGRAMADO = 'PROGRAMADO',
  EN_JUEGO = 'EN_JUEGO',
  FINALIZADO = 'FINALIZADO',
  CANCELADO = 'CANCELADO',
}

@Entity('partidos')
export class Partido {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'datetime' })
  fecha_hora!: Date;

  @Column({
    type: 'enum',
    enum: EstadoPartido,
    default: EstadoPartido.PROGRAMADO,
  })
  estado!: EstadoPartido;

  // HU-GE-04: el aficionado solo puede comprar boletas si está habilitada.
  @Column({ type: 'boolean', default: false })
  venta_habilitada!: boolean;

  // HU-GC-11: el aficionado solo puede apostar si el administrador abrió las
  // apuestas del partido. Las cuotas se fijan al habilitarlas y cada apuesta
  // copia la suya al registrarse.
  @Column({ type: 'boolean', default: false })
  apuestas_habilitadas!: boolean;

  @Column({
    type: 'decimal',
    precision: 6,
    scale: 2,
    nullable: true,
    transformer: decimalToNumber,
  })
  cuota_local!: number | null;

  @Column({
    type: 'decimal',
    precision: 6,
    scale: 2,
    nullable: true,
    transformer: decimalToNumber,
  })
  cuota_empate!: number | null;

  @Column({
    type: 'decimal',
    precision: 6,
    scale: 2,
    nullable: true,
    transformer: decimalToNumber,
  })
  cuota_visitante!: number | null;

  @ManyToOne(() => Equipo, (equipo) => equipo.partidos_locales, {
    cascade: false,
    nullable: false,
    onDelete: 'NO ACTION',
  })
  @JoinColumn({ name: 'equipo_local_id' })
  equipo_local!: Relation<Equipo>;

  @RelationId((partido: Partido) => partido.equipo_local)
  equipo_local_id!: string;

  @ManyToOne(() => Equipo, (equipo) => equipo.partidos_visitantes, {
    cascade: false,
    nullable: false,
    onDelete: 'NO ACTION',
  })
  @JoinColumn({ name: 'equipo_visitante_id' })
  equipo_visitante!: Relation<Equipo>;

  @RelationId((partido: Partido) => partido.equipo_visitante)
  equipo_visitante_id!: string;

  // Lado dueno de la relacion 1:N Escenario -> Partido (FK escenario_id).
  // NO ACTION: un escenario con partidos no se puede borrar.
  // Opcional (HU-GC-06): el escenario se asigna cuando corresponda.
  @ManyToOne(() => Escenario, (escenario) => escenario.partidos, {
    cascade: false,
    nullable: true,
    onDelete: 'NO ACTION',
  })
  @JoinColumn({ name: 'escenario_id' })
  escenario?: Relation<Escenario> | null;

  @RelationId((partido: Partido) => partido.escenario)
  escenario_id!: string | null;

  @ManyToOne(() => Fase, (fase) => fase.partidos, {
    cascade: false,
    nullable: true,
    onDelete: 'NO ACTION',
  })
  @JoinColumn({ name: 'fase_id' })
  fase?: Relation<Fase> | null;

  @RelationId((partido: Partido) => partido.fase)
  fase_id!: string | null;

  // Lado inverso de la N:N Aficionado <-> Partido mediante Boleta.
  @OneToMany(() => Boleta, (boleta) => boleta.partido, { cascade: false })
  boletas?: Boleta[];

  // Lado inverso de la N:N Aficionado <-> Partido mediante Apuesta.
  @OneToMany(() => Apuesta, (apuesta) => apuesta.partido, { cascade: false })
  apuestas?: Apuesta[];

  // Lado inverso de la relacion 1:N Partido -> Anotacion (goles, HU-GC-07).
  // El marcador se calcula a partir de ellas; no se guarda en el partido.
  @OneToMany(() => Anotacion, (anotacion) => anotacion.partido, {
    cascade: false,
  })
  anotaciones?: Anotacion[];

  // Lado inverso de la relacion 1:1 Partido <-> Pelota.
  @OneToOne(() => Pelota, (pelota) => pelota.partido)
  pelota?: Pelota | null;
}
