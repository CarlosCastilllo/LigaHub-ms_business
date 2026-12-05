import { AnotacionResponseDto } from '../../anotaciones/dto/anotacion-response.dto';
import type { Cuotas } from '../../apuestas/cuotas';
import { ApuestaResponseDto } from '../../apuestas/dto/apuesta-response.dto';
import { BoletaResponseDto } from '../../boletas/dto/boleta-response.dto';
import { PelotaResponseDto } from '../../pelotas/dto/pelota-response.dto';
import { EstadoPartido } from '../entities/partido.entity';
import { TipoFase } from '../../fases/entities/fase.entity';

export class PartidoResponseDto {
  id!: string;
  fecha_hora!: Date;
  estado!: EstadoPartido;
  // HU-GE-04: si el aficionado puede comprar boletas para este partido.
  venta_habilitada!: boolean;
  // HU-GC-11: si el partido recibe apuestas y con qué cuotas.
  apuestas_habilitadas!: boolean;
  cuotas!: Cuotas | null;
  equipo_local_id!: string;
  equipo_visitante_id!: string;
  // Nombres para mostrar el detalle sin consultas adicionales.
  equipo_local_nombre!: string | null;
  equipo_visitante_nombre!: string | null;
  goles_local!: number;
  goles_visitante!: number;
  escenario_id!: string | null;
  escenario_nombre!: string | null;
  torneo_id!: string | null;
  fase_id!: string | null;
  // GRUPOS o FINAL; permite identificar los partidos de la fase final.
  fase_tipo!: TipoFase | null;
  boletas?: BoletaResponseDto[];
  apuestas?: ApuestaResponseDto[];
  anotaciones?: AnotacionResponseDto[];
  pelota?: PelotaResponseDto;
}
