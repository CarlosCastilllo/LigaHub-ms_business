import { MigrationInterface, QueryRunner } from 'typeorm';

const FK_POSICION_PARTIDO = 'FK_posiciones_espaciales_partido_id_partidos_id';

export class AddPartidoToPosicionesEspaciales1794180000028 implements MigrationInterface {
  name = 'AddPartidoToPosicionesEspaciales1794180000028';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE \`posiciones_espaciales\`
      ADD \`partido_id\` varchar(36) NULL
    `);
    await queryRunner.query(`
      ALTER TABLE \`posiciones_espaciales\`
      ADD CONSTRAINT \`${FK_POSICION_PARTIDO}\`
      FOREIGN KEY (\`partido_id\`) REFERENCES \`partidos\`(\`id\`)
      ON DELETE NO ACTION ON UPDATE NO ACTION
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('posiciones_espaciales');
    const foreignKey = table?.foreignKeys.find(
      (key) => key.name === FK_POSICION_PARTIDO,
    );
    if (foreignKey) {
      await queryRunner.dropForeignKey('posiciones_espaciales', foreignKey);
    }
    if (table?.findColumnByName('partido_id')) {
      await queryRunner.dropColumn('posiciones_espaciales', 'partido_id');
    }
  }
}
