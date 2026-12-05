import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * HU-GC-11: apuestas sobre partidos.
 * - partidos.apuestas_habilitadas y cuota_*: el administrador abre las
 *   apuestas del partido y fija la cuota de cada resultado.
 * - apuestas.valor_liquidado, fecha_liquidacion y motivo_anulacion: resultado
 *   de la liquidación (valor pagado o devuelto) y motivo si se anuló.
 */
export class ApuestasHabilitadasYLiquidacion1794180000026
  implements MigrationInterface
{
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE partidos
        ADD COLUMN apuestas_habilitadas tinyint NOT NULL DEFAULT 0,
        ADD COLUMN cuota_local decimal(6,2) NULL,
        ADD COLUMN cuota_empate decimal(6,2) NULL,
        ADD COLUMN cuota_visitante decimal(6,2) NULL
    `);
    // Los partidos programados que ya tenían apuestas siguen abiertos con la
    // tabla fija que se usaba hasta ahora.
    await runner.query(`
      UPDATE partidos p
      SET p.apuestas_habilitadas = 1,
          p.cuota_local = 2.00,
          p.cuota_empate = 3.00,
          p.cuota_visitante = 2.50
      WHERE p.estado = 'PROGRAMADO'
        AND EXISTS (SELECT 1 FROM apuestas a WHERE a.partido_id = p.id)
    `);

    await runner.query(`
      ALTER TABLE apuestas
        ADD COLUMN valor_liquidado decimal(12,2) NULL,
        ADD COLUMN fecha_liquidacion datetime NULL,
        ADD COLUMN motivo_anulacion
          enum('CANCELADA_POR_AFICIONADO', 'PARTIDO_CANCELADO') NULL
    `);
    // Las apuestas que el administrador ya había marcado a mano quedan con su
    // valor liquidado según la regla de la HU.
    await runner.query(`
      UPDATE apuestas
      SET valor_liquidado = CASE estado
            WHEN 'GANADA' THEN ROUND(monto * cuota, 2)
            WHEN 'PERDIDA' THEN 0
            ELSE monto
          END,
          fecha_liquidacion = NOW()
      WHERE estado <> 'PENDIENTE'
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE apuestas
        DROP COLUMN motivo_anulacion,
        DROP COLUMN fecha_liquidacion,
        DROP COLUMN valor_liquidado
    `);
    await runner.query(`
      ALTER TABLE partidos
        DROP COLUMN cuota_visitante,
        DROP COLUMN cuota_empate,
        DROP COLUMN cuota_local,
        DROP COLUMN apuestas_habilitadas
    `);
  }
}
