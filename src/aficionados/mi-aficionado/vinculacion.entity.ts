import { Column, Entity, ForeignKey, Index, PrimaryColumn } from 'typeorm';
import { Aficionado } from '../entities/aficionado.entity';

@Entity('vinculacion_cuentas')
@Index('IDX_vinculacion_ultima', ['ultima_solicitud'])
export class VinculacionCuenta {
  @PrimaryColumn({ type: 'bigint' })
  user_id!: number;

  @Column({ type: 'datetime', precision: 3, nullable: true })
  ultima_solicitud!: Date | null;
}

@Entity('vinculacion_solicitudes')
@Index('IDX_vinculacion_usuario', ['user_id'])
@Index('IDX_vinculacion_perfil_fecha', ['aficionado_id', 'creada'])
@Index('IDX_vinculacion_creada', ['creada'])
export class VinculacionSolicitud {
  @PrimaryColumn({ type: 'char', length: 64 })
  clave_hash!: string;

  @Column({ type: 'bigint' })
  user_id!: number;

  @Column({ type: 'varchar', length: 36 })
  @ForeignKey(() => Aficionado, 'id', { name: 'FK_vinculacion_aficionado', onDelete: 'CASCADE' })
  aficionado_id!: string;

  @Column({ type: 'char', length: 64 })
  correo_hash!: string;

  @Column({ type: 'datetime', precision: 3 })
  creada!: Date;

  @Column({ type: 'datetime', precision: 3 })
  vence!: Date;

  @Column({ type: 'datetime', precision: 3, nullable: true })
  consumida!: Date | null;
}
