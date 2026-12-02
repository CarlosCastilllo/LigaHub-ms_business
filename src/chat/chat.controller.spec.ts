import { jest } from '@jest/globals';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { Response } from 'express';
import { ChatController } from './chat.controller';
import type { ChatService } from './chat.service';
import { EnviarMensajeDto } from './dto/enviar-mensaje.dto';
import { IniciarConversacionDto } from './dto/iniciar-conversacion.dto';
import { ListarMensajesQuery } from './dto/listar-mensajes.query';

describe('ChatController (HU-GH-01)', () => {
  const service = {
    listar: jest.fn<ChatService['listar']>(),
    iniciar: jest.fn<ChatService['iniciar']>(),
    historial: jest.fn<ChatService['historial']>(),
    enviarMensaje: jest.fn<ChatService['enviarMensaje']>(),
  };
  const controller = new ChatController(service as unknown as ChatService);
  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
  const convId = '550e8400-e29b-41d4-a716-446655440900';
  const respuesta = (nueva: boolean) =>
    ({
      id: convId,
      participante: { user_id: 7, nombre: 'Dairo', email: 'd@l.t', perfiles: [] },
      ultimo_mensaje: null,
      creada_en: new Date(),
      ultimo_mensaje_en: null,
      nueva,
    }) as Awaited<ReturnType<ChatService['iniciar']>>;

  beforeEach(() => jest.resetAllMocks());

  it.each([
    [true, 201],
    [false, 200],
  ])('answers nueva=%s with HTTP %s (CA-07)', async (nueva, status) => {
    service.iniciar.mockResolvedValue(respuesta(nueva));
    const setStatus = jest.fn();
    const res = { status: setStatus } as unknown as Response;

    await expect(
      controller.iniciar(42, 'Bearer t', { email: 'dairo@liga.test' }, res),
    ).resolves.toEqual(expect.objectContaining({ nueva }));
    expect(service.iniciar).toHaveBeenCalledWith(42, 'Bearer t', { email: 'dairo@liga.test' });
    expect(setStatus).toHaveBeenCalledWith(status);
  });

  it('delegates listing, history and sending with the session user', async () => {
    await controller.listar(42, 'Bearer t');
    await controller.historial(42, convId, { limite: 20 });
    await controller.enviar(42, convId, { contenido: 'hola' }, 'Bearer t');

    expect(service.listar).toHaveBeenCalledWith(42, 'Bearer t');
    expect(service.historial).toHaveBeenCalledWith(42, convId, { limite: 20 });
    expect(service.enviarMensaje).toHaveBeenCalledWith(42, convId, 'hola', 'Bearer t');
  });

  describe('validation', () => {
    it('normalizes the email and rejects invalid or extra fields (CA-03)', async () => {
      await expect(
        pipe.transform({ email: '  Dairo@Liga.TEST ' }, { type: 'body', metatype: IniciarConversacionDto }),
      ).resolves.toEqual(expect.objectContaining({ email: 'dairo@liga.test' }));

      for (const body of [{ email: 'no-es-correo' }, { email: 'a@b.co', user_id: 7 }, {}]) {
        await expect(
          pipe.transform(body, { type: 'body', metatype: IniciarConversacionDto }),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
    });

    it('rejects a message longer than 1000 characters or with a forced sender (CA-13)', async () => {
      for (const body of [
        { contenido: 'x'.repeat(1001) },
        { contenido: 'hola', remitente_user_id: 7 },
        { contenido: 5 },
      ]) {
        await expect(
          pipe.transform(body, { type: 'body', metatype: EnviarMensajeDto }),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
    });

    it('validates the history query', async () => {
      await expect(
        pipe.transform({ limite: '20', antes: '2026-12-01T10:00:00Z' }, { type: 'query', metatype: ListarMensajesQuery }),
      ).resolves.toEqual(expect.objectContaining({ limite: 20 }));

      for (const query of [{ limite: '0' }, { limite: '101' }, { antes: 'ayer' }]) {
        await expect(
          pipe.transform(query, { type: 'query', metatype: ListarMensajesQuery }),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
    });
  });
});
