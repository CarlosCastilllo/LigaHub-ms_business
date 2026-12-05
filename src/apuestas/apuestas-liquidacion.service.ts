import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EstadoPartido, Partido } from '../partidos/entities/partido.entity';
import { calcularMarcador } from '../partidos/marcador';
import { ApuestaNotificacionesService } from './apuesta-notificaciones.service';
import { resultadoDelMarcador, valorLiquidado } from './cuotas';
import {
  Apuesta,
  EstadoApuesta,
  MotivoAnulacionApuesta,
  PronosticoApuesta,
} from './entities/apuesta.entity';

export interface ResultadoLiquidacion {
  partido_id: string;
  /** Resultado oficial; null si el partido se canceló. */
  resultado: PronosticoApuesta | null;
  liquidadas: number;
  ganadas: number;
  perdidas: number;
  anuladas: number;
}

/**
 * HU-GC-11: liquida las apuestas pendientes de un partido.
 * - Partido FINALIZADO: compara la selección con el resultado oficial (goles
 *   registrados, sin penales; sin goles es empate). Ganada paga
 *   monto x cuota guardada; perdida paga 0.
 * - Partido CANCELADO: las apuestas quedan anuladas y se devuelve el monto.
 * Cada apuesta se actualiza con la condición estado = PENDIENTE, así que una
 * apuesta nunca se liquida dos veces aunque el proceso se repita.
 */
@Injectable()
export class ApuestasLiquidacionService {
  private readonly logger = new Logger(ApuestasLiquidacionService.name);

  constructor(
    @InjectRepository(Apuesta)
    private readonly apuestasRepository: Repository<Apuesta>,
    @InjectRepository(Partido)
    private readonly partidosRepository: Repository<Partido>,
    private readonly notificaciones: ApuestaNotificacionesService,
  ) {}

  /** Liquida según el estado del partido (para reintentos del admin). */
  async liquidar(partidoId: string): Promise<ResultadoLiquidacion> {
    const partido = await this.findPartido(partidoId);
    if (partido.estado === EstadoPartido.FINALIZADO) {
      return this.liquidarFinalizado(partido);
    }
    if (partido.estado === EstadoPartido.CANCELADO) {
      return this.anularCancelado(partido);
    }
    throw new ConflictException(
      'Las apuestas solo se liquidan cuando el partido haya finalizado o se haya cancelado',
    );
  }

  async liquidarPartido(partidoId: string): Promise<ResultadoLiquidacion> {
    const partido = await this.findPartido(partidoId);
    if (partido.estado !== EstadoPartido.FINALIZADO) {
      throw new ConflictException(
        'Las apuestas solo se liquidan cuando el partido haya finalizado',
      );
    }
    return this.liquidarFinalizado(partido);
  }

  async anularPartido(partidoId: string): Promise<ResultadoLiquidacion> {
    const partido = await this.findPartido(partidoId);
    if (partido.estado !== EstadoPartido.CANCELADO) {
      throw new ConflictException(
        'Las apuestas solo se anulan cuando el partido se haya cancelado',
      );
    }
    return this.anularCancelado(partido);
  }

  private async liquidarFinalizado(
    partido: Partido,
  ): Promise<ResultadoLiquidacion> {
    const resultado = resultadoDelMarcador(calcularMarcador(partido));
    const liquidadas = await this.aplicar(partido, (apuesta) =>
      apuesta.pronostico === resultado
        ? EstadoApuesta.GANADA
        : EstadoApuesta.PERDIDA,
    );
    return this.cerrar(partido, resultado, liquidadas);
  }

  private async anularCancelado(
    partido: Partido,
  ): Promise<ResultadoLiquidacion> {
    const anuladas = await this.aplicar(
      partido,
      () => EstadoApuesta.ANULADA,
      MotivoAnulacionApuesta.PARTIDO_CANCELADO,
    );
    return this.cerrar(partido, null, anuladas);
  }

  /** Liquida cada apuesta pendiente; devuelve las que sí cambió. */
  private async aplicar(
    partido: Partido,
    estadoFinal: (apuesta: Apuesta) => EstadoApuesta,
    motivo: MotivoAnulacionApuesta | null = null,
  ): Promise<Apuesta[]> {
    const pendientes = await this.apuestasRepository.find({
      where: {
        partido: { id: partido.id },
        estado: EstadoApuesta.PENDIENTE,
      },
    });
    const fecha = new Date();
    const liquidadas: Apuesta[] = [];
    for (const apuesta of pendientes) {
      const estado = estadoFinal(apuesta);
      const cambios = {
        estado,
        valor_liquidado: valorLiquidado(estado, apuesta.monto, apuesta.cuota),
        fecha_liquidacion: fecha,
        motivo_anulacion: motivo,
      };
      const { affected } = await this.apuestasRepository.update(
        { id: apuesta.id, estado: EstadoApuesta.PENDIENTE },
        cambios,
      );
      if (affected) liquidadas.push(Object.assign(apuesta, cambios));
    }
    return liquidadas;
  }

  private cerrar(
    partido: Partido,
    resultado: PronosticoApuesta | null,
    liquidadas: Apuesta[],
  ): ResultadoLiquidacion {
    const contar = (estado: EstadoApuesta) =>
      liquidadas.filter((apuesta) => apuesta.estado === estado).length;
    const resumen: ResultadoLiquidacion = {
      partido_id: partido.id,
      resultado,
      liquidadas: liquidadas.length,
      ganadas: contar(EstadoApuesta.GANADA),
      perdidas: contar(EstadoApuesta.PERDIDA),
      anuladas: contar(EstadoApuesta.ANULADA),
    };
    this.logger.log(
      `Partido ${partido.id}: ${resumen.liquidadas} apuestas liquidadas ` +
        `(${resumen.ganadas} ganadas, ${resumen.perdidas} perdidas, ${resumen.anuladas} anuladas)`,
    );
    // Los correos no bloquean ni hacen fallar la liquidación.
    this.notificaciones
      .notificarLiquidacion(liquidadas.map(({ id }) => id))
      .catch((error: unknown) =>
        this.logger.error(
          `No fue posible notificar la liquidación del partido ${partido.id}: ${String(error)}`,
        ),
      );
    return resumen;
  }

  private async findPartido(id: string): Promise<Partido> {
    const partido = await this.partidosRepository.findOne({
      where: { id },
      relations: {
        equipo_local: true,
        equipo_visitante: true,
        anotaciones: { equipo: true },
      },
    });
    if (!partido) {
      throw new NotFoundException('El partido no fue encontrado');
    }
    return partido;
  }
}
