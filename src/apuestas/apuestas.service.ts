import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import {
  EstadoMetodoPagoAficionado,
  MetodoPagoAficionado,
} from '../metodos-pago-aficionado/entities/metodo-pago-aficionado.entity';
import { EstadoPartido, Partido } from '../partidos/entities/partido.entity';
import {
  CUOTAS_POR_PRONOSTICO,
  Cuotas,
  cuotasDelPartido,
  partidoSinIniciar,
  redondear,
} from './cuotas';
import { ApuestaResponseDto } from './dto/apuesta-response.dto';
import {
  ApuestasPartidoResponseDto,
  toApuestasPartido,
} from './dto/apuestas-partido-response.dto';
import { CreateMiApuestaDto } from './dto/create-mi-apuesta.dto';
import { FindApuestasQueryDto } from './dto/find-apuestas-query.dto';
import { HabilitarApuestasDto } from './dto/habilitar-apuestas.dto';
import {
  PartidoApostableDto,
  toPartidoApostable,
} from './dto/partido-apostable.dto';
import { ResumenApuestasDto } from './dto/resumen-apuestas.dto';
import {
  Apuesta,
  EstadoApuesta,
  MotivoAnulacionApuesta,
  PronosticoApuesta,
} from './entities/apuesta.entity';
import { ApuestaMapper } from './mappers/apuesta.mapper';

/** Relaciones para mostrar al aficionado sus apuestas. */
const MI_APUESTA_RELATIONS = {
  partido: { equipo_local: true, equipo_visitante: true },
  metodo_pago_aficionado: { metodo_pago: true },
} as const;

/**
 * HU-GC-11: apuestas sobre partidos. El aficionado apuesta y cancela a su
 * nombre; el administrador habilita las apuestas de cada partido, fija sus
 * cuotas y consulta las apuestas. Una apuesta no se edita: la liquidación la
 * hace ApuestasLiquidacionService al finalizar o cancelarse el partido.
 */
@Injectable()
export class ApuestasService {
  constructor(
    @InjectRepository(Apuesta)
    private readonly apuestasRepository: Repository<Apuesta>,
    @InjectRepository(Partido)
    private readonly partidosRepository: Repository<Partido>,
    @InjectRepository(MetodoPagoAficionado)
    private readonly mpaRepository: Repository<MetodoPagoAficionado>,
  ) {}

  /* ---------- Aficionado ---------- */

  /** Partidos abiertos a apuestas: habilitados, con cuotas y sin iniciar. */
  async partidosApostables(
    ahora: Date = new Date(),
  ): Promise<PartidoApostableDto[]> {
    const partidos = await this.partidosRepository.find({
      where: {
        apuestas_habilitadas: true,
        estado: EstadoPartido.PROGRAMADO,
        fecha_hora: MoreThan(ahora),
      },
      relations: { equipo_local: true, equipo_visitante: true },
      order: { fecha_hora: 'ASC' },
    });
    return partidos.flatMap((partido) => {
      const cuotas = cuotasDelPartido(partido);
      return cuotas ? [toPartidoApostable(partido, cuotas)] : [];
    });
  }

  /**
   * Registra la apuesta con la cuota vigente del partido. La cuota queda
   * guardada en la apuesta y es la que se usa al liquidarla.
   */
  async apostar(
    aficionadoId: string,
    dto: CreateMiApuestaDto,
    ahora: Date = new Date(),
  ): Promise<Apuesta> {
    const partido = await this.findPartido(dto.partido_id);
    const cuotas = this.assertPartidoAdmiteApuestas(partido, ahora);
    const cuota = cuotas[dto.pronostico];
    if (dto.cuota_vista !== undefined && dto.cuota_vista !== cuota) {
      throw new ConflictException(
        `La cuota cambió a ${cuota.toFixed(2)}. Revísala antes de apostar`,
      );
    }
    const metodo = await this.findMetodoActivo(dto.metodo_pago_aficionado_id);
    this.assertMetodoDelAficionado(metodo, aficionadoId);

    const saved = await this.apuestasRepository.save(
      Object.assign(new Apuesta(), {
        monto: dto.monto,
        pronostico: dto.pronostico,
        cuota,
        estado: EstadoApuesta.PENDIENTE,
        aficionado: { id: aficionadoId },
        partido,
        metodo_pago_aficionado: metodo,
      }),
    );
    return this.findOwned(saved.id, aficionadoId);
  }

  /** Apuestas del aficionado con partido y método de pago. */
  findByAficionado(aficionadoId: string): Promise<Apuesta[]> {
    return this.apuestasRepository.find({
      where: { aficionado: { id: aficionadoId } },
      relations: MI_APUESTA_RELATIONS,
      order: { fecha_apuesta: 'DESC' },
    });
  }

