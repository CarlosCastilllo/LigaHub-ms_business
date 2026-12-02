import type { TipoPerfil } from '../../perfiles/dto/perfiles-response.dto';
import { ConversacionResponseDto } from '../dto/conversacion-response.dto';
import { MensajeResponseDto } from '../dto/mensaje-response.dto';
import { Conversacion } from '../entities/conversacion.entity';
import { Mensaje } from '../entities/mensaje.entity';

export class ChatMapper {
  static otroParticipante(
    conversacion: Conversacion,
    userId: number,
  ): { user_id: number; nombre: string; email: string } {
    return conversacion.usuario_menor_id === userId
      ? {
          user_id: conversacion.usuario_mayor_id,
          nombre: conversacion.usuario_mayor_nombre,
          email: conversacion.usuario_mayor_email,
        }
      : {
          user_id: conversacion.usuario_menor_id,
          nombre: conversacion.usuario_menor_nombre,
          email: conversacion.usuario_menor_email,
        };
  }

  static nombreDe(conversacion: Conversacion, userId: number): string {
    return conversacion.usuario_menor_id === userId
      ? conversacion.usuario_menor_nombre
      : conversacion.usuario_mayor_nombre;
  }

  static toConversacionDto(
    conversacion: Conversacion,
    userId: number,
    perfilesDelOtro: TipoPerfil[],
    ultimo: Mensaje | null,
    disponible: boolean,
  ): ConversacionResponseDto {
    return {
      id: conversacion.id,
      participante: {
        ...this.otroParticipante(conversacion, userId),
        perfiles: perfilesDelOtro,
        disponible,
      },
      ultimo_mensaje: ultimo
        ? {
            contenido: ultimo.contenido,
            enviado_en: ultimo.enviado_en,
            remitente_user_id: ultimo.remitente_user_id,
          }
        : null,
      creada_en: conversacion.creada_en,
      ultimo_mensaje_en: conversacion.ultimo_mensaje_en ?? null,
    };
  }

  static toMensajeDto(mensaje: Mensaje, conversacion: Conversacion): MensajeResponseDto {
    return {
      id: mensaje.id,
      conversacion_id: conversacion.id,
      remitente_user_id: mensaje.remitente_user_id,
      remitente_nombre: this.nombreDe(conversacion, mensaje.remitente_user_id),
      contenido: mensaje.contenido,
      enviado_en: mensaje.enviado_en,
    };
  }
}
