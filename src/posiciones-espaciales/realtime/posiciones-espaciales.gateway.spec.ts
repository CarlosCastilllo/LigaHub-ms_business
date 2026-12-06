import { jest } from '@jest/globals';
import type { Socket } from 'socket.io';
import type { SecurityPermissionsClient } from '../../common/security/security-permissions.client';
import { CreatePosicionEspacialDto } from '../dto/create-posicion-espacial.dto';
import { PosicionEspacialResponseDto } from '../dto/posicion-espacial-response.dto';
import type { PosicionesEspacialesService } from '../posiciones-espaciales.service';
import {
  POSICION_ACTUALIZADA_EVENT,
  PosicionesEspacialesGateway,
} from './posiciones-espaciales.gateway';

describe('PosicionesEspacialesGateway', () => {
  let gateway: PosicionesEspacialesGateway;
  let permissions: jest.Mocked<
    Pick<SecurityPermissionsClient, 'assertAllowed'>
  >;
  let posicionesService: jest.Mocked<
    Pick<PosicionesEspacialesService, 'findByPartido' | 'create'>
  >;

  const partidoId = '550e8400-e29b-41d4-a716-446655440213';
  const jugadorId = '550e8400-e29b-41d4-a716-446655440210';
  const token = 'jwt-token';
  const posicion: PosicionEspacialResponseDto = {
    id: '550e8400-e29b-41d4-a716-446655440212',
    partido_id: partidoId,
    jugador_id: jugadorId,
    pelota_id: null,
    x: 45,
    y: 22,
    tiempo_segundos: 30,
  };

  beforeEach(() => {
    permissions = {
      assertAllowed: jest.fn<SecurityPermissionsClient['assertAllowed']>(),
    };
    posicionesService = {
      findByPartido: jest.fn<PosicionesEspacialesService['findByPartido']>(),
      create: jest.fn<PosicionesEspacialesService['create']>(),
    };
    permissions.assertAllowed.mockResolvedValue(undefined);
    posicionesService.findByPartido.mockResolvedValue([]);
    posicionesService.create.mockResolvedValue(posicion);
    gateway = new PosicionesEspacialesGateway(
      permissions as unknown as SecurityPermissionsClient,
      posicionesService as unknown as PosicionesEspacialesService,
    );
  });

  it('joins a match room after authorizing and loading its position history', async () => {
    const { cliente, join } = socket();

    await expect(
      gateway.unirse(cliente, { partido_id: partidoId }),
    ).resolves.toEqual({ ok: true, data: [] });

    const assertAllowed = permissions.assertAllowed;
    expect(assertAllowed).toHaveBeenCalledWith(
      token,
      `/posiciones-espaciales/partido/${partidoId}`,
      'GET',
    );
    const findByPartido = posicionesService.findByPartido;
    expect(findByPartido).toHaveBeenCalledWith(partidoId);
    expect(join).toHaveBeenCalledWith(`partido:${partidoId}`);
  });

  it('persists and broadcasts a position received over Socket.IO', async () => {
    const { cliente, to, emit } = socket(`partido:${partidoId}`);
    const dto: CreatePosicionEspacialDto = {
      partido_id: partidoId,
      jugador_id: jugadorId,
      x: 45,
      y: 22,
      tiempo_segundos: 30,
    };

    await expect(gateway.publicar(cliente, dto)).resolves.toEqual({
      ok: true,
      data: posicion,
    });

    const assertAllowed = permissions.assertAllowed;
    expect(assertAllowed).toHaveBeenCalledWith(
      token,
      '/posiciones-espaciales',
      'POST',
    );
    const create = posicionesService.create;
    expect(create).toHaveBeenCalledWith(dto);
    expect(to).toHaveBeenCalledWith(`partido:${partidoId}`);
    expect(emit).toHaveBeenCalledWith(POSICION_ACTUALIZADA_EVENT, posicion);
  });

  it('does not publish a position before the socket joins its match room', async () => {
    const { cliente } = socket();
    const result = await gateway.publicar(cliente, {
      partido_id: partidoId,
      jugador_id: jugadorId,
      x: 45,
      y: 22,
      tiempo_segundos: 30,
    });

    expect(result).toEqual({
      ok: false,
      status: 403,
      message: 'Debe unirse al partido antes de publicar',
    });
    const create = posicionesService.create;
    expect(create).not.toHaveBeenCalled();
  });

  function socket(room?: string): {
    cliente: Socket;
    join: jest.Mock;
    to: jest.Mock;
    emit: jest.Mock;
  } {
    const emit = jest.fn();
    const to = jest.fn(() => ({ emit }));
    const join = jest.fn<Socket['join']>();
    const cliente = {
      handshake: { auth: { token } },
      data: { token },
      rooms: new Set(room ? [room] : []),
      join,
      leave: jest.fn<Socket['leave']>(),
      disconnect: jest.fn(),
      nsp: { to },
    } as unknown as Socket;
    return { cliente, join, to, emit };
  }
});
