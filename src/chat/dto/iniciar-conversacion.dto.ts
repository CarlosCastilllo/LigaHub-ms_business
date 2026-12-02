import { Transform } from 'class-transformer';
import { IsEmail, MaxLength } from 'class-validator';

// HU-GH-01 (CA-03): correo de la cuenta del destinatario. Se compara sin
// espacios alrededor y sin distinguir mayúsculas.
export class IniciarConversacionDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Ingresa un correo electrónico válido' })
  @MaxLength(150, { message: 'El correo no puede superar 150 caracteres' })
  email!: string;
}
