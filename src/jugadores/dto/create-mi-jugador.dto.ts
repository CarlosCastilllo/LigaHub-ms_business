import { OmitType } from '@nestjs/mapped-types';
import { CreateJugadorDto } from './create-jugador.dto';

// HU-GH-01 (CA-16): el usuario no elige su user_id ni su estado; los fija el
// servidor. Con forbidNonWhitelisted, enviarlos responde 400.
export class CreateMiJugadorDto extends OmitType(CreateJugadorDto, [
  'user_id',
  'activo',
] as const) {}
