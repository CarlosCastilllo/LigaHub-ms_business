import type { TipoPerfil } from '../../perfiles/dto/perfiles-response.dto';

export class ParticipanteDto {
  user_id!: number;
  nombre!: string;
  email!: string;
  perfiles!: TipoPerfil[];
}

export class UltimoMensajeDto {
  contenido!: string;
  enviado_en!: Date;
  remitente_user_id!: number;
}

export class ConversacionResponseDto {
  id!: string;
  /** Siempre el otro participante, nunca el usuario de la sesión. */
  participante!: ParticipanteDto;
  ultimo_mensaje!: UltimoMensajeDto | null;
  creada_en!: Date;
  ultimo_mensaje_en!: Date | null;
}

export class IniciarConversacionResponseDto extends ConversacionResponseDto {
  nueva!: boolean;
}
