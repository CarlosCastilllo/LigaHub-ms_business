import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * HU-GE-04: venta de entradas con pago electrónico (ePayco).
 * - partidos.venta_habilitada: el administrador abre la boletería del partido.
 * - boletas.estado PENDIENTE_PAGO: la boleta reserva el cupo hasta que ePayco
 *   confirme el pago (pasa a ACTIVA) o lo rechace (pasa a ANULADA).
 * - pagos: una fila por intento de pago, con lo que ePayco confirmó.
 */
export class VentaBoletasConPagoEpayco1794180000025 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`
      ALTER TABLE partidos
        ADD COLUMN venta_habilitada tinyint NOT NULL DEFAULT 0
    `);
    // Los partidos que ya vendían boletas (programados y con escenario)
    // conservan la venta abierta.
    await runner.query(`
      UPDATE partidos SET venta_habilitada = 1
      WHERE estado = 'PROGRAMADO' AND escenario_id IS NOT NULL
    `);

    await runner.query(`
      ALTER TABLE boletas
        MODIFY estado enum('PENDIENTE_PAGO', 'ACTIVA', 'USADA', 'ANULADA')
        NOT NULL DEFAULT 'ACTIVA'
    `);

    await runner.query(`
      CREATE TABLE pagos (
        id varchar(36) NOT NULL PRIMARY KEY,
        boleta_id varchar(36) NOT NULL,
        monto decimal(12,2) NOT NULL,
        moneda varchar(3) NOT NULL DEFAULT 'COP',
        estado enum('PENDIENTE', 'APROBADO', 'RECHAZADO', 'FALLIDO', 'EXPIRADO')
          NOT NULL DEFAULT 'PENDIENTE',
        session_id varchar(100) NULL,
        ref_payco varchar(50) NULL,
        transaction_id varchar(100) NULL,
        cod_respuesta int NULL,
        respuesta varchar(100) NULL,
        franquicia varchar(50) NULL,
        respuesta_raw json NULL,
        fecha_creacion datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
        fecha_vencimiento datetime(6) NOT NULL,
        fecha_confirmacion datetime(6) NULL,
        UNIQUE INDEX UQ_pagos_boleta (boleta_id),
        INDEX IDX_pagos_estado_vencimiento (estado, fecha_vencimiento),
        CONSTRAINT FK_pagos_boleta_id_boletas_id FOREIGN KEY (boleta_id)
          REFERENCES boletas(id) ON DELETE NO ACTION
      ) ENGINE=InnoDB
    `);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.dropTable('pagos', true);
    // Las reservas sin pagar no existen en el esquema anterior.
    await runner.query(
      `UPDATE boletas SET estado = 'ANULADA' WHERE estado = 'PENDIENTE_PAGO'`,
    );
    await runner.query(`
      ALTER TABLE boletas
        MODIFY estado enum('ACTIVA', 'USADA', 'ANULADA') NOT NULL DEFAULT 'ACTIVA'
    `);
    await runner.query(`ALTER TABLE partidos DROP COLUMN venta_habilitada`);
  }
}
