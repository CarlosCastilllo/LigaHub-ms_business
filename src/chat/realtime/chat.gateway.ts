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
import type { Namespace, Socket } from 'socket.io';
import { SecurityPermissionsClient } from '../../common/security/security-permissions.client';
import { spanishValidationException } from '../../common/validation/spanish-validation-exception';
import { userIdFromAuthorization } from '../../common/security/current-user-id';
import { PerfilesService } from '../../perfiles/perfiles.service';
import { ChatService } from '../chat.service';
import { EnviarMensajeWsDto } from '../dto/enviar-mensaje.dto';
import { MensajeResponseDto } from '../dto/mensaje-response.dto';
import { ChatEventsPublisher, salaDeUsuario } from './chat-events.publisher';

export const EVENTO_ERROR = 'chat:error';

export type AckEnvio =
  | { ok: true; mensaje: MensajeResponseDto }
  | { ok: false; status: number; message: string };

interface DatosSocket {
  userId?: number;
  token?: string;
  expiracion?: ReturnType<typeof setTimeout>;
}

const pipe = new ValidationPipe({
  whitelist: true,
  forbidNonWhitelisted: true,
  exceptionFactory: spanishValidationException,
});

/**
 * HU-GH-01 (CA-08). Namespace /chat de Socket.IO. La conexión (en un
 * middleware) y cada envío se validan contra ms-security (firma, sesión activa
 * y permiso), porque el SecurityGuard solo cubre HTTP. Cada usuario entra a su sala para recibir los
 * mensajes en todas sus pestañas.
 */
@WebSocketGateway({ namespace: '/chat' })
export class ChatGateway
  implements
    OnGatewayInit<Namespace>,
    OnGatewayConnection<Socket>,
    OnGatewayDisconnect<Socket>
{
  private readonly logger = new Logger(ChatGateway.name);

  constructor(
    private readonly permissions: SecurityPermissionsClient,
    private readonly perfilesService: PerfilesService,
    private readonly chatService: ChatService,
    private readonly publisher: ChatEventsPublisher,
  ) {}

  afterInit(namespace: Namespace): void {
    this.publisher.attach(namespace);
    // La autenticación va en un middleware: la conexión no se establece (y el
    // cliente no recibe `connect`) hasta validar token, sesión y perfil. Un
    // rechazo llega al cliente como `connect_error` con `data: {status, message}`.
    namespace.use((client, next) => {
      this.autenticar(client).then(
        () => next(),
        (error: unknown) => next(this.errorDeConexion(error)),
      );
    });
  }

  async handleConnection(client: Socket): Promise<void> {
    const datos = client.data as DatosSocket;
    if (!datos.userId || !datos.token) {
      this.rechazar(
        client,
        new UnauthorizedException('Falta el token de autorización'),
      );
      return;
    }
    datos.expiracion = this.programarExpiracion(client, datos.token);
    await client.join(salaDeUsuario(datos.userId));
  }

  /** Valida el token contra ms-security y exige perfil de hincha o jugador. */
  async autenticar(client: Socket): Promise<void> {
    const token = this.tokenDe(client);
    await this.permissions.assertAllowed(token, '/chat/conversaciones', 'GET');
    const userId = userIdFromAuthorization(`Bearer ${token}`);
    await this.perfilesService.assertElegible(userId);
    const datos = client.data as DatosSocket;
    datos.userId = userId;
    datos.token = token;
  }

  handleDisconnect(client: Socket): void {
    const { expiracion } = client.data as DatosSocket;
    if (expiracion) clearTimeout(expiracion);
  }

  @SubscribeMessage('mensaje:enviar')
  async enviar(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: unknown,
  ): Promise<AckEnvio> {
    const { userId, token } = client.data as DatosSocket;
    try {
      if (!userId || !token) {
        throw new UnauthorizedException('Falta el token de autorización');
      }
      const dto = (await pipe.transform(payload ?? {}, {
        type: 'body',
        metatype: EnviarMensajeWsDto,
      })) as EnviarMensajeWsDto;
      // Revalidar en cada envío detecta un logout o una revocación (FR-016).
      await this.permissions.assertAllowed(
        token,
        `/chat/conversaciones/${dto.conversacion_id}/mensajes`,
        'POST',
      );
      // Un 409 (destinatario no disponible, CA-18) vuelve en el ack sin
      // desconectar: la conversación se conserva en solo lectura.
      const mensaje = await this.chatService.enviarMensaje(
        userId,
        dto.conversacion_id,
        dto.contenido,
        `Bearer ${token}`,
      );
      return { ok: true, mensaje };
    } catch (error) {
      const { status, message } = this.describir(error);
      if (status === 401) this.rechazar(client, error);
      return { ok: false, status, message };
    }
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

  /** El JWT no se renueva: al expirar, la conexión se cierra. */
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
      const timer = setTimeout(
        () =>
          this.rechazar(
            client,
            new UnauthorizedException('Token inválido o expirado'),
          ),
        restante,
      );
      // No retiene el proceso (apagado del servidor y pruebas).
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
    if (detalle.status >= 500)
      this.logger.warn(`Conexión de chat rechazada: ${detalle.message}`);
    return Object.assign(new Error(detalle.message), { data: detalle });
  }

  private rechazar(client: Socket, error: unknown): void {
    const { status, message } = this.describir(error);
    if (status >= 500)
      this.logger.warn(`Conexión de chat rechazada: ${message}`);
    client.emit(EVENTO_ERROR, { status, message });
    client.disconnect(true);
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
    this.logger.error(`Error inesperado en el chat: ${String(error)}`);
    return { status: 500, message: 'No fue posible procesar el mensaje' };
  }
}