  /** Apuesta del aficionado indicado; 404 si no existe o es de otro. */
  async findOwned(id: string, aficionadoId: string): Promise<Apuesta> {
    const apuesta = await this.apuestasRepository.findOne({
      where: { id, aficionado: { id: aficionadoId } },
      relations: MI_APUESTA_RELATIONS,
    });
    if (!apuesta) {
      throw new NotFoundException('La apuesta no fue encontrada');
    }
    return apuesta;
  }

  /**
   * El aficionado cancela su apuesta mientras siga pendiente y el partido no
   * haya iniciado. Queda ANULADA y se le devuelve el monto.
   */
  async cancelar(
    id: string,
    aficionadoId: string,
    ahora: Date = new Date(),
  ): Promise<Apuesta> {
    const apuesta = await this.findOwned(id, aficionadoId);
    if (apuesta.estado !== EstadoApuesta.PENDIENTE) {
      throw new ConflictException(
        'Solo se pueden cancelar apuestas pendientes',
      );
    }
    if (!partidoSinIniciar(apuesta.partido, ahora)) {
      throw new ConflictException(
        'La apuesta ya no se puede cancelar: el partido inició',
      );
    }
    // La condición sobre el estado evita anular dos veces la misma apuesta.
    const { affected } = await this.apuestasRepository.update(
      { id: apuesta.id, estado: EstadoApuesta.PENDIENTE },
      {
        estado: EstadoApuesta.ANULADA,
        motivo_anulacion: MotivoAnulacionApuesta.CANCELADA_POR_AFICIONADO,
        valor_liquidado: redondear(apuesta.monto),
        fecha_liquidacion: ahora,
      },
    );
    if (!affected) {
      throw new ConflictException(
        'Solo se pueden cancelar apuestas pendientes',
      );
    }
    return this.findOwned(id, aficionadoId);
  }

  /** Totales del aficionado; la ganancia neta solo cuenta las ganadas. */
  async resumen(aficionadoId: string): Promise<ResumenApuestasDto> {
    const apuestas = await this.apuestasRepository.find({
      where: { aficionado: { id: aficionadoId } },
    });
    const resumen: ResumenApuestasDto = {
      total_apuestas: apuestas.length,
      pendientes: 0,
      ganadas: 0,
      perdidas: 0,
      anuladas: 0,
      total_apostado: 0,
      total_pagado: 0,
      ganancia_neta: 0,
    };
    for (const apuesta of apuestas) {
      switch (apuesta.estado) {
        case EstadoApuesta.PENDIENTE:
          resumen.pendientes += 1;
          break;
        case EstadoApuesta.GANADA:
          resumen.ganadas += 1;
          resumen.total_apostado += apuesta.monto;
          resumen.total_pagado += apuesta.valor_liquidado ?? 0;
          resumen.ganancia_neta +=
            (apuesta.valor_liquidado ?? 0) - apuesta.monto;
          break;
        case EstadoApuesta.PERDIDA:
          resumen.perdidas += 1;
          resumen.total_apostado += apuesta.monto;
          break;
        case EstadoApuesta.ANULADA:
          resumen.anuladas += 1;
          break;
      }
    }
    resumen.total_apostado = redondear(resumen.total_apostado);
    resumen.total_pagado = redondear(resumen.total_pagado);
    resumen.ganancia_neta = redondear(resumen.ganancia_neta);
    return resumen;
  }

  /* ---------- Administrador ---------- */

  async findAll(
    filtros: FindApuestasQueryDto = {},
  ): Promise<ApuestaResponseDto[]> {
    if (filtros.partido_id) await this.findPartido(filtros.partido_id);
    const apuestas = await this.apuestasRepository.find({
      where: filtros.partido_id
        ? { partido: { id: filtros.partido_id } }
        : undefined,
      relations: { aficionado: true, partido: true, metodo_pago_aficionado: true },
      order: { fecha_apuesta: 'DESC' },
    });
    return ApuestaMapper.toResponseDtoList(apuestas);
  }

  async findOne(id: string): Promise<ApuestaResponseDto> {
    const apuesta = await this.apuestasRepository.findOne({
      where: { id },
      relations: { aficionado: true, partido: true, metodo_pago_aficionado: true },
    });
    if (!apuesta) {
      throw new NotFoundException('La apuesta no fue encontrada');
    }
    return ApuestaMapper.toResponseDto(apuesta);
  }

  async estadoApuestasPartido(
    partidoId: string,
  ): Promise<ApuestasPartidoResponseDto> {
    const partido = await this.findPartido(partidoId);
    return toApuestasPartido(partido, await this.contarApuestas(partido.id));
  }

