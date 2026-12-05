import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import {
  ApuestaLiquidadaCorreo,
  NotificationsClient,
} from '../common/notifications/notifications.client';
import { EstadoPartido } from '../partidos/entities/partido.entity';
import { calcularMarcador } from '../partidos/marcador';
import { gananciaPotencial } from './cuotas';
import {
  Apuesta,
  EstadoApuesta,
  MotivoAnulacionApuesta,
  PronosticoApuesta,
} from './entities/apuesta.entity';

const APUESTA_CORREO_RELATIONS = {
  aficionado: true,
  partido: { equipo_local: true, equipo_visitante: true, anotaciones: true },
  metodo_pago_aficionado: { metodo_pago: true },
} as const;

export const MOTIVO_ANULACION_TEXTO: Readonly<
  Record<MotivoAnulacionApuesta, string>
> = {
  [MotivoAnulacionApuesta.CANCELADA_POR_AFICIONADO]:
    'Cancelaste la apuesta antes de iniciar el partido',
  [MotivoAnulacionApuesta.PARTIDO_CANCELADO]: 'El partido fue cancelado',
};

/**
 * HU-GC-11: avisa al aficionado cuando registra una apuesta y cuando se
 * liquida. El correo es el del registro del aficionado. Un fallo del correo
 * se registra en el log y no deshace la operación.
 */
@Injectable()
export class ApuestaNotificacionesService {
  private readonly logger = new Logger(ApuestaNotificacionesService.name);

  constructor(
    @InjectRepository(Apuesta)
    private readonly apuestasRepository: Repository<Apuesta>,
    private readonly notifications: NotificationsClient,
  ) {}

  async notificarRegistro(apuestaId: string): Promise<void> {
    const apuesta = await this.apuestasRepository.findOne({
      where: { id: apuestaId },
      relations: APUESTA_CORREO_RELATIONS,
    });
    if (!apuesta?.aficionado?.email) return;
    const { partido } = apuesta;
    const metodo = apuesta.metodo_pago_aficionado;
    const enviado = await this.notifications.enviarApuestaRegistrada(
      this.destinatario(apuesta),
      {
        codigo: apuesta.id,
        equipo_local: partido.equipo_local?.nombre ?? 'Local',
        equipo_visitante: partido.equipo_visitante?.nombre ?? 'Visitante',
        fecha_hora: new Date(partido.fecha_hora).toISOString(),
        seleccion: ApuestaNotificacionesService.seleccion(apuesta),
        monto: apuesta.monto,
        cuota: apuesta.cuota,
        ganancia_potencial: gananciaPotencial(apuesta.monto, apuesta.cuota),
        metodo_pago: [metodo?.metodo_pago?.nombre, metodo?.referencia]
          .filter((parte) => parte && parte.trim())
          .join(' · ') || 'Método de pago registrado',
      },
    );
    if (!enviado) {
      this.logger.warn(`El correo de la apuesta ${apuesta.id} no se pudo enviar`);
    }
  }

  /** Un correo por apuesta liquidada, uno tras otro (cuota de Gmail). */
  async notificarLiquidacion(apuestaIds: string[]): Promise<number> {
    if (apuestaIds.length === 0) return 0;
    const apuestas = await this.apuestasRepository.find({
      where: { id: In(apuestaIds) },
      relations: APUESTA_CORREO_RELATIONS,
    });
    let enviados = 0;
    for (const apuesta of apuestas) {
      if (!apuesta.aficionado?.email) continue;
      const correo = this.liquidacionCorreo(apuesta);
      if (!correo) continue;
      const enviado = await this.notifications.enviarApuestaLiquidada(
        this.destinatario(apuesta),
        correo,
      );
      if (enviado) enviados += 1;
      else {
        this.logger.warn(
          `El correo de liquidación de la apuesta ${apuesta.id} no se pudo enviar`,
        );
      }
    }
    this.logger.log(
      `Liquidación: ${enviados} de ${apuestas.length} correos de apuestas enviados`,
    );
    return enviados;
  }

  private liquidacionCorreo(apuesta: Apuesta): ApuestaLiquidadaCorreo | null {
    if (
      apuesta.estado === EstadoApuesta.PENDIENTE ||
      apuesta.valor_liquidado == null
    ) {
      return null;
    }
    const { partido } = apuesta;
    const local = partido.equipo_local?.nombre ?? 'Local';
    const visitante = partido.equipo_visitante?.nombre ?? 'Visitante';
    let marcador: string | null = null;
    if (partido.estado === EstadoPartido.FINALIZADO) {
      const { goles_local, goles_visitante } = calcularMarcador(partido);
      marcador = `${local} ${goles_local} - ${goles_visitante} ${visitante}`;
    }
    return {
      codigo: apuesta.id,
      equipo_local: local,
      equipo_visitante: visitante,
      seleccion: ApuestaNotificacionesService.seleccion(apuesta),
      monto: apuesta.monto,
      cuota: apuesta.cuota,
      estado: apuesta.estado as ApuestaLiquidadaCorreo['estado'],
      valor_liquidado: apuesta.valor_liquidado,
      motivo: apuesta.motivo_anulacion
        ? MOTIVO_ANULACION_TEXTO[apuesta.motivo_anulacion]
        : null,
      marcador,
    };
  }

  private destinatario(apuesta: Apuesta) {
    return {
      email: apuesta.aficionado.email,
      nombre: apuesta.aficionado.nombre ?? '',
    };
  }

  /** "Gana Once Caldas", "Empate" o "Gana Manizales FC". */
  static seleccion(apuesta: Apuesta): string {
    const { partido } = apuesta;
    switch (apuesta.pronostico) {
      case PronosticoApuesta.LOCAL:
        return `Gana ${partido.equipo_local?.nombre ?? 'el local'}`;
      case PronosticoApuesta.VISITANTE:
        return `Gana ${partido.equipo_visitante?.nombre ?? 'el visitante'}`;
      default:
        return 'Empate';
    }
  }
}
