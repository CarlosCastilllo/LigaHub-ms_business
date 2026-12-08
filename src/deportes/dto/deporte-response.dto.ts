import { PlantillaCancha } from '../plantilla-cancha';

export class DeporteResponseDto {
  id!: string;
  nombre!: string;
  descripcion!: string;
  plantilla_cancha!: PlantillaCancha;
  deporte_padre_id!: string | null;
}
