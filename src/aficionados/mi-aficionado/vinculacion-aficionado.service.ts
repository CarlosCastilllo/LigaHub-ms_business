import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { DataSource, EntityManager, IsNull, LessThan, MoreThan } from 'typeorm';
import { isDuplicateEntry } from '../../common/database/is-duplicate-entry';
import { NotificationsClient } from '../../common/notifications/notifications.client';
import { Aficionado } from '../entities/aficionado.entity';
import { MiAficionadoService } from './mi-aficionado.service';
import { VinculacionCuenta, VinculacionSolicitud } from './vinculacion.entity';

const MINUTO = 60_000;
const VIGENCIA = 10;
const ACUSE = 'Si el perfil se puede recuperar, recibirás una clave en su correo registrado.';
const huella = (valor: string) => createHash('sha256').update(valor).digest('hex');
const claveInvalida = () => new BadRequestException('La clave no es válida o ya venció.');
const conflicto = () => new ConflictException('El perfil o la cuenta ya tiene una vinculación.');

@Injectable()
export class VinculacionAficionadoService {
  constructor(
    private readonly db: DataSource,
    private readonly correo: NotificationsClient,
    private readonly propio: MiAficionadoService,
  ) {}

  async solicitar(userId: number, documento: string) {
    const limite = new Date(Date.now() - 60 * MINUTO);
    await this.db.manager.delete(VinculacionSolicitud, { creada: LessThan(limite) });
    await this.db.manager.delete(VinculacionCuenta, { ultima_solicitud: LessThan(limite) });

    const envio = await this.db.transaction('READ COMMITTED', async (tx) => {
      // El upsert adquiere también el bloqueo de una cuenta en su primera petición.
      await tx.query(
        'INSERT INTO vinculacion_cuentas (user_id) VALUES (?) ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)',
        [userId],
      );
      const cuenta = await tx.findOneByOrFail(VinculacionCuenta, { user_id: userId });
      const ahora = new Date();
      if (cuenta.ultima_solicitud && ahora.getTime() - cuenta.ultima_solicitud.getTime() < MINUTO) {
        throw new HttpException('Espera un minuto para solicitar otra clave.', HttpStatus.TOO_MANY_REQUESTS);
      }
      await tx.update(VinculacionCuenta, { user_id: userId }, { ultima_solicitud: ahora });
      await tx.update(VinculacionSolicitud, { user_id: userId, consumida: IsNull() }, { consumida: ahora });
      if (await tx.existsBy(Aficionado, { user_id: userId })) return null;

      const perfil = await tx.findOne(Aficionado, {
        where: { documento, user_id: IsNull() }, lock: { mode: 'pessimistic_write' },
      });
      if (!perfil) return null;
      // El bloqueo del perfil serializa las emisiones de cuentas distintas al mismo buzón.
      const recientes = await tx.countBy(VinculacionSolicitud, {
        aficionado_id: perfil.id, creada: MoreThan(limite),
      });
      if (recientes >= 5) return null;

      const clave = randomBytes(32).toString('base64url');
      const claveHash = huella(clave);
      await tx.insert(VinculacionSolicitud, {
        user_id: userId, aficionado_id: perfil.id, correo_hash: huella(perfil.email),
        clave_hash: claveHash, creada: ahora, vence: new Date(ahora.getTime() + VIGENCIA * MINUTO),
      });
      return { email: perfil.email, clave, claveHash };
    });
    if (envio && !(await this.correo.enviarVinculacion(envio.email, envio.clave, VIGENCIA))) {
      await this.db.manager.update(VinculacionSolicitud, { clave_hash: envio.claveHash }, { consumida: new Date() });
    }
    return { message: ACUSE };
  }

  async confirmar(userId: number, clave: string) {
    try {
      await this.db.transaction('READ COMMITTED', (tx) => this.vincular(tx, userId, huella(clave)));
    } catch (error) {
      if (isDuplicateEntry(error)) throw conflicto();
      throw error;
    }
    return this.propio.findMine(userId);
  }

  private async vincular(tx: EntityManager, userId: number, claveHash: string): Promise<void> {
    const lock = { mode: 'pessimistic_write' } as const;
    await tx.findOne(VinculacionCuenta, { where: { user_id: userId }, lock });
    const solicitud = await tx.findOne(VinculacionSolicitud, {
      where: { user_id: userId, clave_hash: claveHash, consumida: IsNull() }, lock,
    });
    if (!solicitud) throw claveInvalida();

    const perfil = await tx.findOne(Aficionado, { where: { id: solicitud.aficionado_id }, lock });
    if (!perfil || solicitud.vence.getTime() <= Date.now() || huella(perfil.email) !== solicitud.correo_hash) {
      throw claveInvalida();
    }
    if (perfil.user_id !== null) throw conflicto();
    const cambio = await tx.update(Aficionado, { id: perfil.id, user_id: IsNull() }, { user_id: userId });
    if (cambio.affected !== 1) throw conflicto();
    await tx.update(VinculacionSolicitud, { clave_hash: claveHash }, { consumida: new Date() });
  }
}
