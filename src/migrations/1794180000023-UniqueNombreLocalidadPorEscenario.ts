import { MigrationInterface, QueryRunner } from 'typeorm';

export class UniqueNombreLocalidadPorEscenario1794180000023 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    const nombre = "REGEXP_REPLACE(nombre, '^[[:space:]]+|[[:space:]]+$', '')";
    const conflictos: { id: string; escenario_id: string }[] =
      await queryRunner.query(`
        SELECT id, escenario_id FROM (
          SELECT id, escenario_id, clave,
            COUNT(*) OVER (PARTITION BY escenario_id, clave) AS coincidencias
          FROM (
            SELECT id, escenario_id,
              CONVERT(${nombre} USING utf8mb4) COLLATE utf8mb4_unicode_ci AS clave
            FROM localidades
          ) AS nombres
        ) AS comprobacion
        WHERE clave = '' OR coincidencias > 1
        ORDER BY escenario_id, id
      `);
    if (conflictos.length) {
      throw new Error(
        'Revise localidades con nombre vacío o duplicado (escenario/localidad): ' +
          conflictos
            .map(({ escenario_id, id }) => `${escenario_id}/${id}`)
            .join(', '),
      );
    }

    await queryRunner.query(`
      ALTER TABLE localidades
        ADD COLUMN nombre_normalizado VARCHAR(100) CHARACTER SET utf8mb4
          COLLATE utf8mb4_unicode_ci GENERATED ALWAYS AS (${nombre}) STORED,
        ADD UNIQUE INDEX UQ_localidades_nombre_escenario (nombre_normalizado, escenario_id)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE localidades
        DROP INDEX UQ_localidades_nombre_escenario,
        DROP COLUMN nombre_normalizado
    `);
  }
}
