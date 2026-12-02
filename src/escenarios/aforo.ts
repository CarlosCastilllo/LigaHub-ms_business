import { NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Localidad } from '../localidades/entities/localidad.entity';
import { Escenario } from './entities/escenario.entity';

// El escenario es el punto común de bloqueo para las escrituras que consumen cupos.
export async function bloquearEscenario(tx: EntityManager, id: string) {
  const escenario = await tx.getRepository(Escenario).findOne({
    where: { id },
    lock: { mode: 'pessimistic_write' },
  });
  if (!escenario) throw new NotFoundException('El escenario no fue encontrado');
  return escenario;
}

export async function cuposAsignados(tx: EntityManager, escenarioId: string) {
  const total = await tx.getRepository(Localidad).sum('capacidad', {
    escenario: { id: escenarioId },
  });
  return total ?? 0;
}
