import { IsString, Matches, MaxLength } from 'class-validator';

export class SolicitarVinculacionDto {
  @IsString()
  @MaxLength(20)
  @Matches(/\S/, { message: 'Ingresa tu documento.' })
  documento!: string;
}

export class ConfirmarVinculacionDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/, { message: 'La clave no es válida.' })
  clave!: string;
}