  /**
   * Abre o cierra las apuestas del partido. Las cuotas solo se pueden fijar
   * o cambiar mientras el partido no tenga apuestas: así todas las apuestas
   * a un mismo resultado tienen la misma cuota.
   */
  async configurarApuestasPartido(
    partidoId: string,
    dto: HabilitarApuestasDto,
    ahora: Date = new Date(),
  ): Promise<ApuestasPartidoResponseDto> {
    const partido = await this.findPartido(partidoId);
    const totalApuestas = await this.contarApuestas(partido.id);

    if (dto.habilitadas && !partidoSinIniciar(partido, ahora)) {
      throw new ConflictException(
        'Solo se pueden habilitar apuestas en partidos programados que aún no inician',
      );
    }

    const actuales = cuotasDelPartido(partido);
    const nuevas: Cuotas | null = dto.cuotas
      ? {
          [PronosticoApuesta.LOCAL]: dto.cuotas.local,
          [PronosticoApuesta.EMPATE]: dto.cuotas.empate,
          [PronosticoApuesta.VISITANTE]: dto.cuotas.visitante,
        }
      : null;
    if (nuevas && !ApuestasService.mismasCuotas(actuales, nuevas)) {
      if (totalApuestas > 0) {
        throw new ConflictException(
          'Las cuotas no se pueden cambiar: el partido ya tiene apuestas registradas',
        );
      }
      this.asignarCuotas(partido, nuevas);
    } else if (dto.habilitadas && !actuales) {
      this.asignarCuotas(partido, CUOTAS_POR_PRONOSTICO);
    }

    partido.apuestas_habilitadas = dto.habilitadas;
    const saved = await this.partidosRepository.save(partido);
    return toApuestasPartido(saved, totalApuestas);
  }

  /* ---------- Validaciones ---------- */

  private assertPartidoAdmiteApuestas(partido: Partido, ahora: Date): Cuotas {
    if (!partido.apuestas_habilitadas) {
      throw new ConflictException(
        'Las apuestas no están habilitadas para este partido',
      );
    }
    if (!partidoSinIniciar(partido, ahora)) {
      throw new ConflictException(
        'Las apuestas de este partido están cerradas: el partido ya inició',
      );
    }
    const cuotas = cuotasDelPartido(partido);
    if (!cuotas) {
      throw new ConflictException(
        'El partido aún no tiene cuotas definidas',
      );
    }
    return cuotas;
  }

  // El metodo de pago debe estar registrado por el mismo aficionado que apuesta.
  private assertMetodoDelAficionado(
    metodo: MetodoPagoAficionado,
    aficionadoId: string,
  ): void {
    const duenoId = metodo.aficionado?.id ?? metodo.aficionado_id;
    if (duenoId !== aficionadoId) {
      throw new BadRequestException(
        'El método de pago seleccionado no pertenece al aficionado',
      );
    }
  }

  private asignarCuotas(partido: Partido, cuotas: Cuotas): void {
    partido.cuota_local = cuotas[PronosticoApuesta.LOCAL];
    partido.cuota_empate = cuotas[PronosticoApuesta.EMPATE];
    partido.cuota_visitante = cuotas[PronosticoApuesta.VISITANTE];
  }

  private static mismasCuotas(a: Cuotas | null, b: Cuotas): boolean {
    return (
      a !== null &&
      Object.values(PronosticoApuesta).every(
        (pronostico) => a[pronostico] === b[pronostico],
      )
    );
  }

  private contarApuestas(partidoId: string): Promise<number> {
    return this.apuestasRepository.count({
      where: { partido: { id: partidoId } },
    });
  }

  private async findPartido(id: string): Promise<Partido> {
    const partido = await this.partidosRepository.findOne({
      where: { id },
      relations: { equipo_local: true, equipo_visitante: true },
    });
    if (!partido) {
      throw new NotFoundException('El partido no fue encontrado');
    }
    return partido;
  }

  private async findMetodoActivo(id: string): Promise<MetodoPagoAficionado> {
    const metodo = await this.mpaRepository.findOne({
      where: { id },
      relations: { aficionado: true, metodo_pago: true },
    });
    if (!metodo) {
      throw new NotFoundException('El método de pago no fue encontrado');
    }
    if (metodo.estado !== EstadoMetodoPagoAficionado.ACTIVO) {
      throw new BadRequestException(
        'El método de pago seleccionado no está activo',
      );
    }
    // HU-GC-10: el administrador desactivó el método en el catálogo.
    if (metodo.metodo_pago?.activo === false) {
      throw new BadRequestException(
        `El método de pago "${metodo.metodo_pago.nombre}" ya no está disponible`,
      );
    }
    return metodo;
  }
}
