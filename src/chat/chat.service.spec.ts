import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EntityManager, QueryFailedError, Repository } from 'typeorm';
import type { SecurityAccount, SecurityUsersClient } from '../common/security/security-users.client';
import type { PerfilesResponseDto } from '../perfiles/dto/perfiles-response.dto';
import { PerfilesService } from '../perfiles/perfiles.service';
import { ChatService } from './chat.service';
import { Conversacion } from './entities/conversacion.entity';
import { Mensaje } from './entities/mensaje.entity';
import type { ChatEventsPublisher } from './realtime/chat-events.publisher';

describe('ChatService (HU-GH-01)', () => {
  const ANA = 42;
  const DAIRO = 7;
  const CARLA = 99;
  const auth = 'Bearer token-ana';
  const convId = '550e8400-e29b-41d4-a716-446655440900';
  const ana: SecurityAccount = { id: ANA, name: 'Ana', email: 'ana@liga.test' };
  const dairo: SecurityAccount = { id: DAIRO, name: 'Dairo Moreno', email: 'dairo@liga.test' };

  const perfiles = (userId: number, hincha: boolean, jugador: boolean | null): PerfilesResponseDto => ({
    user_id: userId,
    aficionado: hincha ? { id: `afi-${userId}`, nombre: 'x' } : null,
    jugador: jugador === null ? null : { id: `jug-${userId}`, activo: jugador },
  });

  const conversacion = (extra: Partial<Conversacion> = {}) =>
    Object.assign(new Conversacion(), {
      id: convId,
      usuario_menor_id: DAIRO,
      usuario_mayor_id: ANA,
      usuario_menor_nombre: 'Dairo Moreno',
      usuario_menor_email: 'dairo@liga.test',
      usuario_mayor_nombre: 'Ana',
      usuario_mayor_email: 'ana@liga.test',
      creada_en: new Date('2026-12-01T10:00:00Z'),
      ultimo_mensaje_en: null,
      ...extra,
    });

  let conversaciones: {
    find: jest.Mock<Repository<Conversacion>['find']>;
    findOne: jest.Mock<Repository<Conversacion>['findOne']>;
    save: jest.Mock<(entity: Conversacion) => Promise<Conversacion>>;
    manager: { transaction: jest.Mock };
  };
  let mensajes: {
    find: jest.Mock<Repository<Mensaje>['find']>;
    findOne: jest.Mock<Repository<Mensaje>['findOne']>;
  };
  let manager: { save: jest.Mock; update: jest.Mock };
  let perfilesPorUsuario: Map<number, PerfilesResponseDto>;
  let securityUsers: {
    lookupByEmail: jest.Mock<SecurityUsersClient['lookupByEmail']>;
    findCurrentUser: jest.Mock<SecurityUsersClient['findCurrentUser']>;
    estadoDeCuentas: jest.Mock<SecurityUsersClient['estadoDeCuentas']>;
  };
  let cuentasInactivas: Set<number>;
  let publisher: { mensajeNuevo: jest.Mock<ChatEventsPublisher['mensajeNuevo']> };
  let perfilesService: PerfilesService;
  let service: ChatService;

  beforeEach(() => {
    perfilesPorUsuario = new Map([
      [ANA, perfiles(ANA, true, null)],
      [DAIRO, perfiles(DAIRO, true, true)],
      [CARLA, perfiles(CARLA, true, null)],
    ]);
    perfilesService = new PerfilesService({} as never, {} as never);
    jest
      .spyOn(perfilesService, 'resolverPerfiles')
      .mockImplementation(async (id: number) => perfilesPorUsuario.get(id) ?? perfiles(id, false, null));
    jest.spyOn(perfilesService, 'resolverTiposDe').mockImplementation(async (ids: number[]) => {
      const tipos = new Map<number, ('HINCHA' | 'JUGADOR')[]>();
      for (const id of ids) {
        const p = perfilesPorUsuario.get(id);
        const t: ('HINCHA' | 'JUGADOR')[] = [];
        if (p?.aficionado) t.push('HINCHA');
        if (p?.jugador?.activo) t.push('JUGADOR');
        tipos.set(id, t);
      }
      return tipos;
    });

    manager = {
      save: jest.fn(async (entity: unknown) => Object.assign(entity as object, { id: 'msg-1' })),
      update: jest.fn(async () => undefined),
    };
    conversaciones = {
      find: jest.fn(),
      findOne: jest.fn(),
      save: jest.fn(async (entity: Conversacion) =>
        Object.assign(entity, { id: entity.id ?? convId }),
      ),
      manager: {
        transaction: jest.fn(async (work: unknown) =>
          (work as (m: EntityManager) => Promise<unknown>)(manager as unknown as EntityManager),
        ),
      },
    };
    conversaciones.findOne.mockResolvedValue(null);
    mensajes = { find: jest.fn(), findOne: jest.fn() };
    mensajes.find.mockResolvedValue([]);
    mensajes.findOne.mockResolvedValue(null);
    securityUsers = { lookupByEmail: jest.fn(), findCurrentUser: jest.fn(), estadoDeCuentas: jest.fn() };
    securityUsers.lookupByEmail.mockResolvedValue(dairo);
    securityUsers.findCurrentUser.mockResolvedValue(ana);
    cuentasInactivas = new Set();
    securityUsers.estadoDeCuentas.mockImplementation(
      async (ids: number[]) => new Map(ids.map((id) => [id, !cuentasInactivas.has(id)])),
    );
    publisher = { mensajeNuevo: jest.fn() };

    service = new ChatService(
      conversaciones as unknown as Repository<Conversacion>,
      mensajes as unknown as Repository<Mensaje>,
      perfilesService,
      securityUsers as unknown as SecurityUsersClient,
      publisher as unknown as ChatEventsPublisher,
    );
  });

  describe('iniciar', () => {
    const dto = { email: 'dairo@liga.test' };

    it('creates a conversation between the two accounts, ordered menor < mayor (CA-03, CA-06)', async () => {
      const result = await service.iniciar(ANA, auth, dto);

      expect(securityUsers.lookupByEmail).toHaveBeenCalledWith('dairo@liga.test', auth);
      expect(conversaciones.save).toHaveBeenCalledWith(
        expect.objectContaining({
          usuario_menor_id: DAIRO,
          usuario_mayor_id: ANA,
          usuario_menor_nombre: 'Dairo Moreno',
          usuario_mayor_nombre: 'Ana',
        }),
      );
      expect(result).toEqual(
        expect.objectContaining({
          nueva: true,
          participante: {
            user_id: DAIRO,
            nombre: 'Dairo Moreno',
            email: 'dairo@liga.test',
            perfiles: ['HINCHA', 'JUGADOR'],
            disponible: true,
          },
          ultimo_mensaje: null,
        }),
      );
    });

    it('continues the existing conversation from either side (CA-07)', async () => {
      conversaciones.findOne.mockResolvedValue(conversacion());

      const result = await service.iniciar(ANA, auth, dto);

      expect(result.nueva).toBe(false);
      expect(result.id).toBe(convId);
      expect(conversaciones.findOne).toHaveBeenCalledWith({
        where: { usuario_menor_id: DAIRO, usuario_mayor_id: ANA },
      });

      // Dairo inicia con el correo de Ana: misma pareja normalizada.
      securityUsers.lookupByEmail.mockResolvedValue(ana);
      securityUsers.findCurrentUser.mockResolvedValue(dairo);
      const desdeDairo = await service.iniciar(DAIRO, 'Bearer token-dairo', { email: 'ana@liga.test' });
      expect(desdeDairo.id).toBe(convId);
      expect(desdeDairo.participante.user_id).toBe(ANA);
    });

    it('reuses the conversation created by a simultaneous request (CA-07)', async () => {
      conversaciones.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(conversacion());
      conversaciones.save.mockRejectedValueOnce(
        new QueryFailedError('INSERT', [], { code: 'ER_DUP_ENTRY' } as never),
      );

      const result = await service.iniciar(ANA, auth, dto);

      expect(result).toEqual(expect.objectContaining({ id: convId, nueva: false }));
    });

    it('rejects starting a conversation with oneself (CA-06)', async () => {
      securityUsers.lookupByEmail.mockResolvedValue(ana);

      await expect(service.iniciar(ANA, auth, { email: 'ana@liga.test' })).rejects.toThrow(
        new BadRequestException('No puedes iniciar una conversación contigo mismo'),
      );
      expect(conversaciones.save).not.toHaveBeenCalled();
    });

    it.each([
      ['no account or an inactive one', () => securityUsers.lookupByEmail.mockResolvedValue(null)],
      ['an account without profiles', () => perfilesPorUsuario.set(DAIRO, perfiles(DAIRO, false, null))],
      ['an inactive jugador only', () => perfilesPorUsuario.set(DAIRO, perfiles(DAIRO, false, false))],
    ])('answers the same 404 for %s (CA-04, CA-05)', async (_caso, preparar) => {
      preparar();

      await expect(service.iniciar(ANA, auth, dto)).rejects.toThrow(
        new NotFoundException('El destinatario no está disponible'),
      );
      expect(conversaciones.save).not.toHaveBeenCalled();
    });

    it('requires the sender to be hincha or active jugador (D-1)', async () => {
      perfilesPorUsuario.set(ANA, perfiles(ANA, false, null));

      await expect(service.iniciar(ANA, auth, dto)).rejects.toBeInstanceOf(ForbiddenException);
      expect(securityUsers.lookupByEmail).not.toHaveBeenCalled();
    });

    it('propagates an unavailable security service', async () => {
      securityUsers.lookupByEmail.mockRejectedValue(
        new ServiceUnavailableException('Servicio de seguridad no disponible'),
      );

      await expect(service.iniciar(ANA, auth, dto)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it('treats a person with both profiles as a single participant (CA-17)', async () => {
      const primera = await service.iniciar(ANA, auth, dto);
      conversaciones.findOne.mockResolvedValue(conversacion());
      const segunda = await service.iniciar(ANA, auth, dto);

      expect(primera).toEqual(expect.objectContaining({ id: convId, nueva: true }));
      expect(segunda).toEqual(expect.objectContaining({ id: convId, nueva: false }));
      expect(segunda.participante.perfiles).toEqual(['HINCHA', 'JUGADOR']);
    });
  });

  describe('enviarMensaje', () => {
    beforeEach(() => conversaciones.findOne.mockResolvedValue(conversacion()));

    it('stores the trimmed text with sender and date and emits it to both participants (CA-08, CA-09, CA-10)', async () => {
      const result = await service.enviarMensaje(ANA, convId, '  ¡Gran partido!  ', auth);

      expect(securityUsers.estadoDeCuentas).toHaveBeenCalledWith([DAIRO], auth);

      expect(conversaciones.findOne).toHaveBeenCalledWith({
        where: [
          { id: convId, usuario_menor_id: ANA },
          { id: convId, usuario_mayor_id: ANA },
        ],
      });
      expect(manager.save).toHaveBeenCalledWith(
        expect.objectContaining({
          conversacion_id: convId,
          remitente_user_id: ANA,
          contenido: '¡Gran partido!',
          enviado_en: expect.any(Date),
        }),
      );
      expect(manager.update).toHaveBeenCalledWith(
        Conversacion,
        { id: convId },
        { ultimo_mensaje_en: expect.any(Date) },
      );
      expect(result).toEqual(
        expect.objectContaining({
          conversacion_id: convId,
          remitente_user_id: ANA,
          remitente_nombre: 'Ana',
          contenido: '¡Gran partido!',
        }),
      );
      expect(publisher.mensajeNuevo).toHaveBeenCalledWith([DAIRO, ANA], result);
    });

    it.each(['', '   ', '\n\t'])('rejects an empty message %j (CA-13)', async (contenido) => {
      await expect(service.enviarMensaje(ANA, convId, contenido)).rejects.toThrow(
        new BadRequestException('El mensaje no puede estar vacío'),
      );
      expect(manager.save).not.toHaveBeenCalled();
      expect(publisher.mensajeNuevo).not.toHaveBeenCalled();
    });

    describe('recipient that is no longer available (CA-18)', () => {
      const bloqueo = new ConflictException(
        'El destinatario no está disponible. La conversación se conserva, pero no puedes enviarle mensajes.',
      );

      it.each([
        ['an inactive account', () => cuentasInactivas.add(DAIRO)],
        ['a deleted account', () =>
          securityUsers.estadoDeCuentas.mockResolvedValue(new Map([[DAIRO, false]]))],
        ['no profile anymore', () => perfilesPorUsuario.set(DAIRO, perfiles(DAIRO, false, null))],
        ['only an inactive jugador profile', () => perfilesPorUsuario.set(DAIRO, perfiles(DAIRO, false, false))],
      ])('blocks the message to %s without storing or emitting it', async (_caso, preparar) => {
        preparar();

        await expect(service.enviarMensaje(ANA, convId, 'hola', auth)).rejects.toThrow(bloqueo);
        expect(manager.save).not.toHaveBeenCalled();
        expect(manager.update).not.toHaveBeenCalled();
        expect(publisher.mensajeNuevo).not.toHaveBeenCalled();
      });

      it('allows writing again when the recipient becomes available (D-6)', async () => {
        cuentasInactivas.add(DAIRO);
        await expect(service.enviarMensaje(ANA, convId, 'hola', auth)).rejects.toThrow(bloqueo);

        cuentasInactivas.delete(DAIRO);
        await expect(service.enviarMensaje(ANA, convId, 'hola', auth)).resolves.toEqual(
          expect.objectContaining({ contenido: 'hola' }),
        );
      });

      it('keeps a hincha with an inactive jugador profile available', async () => {
        perfilesPorUsuario.set(DAIRO, perfiles(DAIRO, true, false));

        await expect(service.enviarMensaje(ANA, convId, 'hola', auth)).resolves.toBeDefined();
      });

      it('keeps the history readable for the sender (conversation preserved)', async () => {
        cuentasInactivas.add(DAIRO);
        mensajes.find.mockResolvedValue([]);

        await expect(service.historial(ANA, convId, {})).resolves.toEqual([]);
      });

      it('propagates an unavailable security service', async () => {
        securityUsers.estadoDeCuentas.mockRejectedValue(
          new ServiceUnavailableException('Servicio de seguridad no disponible'),
        );

        await expect(service.enviarMensaje(ANA, convId, 'hola', auth)).rejects.toBeInstanceOf(
          ServiceUnavailableException,
        );
        expect(manager.save).not.toHaveBeenCalled();
      });
    });

    it('answers 404 to someone who is not a participant (CA-12)', async () => {
      conversaciones.findOne.mockResolvedValue(null);

      await expect(service.enviarMensaje(CARLA, convId, 'hola')).rejects.toThrow(
        new NotFoundException('La conversación no fue encontrada'),
      );
      expect(manager.save).not.toHaveBeenCalled();
    });
  });

  describe('historial', () => {
    const mensaje = (id: string, remitente: number, iso: string) =>
      Object.assign(new Mensaje(), {
        id,
        conversacion_id: convId,
        remitente_user_id: remitente,
        contenido: `texto ${id}`,
        enviado_en: new Date(iso),
      });

    it('returns the latest page in ascending order with the sender name (CA-09, CA-10)', async () => {
      conversaciones.findOne.mockResolvedValue(conversacion());
      mensajes.find.mockResolvedValue([
        mensaje('m2', DAIRO, '2026-12-01T10:01:00Z'),
        mensaje('m1', ANA, '2026-12-01T10:00:00Z'),
      ]);

      const result = await service.historial(ANA, convId, {});

      expect(mensajes.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { conversacion_id: convId }, take: 50 }),
      );
      expect(result.map((m) => [m.id, m.remitente_nombre])).toEqual([
        ['m1', 'Ana'],
        ['m2', 'Dairo Moreno'],
      ]);
    });

    it('pages backwards with the "antes" cursor', async () => {
      conversaciones.findOne.mockResolvedValue(conversacion());

      await service.historial(ANA, convId, { antes: '2026-12-01T10:00:00Z', limite: 10 });

      const [opciones] = mensajes.find.mock.calls[0] as [{ where: { enviado_en: unknown }; take: number }];
      expect(opciones.take).toBe(10);
      expect(opciones.where.enviado_en).toEqual(
        expect.objectContaining({ _type: 'lessThan', _value: new Date('2026-12-01T10:00:00Z') }),
      );
    });

    it('answers 404 to someone who is not a participant (CA-12)', async () => {
      await expect(service.historial(CARLA, convId, {})).rejects.toBeInstanceOf(NotFoundException);
      expect(mensajes.find).not.toHaveBeenCalled();
    });
  });

  describe('listar', () => {
    it('lists only my conversations, showing the other participant and the last message (CA-11)', async () => {
      const conCarla = conversacion({
        id: 'conv-carla',
        usuario_menor_id: ANA,
        usuario_mayor_id: CARLA,
        usuario_menor_nombre: 'Ana',
        usuario_mayor_nombre: 'Carla',
        usuario_mayor_email: 'carla@liga.test',
      });
      conversaciones.find.mockResolvedValue([conversacion(), conCarla]);
      mensajes.findOne.mockImplementation(async (opciones) =>
        (opciones as { where: { conversacion_id: string } }).where.conversacion_id === convId
          ? Object.assign(new Mensaje(), {
              contenido: 'hola',
              enviado_en: new Date('2026-12-01T10:05:00Z'),
              remitente_user_id: DAIRO,
            })
          : null,
      );

      cuentasInactivas.add(CARLA);
      const result = await service.listar(ANA, auth);

      expect(securityUsers.estadoDeCuentas).toHaveBeenCalledTimes(1);
      expect(securityUsers.estadoDeCuentas).toHaveBeenCalledWith([DAIRO, CARLA], auth);
      expect(result.map((c) => c.participante.disponible)).toEqual([true, false]);
      expect(conversaciones.find).toHaveBeenCalledWith({
        where: [{ usuario_menor_id: ANA }, { usuario_mayor_id: ANA }],
        order: { ultimo_mensaje_en: 'DESC', creada_en: 'DESC' },
      });
      expect(result.map((c) => c.participante.user_id)).toEqual([DAIRO, CARLA]);
      expect(result[0].ultimo_mensaje).toEqual(
        expect.objectContaining({ contenido: 'hola', remitente_user_id: DAIRO }),
      );
      expect(result[1]).toEqual(
        expect.objectContaining({
          ultimo_mensaje: null,
          participante: expect.objectContaining({ nombre: 'Carla', perfiles: ['HINCHA'] }),
        }),
      );
    });

    it('requires a hincha or jugador profile (D-1)', async () => {
      perfilesPorUsuario.set(ANA, perfiles(ANA, false, null));

      await expect(service.listar(ANA)).rejects.toBeInstanceOf(ForbiddenException);
      expect(conversaciones.find).not.toHaveBeenCalled();
    });
  });
});
