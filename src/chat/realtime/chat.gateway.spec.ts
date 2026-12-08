import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Namespace, Socket } from 'socket.io';
import type { SecurityPermissionsClient } from '../../common/security/security-permissions.client';
import type { PerfilesService } from '../../perfiles/perfiles.service';
import type { ChatService } from '../chat.service';
import { ChatEventsPublisher } from './chat-events.publisher';
import { ChatGateway, EVENTO_ERROR } from './chat.gateway';

const tokenPara = (sub: number, exp = Math.floor(Date.now() / 1000) + 900) =>
  `h.${Buffer.from(JSON.stringify({ sub: String(sub), exp })).toString('base64url')}.firma`;

const socketFalso = (token?: unknown) => {
  const socket = {
    data: {} as Record<string, unknown>,
    handshake: { auth: token === undefined ? {} : { token } },
    join: jest.fn(async () => undefined),
    emit: jest.fn(),
    disconnect: jest.fn(),
  };
  return socket;
};

type Middleware = (socket: Socket, next: (error?: Error) => void) => void;

describe('ChatGateway (HU-GH-01, CA-08)', () => {
  const convId = '550e8400-e29b-41d4-a716-446655440900';
  const permissions = {
    assertAllowed: jest.fn<SecurityPermissionsClient['assertAllowed']>(),
  };
  const perfiles = {
    assertElegible: jest.fn<PerfilesService['assertElegible']>(),
  };
  const chatService = {
    enviarMensaje: jest.fn<ChatService['enviarMensaje']>(),
  };
  const publisher = new ChatEventsPublisher();
  const gateway = new ChatGateway(
    permissions as unknown as SecurityPermissionsClient,
    perfiles as unknown as PerfilesService,
    chatService as unknown as ChatService,
    publisher,
  );
  let middleware: Middleware;
  const emitirASalas = jest.fn();
  const namespace = {
    use: jest.fn((fn: Middleware) => {
      middleware = fn;
    }),
    to: jest.fn(() => ({ emit: emitirASalas })),
  };

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useRealTimers();
    namespace.use.mockImplementation((fn: Middleware) => {
      middleware = fn;
    });
    namespace.to.mockImplementation(() => ({ emit: emitirASalas }));
    gateway.afterInit(namespace as unknown as Namespace);
    permissions.assertAllowed.mockResolvedValue(undefined);
    perfiles.assertElegible.mockResolvedValue(undefined);
  });

  /** Simula el handshake: middleware y, si lo acepta, la conexión. */
  const conectar = async (token: unknown = tokenPara(42)) => {
    const socket = socketFalso(token);
    const error = await new Promise<(Error & { data?: unknown }) | undefined>(
      (resolve) => middleware(socket as unknown as Socket, resolve),
    );
    if (!error) await gateway.handleConnection(socket as unknown as Socket);
    return { socket, error };
  };

  describe('connection', () => {
    it('validates the token with ms-security before connecting and joins the user room', async () => {
      const token = tokenPara(42);
      const { socket, error } = await conectar(token);

      expect(error).toBeUndefined();
      expect(permissions.assertAllowed).toHaveBeenCalledWith(
        token,
        '/chat/conversaciones',
        'GET',
      );
      expect(perfiles.assertElegible).toHaveBeenCalledWith(42);
      expect(socket.join).toHaveBeenCalledWith('usuario:42');
      expect(socket.disconnect).not.toHaveBeenCalled();
      gateway.handleDisconnect(socket as unknown as Socket);
    });

    it('accepts a token sent with the Bearer prefix', async () => {
      const token = tokenPara(42);
      const { socket } = await conectar(`Bearer ${token}`);

      expect(permissions.assertAllowed).toHaveBeenCalledWith(
        token,
        '/chat/conversaciones',
        'GET',
      );
      gateway.handleDisconnect(socket as unknown as Socket);
    });

    it.each([
      ['without token', null, undefined, 401],
      [
        'with an invalid session',
        tokenPara(42),
        new UnauthorizedException('Token inválido o expirado'),
        401,
      ],
      [
        'without the chat permission',
        tokenPara(42),
        new ForbiddenException('No tiene permiso para acceder a este recurso'),
        403,
      ],
      [
        'when security is down',
        tokenPara(42),
        new ServiceUnavailableException('Servicio de seguridad no disponible'),
        503,
      ],
    ])(
      'refuses the handshake %s (connect_error with status)',
      async (_caso, token, fallo, status) => {
        if (fallo) permissions.assertAllowed.mockRejectedValue(fallo);

        const { socket, error } = await conectar(token);

        expect(error?.data).toEqual(expect.objectContaining({ status }));
        expect(socket.join).not.toHaveBeenCalled();
      },
    );

    it('refuses a user without a hincha or jugador profile (D-1)', async () => {
      perfiles.assertElegible.mockRejectedValue(
        new ForbiddenException(
          'Debes completar tu perfil de hincha o jugador para usar el chat',
        ),
      );

      const { error } = await conectar();

      expect(error?.message).toBe(
        'Debes completar tu perfil de hincha o jugador para usar el chat',
      );
      expect(error?.data).toEqual({
        status: 403,
        message:
          'Debes completar tu perfil de hincha o jugador para usar el chat',
      });
    });

    it('accepts a message sent right after connecting (no auth race)', async () => {
      const { socket } = await conectar();
      chatService.enviarMensaje.mockResolvedValue({
        id: 'm1',
        conversacion_id: convId,
        remitente_user_id: 42,
        remitente_nombre: 'Ana',
        contenido: 'hola',
        enviado_en: new Date(),
      });

      const ack = await gateway.enviar(socket as unknown as Socket, {
        conversacion_id: convId,
        contenido: 'hola',
      });

      expect(ack.ok).toBe(true);
      gateway.handleDisconnect(socket as unknown as Socket);
    });

    it('disconnects a socket that skipped authentication', async () => {
      const socket = socketFalso(tokenPara(42));

      await gateway.handleConnection(socket as unknown as Socket);

      expect(socket.emit).toHaveBeenCalledWith(
        EVENTO_ERROR,
        expect.objectContaining({ status: 401 }),
      );
      expect(socket.disconnect).toHaveBeenCalledWith(true);
    });

    it('disconnects when the token expires', async () => {
      jest.useFakeTimers();
      const { socket } = await conectar(
        tokenPara(42, Math.floor(Date.now() / 1000) + 60),
      );

      jest.advanceTimersByTime(61_000);

      expect(socket.emit).toHaveBeenCalledWith(
        EVENTO_ERROR,
        expect.objectContaining({ status: 401 }),
      );
      expect(socket.disconnect).toHaveBeenCalledWith(true);
    });
  });

  describe('mensaje:enviar', () => {
    const mensaje = {
      id: 'm1',
      conversacion_id: convId,
      remitente_user_id: 42,
      remitente_nombre: 'Ana',
      contenido: 'hola',
      enviado_en: new Date(),
    };

    it('revalidates the session, stores the message and acknowledges it', async () => {
      const token = tokenPara(42);
      const { socket } = await conectar(token);
      chatService.enviarMensaje.mockResolvedValue(mensaje);

      const ack = await gateway.enviar(socket as unknown as Socket, {
        conversacion_id: convId,
        contenido: 'hola',
      });

      expect(permissions.assertAllowed).toHaveBeenLastCalledWith(
        token,
        `/chat/conversaciones/${convId}/mensajes`,
        'POST',
      );
      expect(chatService.enviarMensaje).toHaveBeenCalledWith(
        42,
        convId,
        'hola',
        `Bearer ${token}`,
      );
      expect(ack).toEqual({ ok: true, mensaje });
      gateway.handleDisconnect(socket as unknown as Socket);
    });

    it.each([
      [{ conversacion_id: 'no-uuid', contenido: 'hola' }],
      [{ conversacion_id: convId, contenido: 'x'.repeat(1001) }],
      [{ conversacion_id: convId }],
      [{ conversacion_id: convId, contenido: 'hola', remitente_user_id: 7 }],
    ])('answers 400 for an invalid payload %#', async (payload) => {
      const { socket } = await conectar();

      const ack = await gateway.enviar(socket as unknown as Socket, payload);

      expect(ack).toEqual(expect.objectContaining({ ok: false, status: 400 }));
      expect(chatService.enviarMensaje).not.toHaveBeenCalled();
      gateway.handleDisconnect(socket as unknown as Socket);
    });

    it.each([
      [new BadRequestException('El mensaje no puede estar vacío'), 400],
      [new NotFoundException('La conversación no fue encontrada'), 404],
      [
        new ConflictException(
          'El destinatario no está disponible. La conversación se conserva, pero no puedes enviarle mensajes.',
        ),
        409,
      ],
    ])('returns the service error in the ack (%s)', async (error, status) => {
      const { socket } = await conectar();
      chatService.enviarMensaje.mockRejectedValue(error);

      const ack = await gateway.enviar(socket as unknown as Socket, {
        conversacion_id: convId,
        contenido: ' ',
      });

      expect(ack).toEqual({ ok: false, status, message: error.message });
      expect(socket.disconnect).not.toHaveBeenCalled();
      gateway.handleDisconnect(socket as unknown as Socket);
    });

    it('disconnects when the session was closed meanwhile (FR-016)', async () => {
      const { socket } = await conectar();
      permissions.assertAllowed.mockRejectedValue(
        new UnauthorizedException('Token inválido o expirado'),
      );

      const ack = await gateway.enviar(socket as unknown as Socket, {
        conversacion_id: convId,
        contenido: 'hola',
      });

      expect(ack).toEqual({
        ok: false,
        status: 401,
        message: 'Token inválido o expirado',
      });
      expect(socket.disconnect).toHaveBeenCalledWith(true);
      expect(chatService.enviarMensaje).not.toHaveBeenCalled();
    });

    it('rejects messages from a socket that was not authenticated', async () => {
      const socket = socketFalso();

      const ack = await gateway.enviar(socket as unknown as Socket, {
        conversacion_id: convId,
        contenido: 'hola',
      });

      expect(ack).toEqual(expect.objectContaining({ ok: false, status: 401 }));
    });
  });

  it('publishes new messages to the rooms of both participants', () => {
    const mensaje = {
      id: 'm1',
      conversacion_id: convId,
      remitente_user_id: 42,
      remitente_nombre: 'Ana',
      contenido: 'hola',
      enviado_en: new Date(),
    };
    publisher.mensajeNuevo([7, 42], mensaje);

    expect(namespace.to).toHaveBeenCalledWith(['usuario:7', 'usuario:42']);
    expect(emitirASalas).toHaveBeenCalledWith('mensaje:nuevo', mensaje);
  });
});
