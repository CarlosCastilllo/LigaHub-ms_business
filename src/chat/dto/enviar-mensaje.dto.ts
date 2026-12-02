import { IsString, IsUUID, MaxLength } from 'class-validator';
import { LONGITUD_MAXIMA_MENSAJE } from '../entities/mensaje.entity';

// El vacío tras trim() lo rechaza ChatService (CA-13), también para el WebSocket.
export class EnviarMensajeDto {
  @IsString({ message: 'El mensaje debe ser texto' })
  @MaxLength(LONGITUD_MAXIMA_MENSAJE, {
    message: `El mensaje no puede superar ${LONGITUD_MAXIMA_MENSAJE} caracteres`,
  })
  contenido!: string;
}

/** Payload del evento WebSocket `mensaje:enviar`. */
export class EnviarMensajeWsDto extends EnviarMensajeDto {
  @IsUUID('all', { message: 'La conversación no es válida' })
  conversacion_id!: string;
}
