import { MigrationInterface, QueryRunner, TableForeignKey } from 'typeorm';

const FK_MENSAJES_CONVERSACION = 'FK_mensajes_conversacion_id_conversaciones_id';

/**
 * HU-GH-01: chat individual. Una conversación une exactamente dos cuentas de
 * ms-security (user_id normalizados menor < mayor, únicos por par) y guarda
 * sus mensajes. Los user_id son referencias entre servicios, sin FK.
 */
export class CreateChat1794180000022 implements MigrationInterface {
  name = 'CreateChat1794180000022';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE \`conversaciones\` (
        \`id\` varchar(36) NOT NULL,
        \`usuario_menor_id\` bigint NOT NULL,
        \`usuario_mayor_id\` bigint NOT NULL,
        \`usuario_menor_nombre\` varchar(100) NOT NULL,
        \`usuario_menor_email\` varchar(150) NOT NULL,
        \`usuario_mayor_nombre\` varchar(100) NOT NULL,
        \`usuario_mayor_email\` varchar(150) NOT NULL,
        \`creada_en\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        \`ultimo_mensaje_en\` datetime(6) NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE INDEX \`UQ_conversaciones_usuarios\` (\`usuario_menor_id\`, \`usuario_mayor_id\`),
        INDEX \`IDX_conversaciones_usuario_mayor_id\` (\`usuario_mayor_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await queryRunner.query(`
      CREATE TABLE \`mensajes\` (
        \`id\` varchar(36) NOT NULL,
        \`conversacion_id\` varchar(36) NOT NULL,
        \`remitente_user_id\` bigint NOT NULL,
        \`contenido\` varchar(1000) NOT NULL,
        \`enviado_en\` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        PRIMARY KEY (\`id\`),
        INDEX \`IDX_mensajes_conversacion_enviado\` (\`conversacion_id\`, \`enviado_en\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await queryRunner.createForeignKey(
      'mensajes',
      new TableForeignKey({
        name: FK_MENSAJES_CONVERSACION,
        columnNames: ['conversacion_id'],
        referencedTableName: 'conversaciones',
        referencedColumnNames: ['id'],
        onDelete: 'NO ACTION',
        onUpdate: 'NO ACTION',
      }),
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const mensajes = await queryRunner.getTable('mensajes');
    const foreignKey = mensajes?.foreignKeys.find(
      (key) => key.name === FK_MENSAJES_CONVERSACION,
    );
    if (foreignKey) {
      await queryRunner.dropForeignKey('mensajes', foreignKey);
    }
    await queryRunner.dropTable('mensajes');
    await queryRunner.dropTable('conversaciones');
  }
}
