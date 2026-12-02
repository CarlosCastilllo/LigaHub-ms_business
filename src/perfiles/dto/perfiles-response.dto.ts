export class PerfilAficionadoDto {
  id!: string;
  nombre!: string;
}

export class PerfilJugadorResumenDto {
  id!: string;
  activo!: boolean;
}

/** HU-GH-01: perfiles de una cuenta. Una cuenta puede tener ambos (CA-17). */
export class PerfilesResponseDto {
  user_id!: number;
  aficionado!: PerfilAficionadoDto | null;
  jugador!: PerfilJugadorResumenDto | null;
}

export type TipoPerfil = 'HINCHA' | 'JUGADOR';
