import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateVinculacionesAficionado1794180000024 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      CREATE TABLE IF NOT EXISTS vinculacion_cuentas (
        user_id bigint NOT NULL PRIMARY KEY,
        ultima_solicitud datetime(3) NULL,
        INDEX IDX_vinculacion_ultima (ultima_solicitud)
      ) ENGINE=InnoDB
    `);
    await runner.query(`
      CREATE TABLE IF NOT EXISTS vinculacion_solicitudes (
        clave_hash char(64) NOT NULL PRIMARY KEY,
        user_id bigint NOT NULL,
        aficionado_id varchar(36) NOT NULL,
        correo_hash char(64) NOT NULL,
        creada datetime(3) NOT NULL,
        vence datetime(3) NOT NULL,
        consumida datetime(3) NULL,
        INDEX IDX_vinculacion_usuario (user_id),
        INDEX IDX_vinculacion_perfil_fecha (aficionado_id, creada),
        INDEX IDX_vinculacion_creada (creada),
        CONSTRAINT FK_vinculacion_aficionado FOREIGN KEY (aficionado_id) REFERENCES aficionados(id) ON DELETE CASCADE
      ) ENGINE=InnoDB
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.dropTable('vinculacion_solicitudes', true);
    await runner.dropTable('vinculacion_cuentas', true);
  }
}
