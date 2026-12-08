import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddPlantillaCanchaToDeportes1794180000029 implements MigrationInterface {
  name = 'AddPlantillaCanchaToDeportes1794180000029';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`deportes\`
      ADD \`plantilla_cancha\` enum('FUTBOL','BALONCESTO','TENIS')
      NOT NULL DEFAULT 'FUTBOL'
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('deportes');
    if (table?.findColumnByName('plantilla_cancha')) {
      await queryRunner.dropColumn('deportes', 'plantilla_cancha');
    }
  }
}
