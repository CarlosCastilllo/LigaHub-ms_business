export class MensajeResponseDto {
  id!: string;
  conversacion_id!: string;
  remitente_user_id!: number;
  remitente_nombre!: string;
  contenido!: string;
  enviado_en!: Date;
}
