import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { ChildProcess } from 'node:child_process';
import { Repository } from 'typeorm';
import { EquipoJugador } from '../../equipo-jugador/entities/equipo-jugador.entity';
import { EstadoPartido, Partido } from '../../partidos/entities/partido.entity';
import {
  PythonSimulatorProcess,
  PythonSimulatorRunner,
} from './python-simulator.runner';

export interface SeguimientoIniciado {
  partido_id: string;
  estado: 'activo';
  jugadores: number;
  pelota: boolean;
}

export interface EstadoSeguimiento {
  partido_id: string;
  activo: boolean;
}

@Injectable()
export class SeguimientoSimulatorService implements OnModuleDestroy {
  private readonly logger = new Logger(SeguimientoSimulatorService.name);
  private readonly procesos = new Map<string, ChildProcess>();
  private readonly iniciando = new Set<string>();

  constructor(
    @InjectRepository(Partido)
    private readonly partidosRepository: Repository<Partido>,
    @InjectRepository(EquipoJugador)
    private readonly equipoJugadorRepository: Repository<EquipoJugador>,
    private readonly runner: PythonSimulatorRunner,
  ) {}

  async iniciar(
    partidoId: string,
    authorization: string | undefined,
  ): Promise<SeguimientoIniciado> {
    const token = this.extraerToken(authorization);
    if (this.procesos.has(partidoId) || this.iniciando.has(partidoId)) {
      throw new ConflictException(
        'El seguimiento de este partido ya está activo o iniciándose',
      );
    }
    this.iniciando.add(partidoId);

    try {
      const partido = await this.buscarPartido(partidoId);
      if (partido.estado !== EstadoPartido.EN_JUEGO) {
        throw new ConflictException(
          'Solo se puede iniciar el seguimiento de un partido en juego',
        );
      }

      const relaciones = await this.equipoJugadorRepository.find({
        where: [
          {
            equipo: { id: partido.equipo_local.id },
            activo: true,
            jugador: { activo: true },
          },
          {
            equipo: { id: partido.equipo_visitante.id },
            activo: true,
            jugador: { activo: true },
          },
        ],
        relations: { jugador: true },
      });
      const jugadorIds = [
        ...new Set(relaciones.map(({ jugador }) => jugador.id)),
      ];
      const pelotaId = partido.pelota?.id ?? null;
      if (jugadorIds.length === 0 && !pelotaId) {
        throw new ConflictException(
          'El partido no tiene jugadores activos ni una pelota asignada para seguir',
        );
      }

      const simulator: PythonSimulatorProcess = this.runner.launch(
        partidoId,
        jugadorIds,
        pelotaId,
        token,
      );

      this.procesos.set(partidoId, simulator.process);
      simulator.process.once('exit', (code, signal) => {
        if (this.procesos.get(partidoId) === simulator.process) {
          this.procesos.delete(partidoId);
        }
        if (code !== 0 && code !== null) {
          this.logger.warn(
            `El simulador del partido ${partidoId} terminó (${signal ?? code})`,
          );
        }
      });

      try {
        await simulator.ready;
      } catch (error) {
        this.procesos.delete(partidoId);
        simulator.process.kill();
        if (error instanceof ServiceUnavailableException) throw error;
        this.logger.error(
          `No se pudo conectar el simulador del partido ${partidoId}: ${String(error)}`,
        );
        throw new ServiceUnavailableException(
          'No fue posible conectar el simulador con ms_business',
        );
      }

      return {
        partido_id: partidoId,
        estado: 'activo',
        jugadores: jugadorIds.length,
        pelota: Boolean(pelotaId),
      };
    } finally {
      this.iniciando.delete(partidoId);
    }
  }

  detener(partidoId: string): EstadoSeguimiento {
    if (this.iniciando.has(partidoId)) {
      throw new ConflictException(
        'El seguimiento del partido todavía se está iniciando',
      );
    }
    const child = this.procesos.get(partidoId);
    if (!child) return { partido_id: partidoId, activo: false };

    if (!child.kill()) {
      throw new ServiceUnavailableException(
        'No fue posible detener el simulador del partido',
      );
    }
    this.procesos.delete(partidoId);
    return { partido_id: partidoId, activo: false };
  }

  estado(partidoId: string): EstadoSeguimiento {
    return {
      partido_id: partidoId,
      activo: this.procesos.has(partidoId) || this.iniciando.has(partidoId),
    };
  }

  onModuleDestroy(): void {
    for (const child of this.procesos.values()) {
      child.kill();
    }
    this.procesos.clear();
  }

  private async buscarPartido(id: string): Promise<Partido> {
    const partido = await this.partidosRepository.findOne({
      where: { id },
      relations: {
        equipo_local: true,
        equipo_visitante: true,
        pelota: true,
      },
    });
    if (!partido) {
      throw new NotFoundException('El partido no fue encontrado');
    }
    return partido;
  }

  private extraerToken(authorization?: string): string {
    const token = authorization?.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      throw new UnauthorizedException(
        'Se requiere el token de autorización para iniciar el simulador',
      );
    }
    return token;
  }
}
