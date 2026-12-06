import { MigrationInterface, QueryRunner } from 'typeorm';

export class UniqueEscenariosTorneo1794180000027
  implements MigrationInterface
{
  name = 'UniqueEscenariosTorneo1794180000027';

  async up(queryRunner: QueryRunner): Promise<void> {
    const repetidas = (await queryRunner.query(`
      SELECT COUNT(*) AS total FROM (
        SELECT \`torneo_id\`, \`escenario_id\`
        FROM \`escenarios_torneo\`
        GROUP BY \`torneo_id\`, \`escenario_id\`
        HAVING COUNT(*) > 1
      ) AS repetidas
    `)) as [{ total: string | number }];
    if (Number(repetidas[0].total) > 0) {
      throw new Error(
        'Cannot add the unique tournament-scenario constraint while duplicate assignments exist. Reconcile duplicate rows before running this migration.',
      );
    }

    await queryRunner.query(`
      ALTER TABLE \`escenarios_torneo\`
      ADD UNIQUE INDEX \`UQ_escenarios_torneo_torneo_escenario\`
      (\`torneo_id\`, \`escenario_id\`)
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`escenarios_torneo\`
      DROP INDEX \`UQ_escenarios_torneo_torneo_escenario\`
    `);
  }
}
