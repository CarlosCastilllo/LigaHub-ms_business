import { ConflictException, NotFoundException } from '@nestjs/common';
import { EntityManager, Not } from 'typeorm';
import { Localidad } from '../localidades/entities/localidad.entity';
import { Boleta, EstadoBoleta } from './entities/boleta.entity';

/**
 * Bloquea la localidad y cuenta las boletas no anuladas del partido en ella
 * (las PENDIENTE_PAGO también ocupan cupo); si ya no queda, responde 409.
 * Debe llamarse dentro de una transacción.
 */
export async function assertCupoDisponible(
  manager: EntityManager,
  partidoId: string,
  localidadId: string,
  excluirBoletaId?: string,
): Promise<void> {
  const localidad = await manager.findOne(Localidad, {
    where: { id: localidadId },
    lock: { mode: 'pessimistic_write' },
  });
  if (!localidad) {
    throw new NotFoundException('La localidad no fue encontrada');
  }
  const vendidas = await manager.count(Boleta, {
    where: {
      partido: { id: partidoId },
      localidad: { id: localidadId },
      estado: Not(EstadoBoleta.ANULADA),
      ...(excluirBoletaId ? { id: Not(excluirBoletaId) } : {}),
    },
  });
  if (vendidas >= localidad.capacidad) {
    throw new ConflictException(
      `La localidad "${localidad.nombre}" está agotada para este partido`,
    );
  }
}
