import {
  HttpException,
  Logger,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
} from '@nestjs/websockets';
import { IsUUID } from 'class-validator';
import type { Namespace, Socket } from 'socket.io';
import { SecurityPermissionsClient } from '../../common/security/security-permissions.client';
import { spanishValidationException } from '../../common/validation/spanish-validation-exception';
import { CreatePosicionEspacialDto } from '../dto/create-posicion-espacial.dto';
import { PosicionEspacialResponseDto } from '../dto/posicion-espacial-response.dto';
import { PosicionesEspacialesService } from '../posiciones-espaciales.service';

export const POSICION_ACTUALIZADA_EVENT = 'posicion:actualizada';

interface DatosSocket {
  token?: string;
  expiracion?: ReturnType<typeof setTimeout>;
}

interface Ack<T> {
  ok: true;
  data: T;
}

interface ErrorAck {
  ok: false;
  status: number;
  message: string;
}

class PartidoRoomDto {
  @IsUUID()
  partido_id!: string;
}

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  exceptionFactory: spanishValidationException,
});

@WebSocketGateway({ namespace: '/posiciones' })
export class PosicionesEspacialesGateway
  implements
    OnGatewayInit<Namespace>,
    OnGatewayConnection<Socket>,
    OnGatewayDisconnect<Socket>
{
  private readonly logger = new Logger(PosicionesEspacialesGateway.name);

  constructor(
    private readonly permissions: SecurityPermissionsClient,
    private readonly posicionesService: PosicionesEspacialesService,
  ) {}

  afterInit(namespace: Namespace): void {
    namespace.use((client, next) => {
      this.autenticar(client).then(
        () => next(),
        (error: unknown) => next(this.errorDeConexion(error)),
      );
    });
  }

  async autenticar(client: Socket): Promise<void> {
    const token = this.tokenDe(client);
    await this.permissions.assertAllowed(
      token,
      '/posiciones-espaciales',
      'GET',
    );
    (client.data as DatosSocket).token = token;
  }

  handleConnection(client: Socket): void {
    const datos = client.data as DatosSocket;
    if (!datos.token) {
      client.disconnect(true);
      return;
    }
    datos.expiracion = this.programarExpiracion(client, datos.token);
  }

  handleDisconnect(client: Socket): void {
    const { expiracion } = client.data as DatosSocket;
    if (expiracion) clearTimeout(expiracion);
  }

  @SubscribeMessage('partido:unirse')
  async unirse(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown,
  ): Promise<Ack<PosicionEspacialResponseDto[]> | ErrorAck> {
    try {
      const { partido_id: partidoId } = (await pipe.transform(payload ?? {}, {
        type: 'body',
        metatype: PartidoRoomDto,
      })) as PartidoRoomDto;
      const token = this.tokenAutenticado(client);
      await this.permissions.assertAllowed(
        token,
        `/posiciones-espaciales/partido/${partidoId}`,
        'GET',
      );
      const posiciones = await this.posicionesService.findByPartido(partidoId);
      await client.join(this.salaDePartido(partidoId));
      return { ok: true, data: posiciones };
    } catch (error) {
      return this.errorDeEvento(client, error);
    }
  }

  @SubscribeMessage('partido:salir')
  async salir(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown,
  ): Promise<Ack<{ partido_id: string }> | ErrorAck> {
    try {
      const { partido_id: partidoId } = (await pipe.transform(payload ?? {}, {
        type: 'body',
        metatype: PartidoRoomDto,
      })) as PartidoRoomDto;
      await client.leave(this.salaDePartido(partidoId));
      return { ok: true, data: { partido_id: partidoId } };
    } catch (error) {
      return this.errorDeEvento(client, error);
    }
  }

  @SubscribeMessage('posicion:publicar')
  async publicar(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown,
  ): Promise<Ack<PosicionEspacialResponseDto> | ErrorAck> {
    try {
      const dto = (await pipe.transform(payload ?? {}, {
        type: 'body',
        metatype: CreatePosicionEspacialDto,
      })) as CreatePosicionEspacialDto;
      const token = this.tokenAutenticado(client);
      await this.permissions.assertAllowed(
        token,
        '/posiciones-espaciales',
        'POST',
      );
      const sala = this.salaDePartido(dto.partido_id);
      if (!client.rooms.has(sala)) {
        throw new HttpException(
          'Debe unirse al partido antes de publicar',
          403,
        );
      }

      const posicion = await this.posicionesService.create(dto);
      client.nsp.to(sala).emit(POSICION_ACTUALIZADA_EVENT, posicion);
      return { ok: true, data: posicion };
    } catch (error) {
      return this.errorDeEvento(client, error);
    }
  }

  private tokenAutenticado(client: Socket): string {
    const token = (client.data as DatosSocket).token;
    if (!token) {
      throw new UnauthorizedException('Falta el token de autorización');
    }
    return token;
  }

  private tokenDe(client: Socket): string {
    const token: unknown = (
      client.handshake?.auth as { token?: unknown } | undefined
    )?.token;
    if (typeof token !== 'string' || !token.trim()) {
      throw new UnauthorizedException('Falta el token de autorización');
    }
    return token.replace(/^Bearer\s+/i, '').trim();
  }

  private salaDePartido(partidoId: string): string {
    return `partido:${partidoId}`;
  }

  private programarExpiracion(
    client: Socket,
    token: string,
  ): ReturnType<typeof setTimeout> | undefined {
    try {
      const { exp } = JSON.parse(
        Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'),
      ) as { exp?: unknown };
      if (typeof exp !== 'number') return undefined;
      const restante = Math.max(exp * 1000 - Date.now(), 0);
      const timer = setTimeout(() => client.disconnect(true), restante);
      timer.unref?.();
      return timer;
    } catch {
      return undefined;
    }
  }

  private errorDeConexion(
    error: unknown,
  ): Error & { data: { status: number; message: string } } {
    const detalle = this.describir(error);
    return Object.assign(new Error(detalle.message), { data: detalle });
  }

  private errorDeEvento(client: Socket, error: unknown): ErrorAck {
    const detalle = this.describir(error);
    if (detalle.status === 401) client.disconnect(true);
    return { ok: false, ...detalle };
  }

  private describir(error: unknown): { status: number; message: string } {
    if (error instanceof HttpException) {
      const respuesta = error.getResponse();
      const message =
        typeof respuesta === 'object' &&
        respuesta !== null &&
        'message' in respuesta
          ? (respuesta as { message: string | string[] }).message
          : error.message;
      return {
        status: error.getStatus(),
        message: Array.isArray(message) ? message.join('. ') : message,
      };
    }
    this.logger.error(
      `Error inesperado en seguimiento espacial: ${String(error)}`,
    );
    return { status: 500, message: 'No fue posible procesar la posición' };
  }
}
