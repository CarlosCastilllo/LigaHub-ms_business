import { Injectable } from '@nestjs/common';
import type { Namespace } from 'socket.io';
import { MensajeResponseDto } from '../dto/mensaje-response.dto';

export const EVENTO_MENSAJE_NUEVO = 'mensaje:nuevo';

export const salaDeUsuario = (userId: number) => `usuario:${userId}`;

/**
 * HU-GH-01: emite los eventos del chat a las salas de los usuarios. El gateway
 * le entrega el namespace al iniciarse; así ChatService emite sin depender del
 * gateway (que a su vez depende de ChatService).
 */
@Injectable()
export class ChatEventsPublisher {
  private namespace: Namespace | null = null;

  attach(namespace: Namespace): void {
    this.namespace = namespace;
  }

  /** Envía el mensaje a todas las pestañas de ambos participantes (CA-08). */
  mensajeNuevo(userIds: number[], mensaje: MensajeResponseDto): void {
    if (!this.namespace) return;
    this.namespace.to(userIds.map(salaDeUsuario)).emit(EVENTO_MENSAJE_NUEVO, mensaje);
  }
}
