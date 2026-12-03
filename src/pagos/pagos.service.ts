import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { isUUID } from 'class-validator';
import { EntityManager, In, LessThan, Repository } from 'typeorm';
import type { ReservaPago } from '../boletas/boletas.service';
import { assertCupoDisponible } from '../boletas/cupo';
import { Boleta, EstadoBoleta } from '../boletas/entities/boleta.entity';
import { NotificationsClient } from '../common/notifications/notifications.client';
import { CheckoutEpaycoDto, MiPagoResponseDto, toMiPagoResponse } from './dto/pago-response.dto';
import { EstadoPago, Pago } from './entities/pago.entity';
import {
  codigoRespuestaEpayco,
  firmaEpaycoValida,
  ResultadoEpayco,
  resultadoEpayco,
} from './epayco/epayco-firma';
import { EpaycoClient } from './epayco/epayco.client';

/** Un pago pendiente en ePayco (p. ej. PSE) conserva el cupo un día más. */
const HORAS_RESERVA_PENDIENTE = 24;

const CAMPOS_REQUERIDOS = [
  'x_ref_payco',
  'x_transaction_id',
  'x_amount',
  'x_currency_code',
  'x_signature',
  'x_id_invoice',
] as const;

const BOLETA_CORREO_RELATIONS = {
  aficionado: true,
  partido: { equipo_local: true, equipo_visitante: true, escenario: true },
  localidad: true,
} as const;

const MI_BOLETA_RELATIONS = {
  partido: { equipo_local: true, equipo_visitante: true, escenario: true },
  localidad: true,
} as const;

/**
 * HU-GE-04: pago de boletas con ePayco. ePayco avisa el resultado a la URL
 * de confirmación (webhook); este servicio verifica la firma, registra lo
 * confirmado en `pagos` y activa o anula la boleta.
 */
@Injectable()
export class PagosService {
  private readonly logger = new Logger(PagosService.name);

  constructor(
    @InjectRepository(Pago)
    private readonly pagosRepository: Repository<Pago>,
    @InjectRepository(Boleta)
    private readonly boletasRepository: Repository<Boleta>,
    private readonly epayco: EpaycoClient,
    private readonly notifications: NotificationsClient,
  ) {}

  /** 503 antes de reservar si faltan las llaves de ePayco. */
  assertConfigurado(): void {
    this.epayco.configuracion();
  }

  /**
   * Crea la sesión de pago en ePayco para la boleta reservada. Si ePayco no
   * responde, la reserva se anula para no dejar el cupo bloqueado.
   */
  async iniciarCheckout(reserva: ReservaPago): Promise<CheckoutEpaycoDto> {
    const { boleta, pago, aficionado } = reserva;
    const partido = boleta.partido;
    const descripcion =
      `Boleta ${partido.equipo_local?.nombre ?? 'Local'} vs ` +
      `${partido.equipo_visitante?.nombre ?? 'Visitante'} - ${boleta.localidad.nombre}`;
    let sessionId: string;
    try {
      sessionId = await this.epayco.crearSesion({
        invoice: pago.id,
        monto: pago.monto,
        descripcion,
        boletaId: boleta.id,
        comprador: { email: aficionado.email, nombre: aficionado.nombre },
      });
    } catch (error) {
      await this.anularReserva(pago.id, boleta.id, EstadoPago.FALLIDO);
      throw error;
    }
    await this.pagosRepository.update(pago.id, { session_id: sessionId });
    return {
      session_id: sessionId,
      test: this.epayco.configuracion().test,
    };
  }

  /**
   * Las boletas PENDIENTE_PAGO cuyo pago no se confirmó a tiempo liberan el
   * cupo: el pago pasa a EXPIRADO y la boleta a ANULADA.
   */
  async liberarReservasVencidas(): Promise<number> {
    const vencidos = await this.pagosRepository.find({
      where: {
        estado: EstadoPago.PENDIENTE,
        fecha_vencimiento: LessThan(new Date()),
      },
    });
    if (vencidos.length === 0) return 0;
    await this.pagosRepository.manager.transaction(async (manager) => {
      await manager.update(
        Pago,
        { id: In(vencidos.map((pago) => pago.id)), estado: EstadoPago.PENDIENTE },
        { estado: EstadoPago.EXPIRADO },
      );
      await manager.update(
        Boleta,
        {
          id: In(vencidos.map((pago) => pago.boleta_id)),
          estado: EstadoBoleta.PENDIENTE_PAGO,
        },
        { estado: EstadoBoleta.ANULADA },
      );
    });
    this.logger.log(`Reservas de boletas vencidas liberadas: ${vencidos.length}`);
    return vencidos.length;
  }

  /**
   * Webhook de ePayco. Solo se acepta si la firma SHA-256 coincide (la
   * calcula quien conoce la P_KEY) y si el monto y la moneda son los del
   * pago registrado. Es idempotente: ePayco puede repetir la notificación.
   */
  async confirmarEpayco(
    entrada: Record<string, unknown>,
  ): Promise<{ message: string }> {
    const datos = this.normalizar(entrada);
    const faltantes = CAMPOS_REQUERIDOS.filter((campo) => !datos[campo]);
    if (faltantes.length > 0) {
      throw new BadRequestException(
        `La confirmación de ePayco está incompleta: falta ${faltantes.join(', ')}`,
      );
    }

    const config = this.epayco.configuracion();
    const firmaOk = firmaEpaycoValida(
      config.custIdCliente,
      config.pKey,
      {
        x_ref_payco: datos.x_ref_payco,
        x_transaction_id: datos.x_transaction_id,
        x_amount: datos.x_amount,
        x_currency_code: datos.x_currency_code,
      },
      datos.x_signature,
    );
    if (!firmaOk) {
      this.logger.warn(
        `Confirmación rechazada: firma inválida (ref_payco ${datos.x_ref_payco})`,
      );
      throw new BadRequestException(
        'La firma de la confirmación de ePayco no es válida',
      );
    }

    const resultado = resultadoEpayco(datos);
    if (!resultado) {
      throw new BadRequestException(
        'ePayco envió un estado de transacción desconocido',
      );
    }
    if (!isUUID(datos.x_id_invoice)) {
      throw new NotFoundException('El pago no fue encontrado');
    }

    const { pagoId, boletaActivada } =
      await this.pagosRepository.manager.transaction(async (manager) => {
        const pago = await manager.findOne(Pago, {
          where: { id: datos.x_id_invoice },
          lock: { mode: 'pessimistic_write' },
        });
        if (!pago) {
          throw new NotFoundException('El pago no fue encontrado');
        }
        const monto = Number(datos.x_amount);
        if (
          !Number.isFinite(monto) ||
          Math.abs(monto - pago.monto) > 0.009 ||
          datos.x_currency_code.toUpperCase() !== pago.moneda
        ) {
          this.logger.warn(
            `Confirmación rechazada: monto ${datos.x_amount} ${datos.x_currency_code} no coincide con el pago ${pago.id}`,
          );
          throw new BadRequestException(
            'El monto o la moneda no coinciden con el pago registrado',
          );
        }
        // Idempotencia: un pago aprobado ya no cambia.
        if (pago.estado === EstadoPago.APROBADO) {
          return { pagoId: pago.id, boletaActivada: false };
        }

        const boleta = await manager.findOne(Boleta, {
          where: { id: pago.boleta_id },
          relations: { partido: true, localidad: true },
        });
        if (!boleta) {
          throw new NotFoundException('La boleta del pago no fue encontrada');
        }

        pago.ref_payco = datos.x_ref_payco;
        pago.transaction_id = datos.x_transaction_id;
        pago.cod_respuesta = codigoRespuestaEpayco(datos);
        pago.respuesta =
          (datos.x_response_reason_text || datos.x_response || null)?.slice(0, 100) ??
          null;
        pago.franquicia = datos.x_franchise?.slice(0, 50) || null;
        pago.respuesta_raw = datos;

        let boletaActivada = false;
        switch (resultado) {
          case ResultadoEpayco.ACEPTADA:
            pago.estado = EstadoPago.APROBADO;
            pago.fecha_confirmacion = new Date();
            boletaActivada = await this.activarBoleta(manager, boleta);
            break;
          case ResultadoEpayco.PENDIENTE:
            pago.estado = EstadoPago.PENDIENTE;
            pago.fecha_vencimiento = new Date(
              Math.max(
                pago.fecha_vencimiento?.getTime() ?? 0,
                Date.now() + HORAS_RESERVA_PENDIENTE * 60 * 60 * 1000,
              ),
            );
            break;
          default:
            pago.estado =
              resultado === ResultadoEpayco.FALLIDA
                ? EstadoPago.FALLIDO
                : EstadoPago.RECHAZADO;
            pago.fecha_confirmacion = new Date();
            if (boleta.estado === EstadoBoleta.PENDIENTE_PAGO) {
              boleta.estado = EstadoBoleta.ANULADA;
              await manager.save(boleta);
            }
        }
        await manager.save(pago);
        return { pagoId: pago.id, boletaActivada };
      });

    this.logger.log(
      `Confirmación de ePayco ${datos.x_ref_payco}: ${resultado} (pago ${pagoId})`,
    );
    if (boletaActivada) {
      // El correo no bloquea ni hace fallar la confirmación.
      this.enviarCorreoBoletaPagada(pagoId).catch((error: unknown) =>
        this.logger.error(
          `No fue posible enviar el correo del pago ${pagoId}: ${String(error)}`,
        ),
      );
    }
    return { message: 'Confirmación de ePayco registrada' };
  }

  /** Pago del aficionado de la sesión; 404 si no existe o es de otro. */
  async findOwned(id: string, aficionadoId: string): Promise<MiPagoResponseDto> {
    const pago = await this.pagosRepository.findOne({
      where: { id, boleta: { aficionado: { id: aficionadoId } } },
    });
    if (!pago) {
      throw new NotFoundException('El pago no fue encontrado');
    }
    const boleta = await this.boletasRepository.findOne({
      where: { id: pago.boleta_id },
      relations: MI_BOLETA_RELATIONS,
    });
    if (!boleta) {
      throw new NotFoundException('La boleta del pago no fue encontrada');
    }
    return toMiPagoResponse(pago, boleta);
  }

  // PENDIENTE_PAGO pasa a ACTIVA. Si la reserva ya había vencido (ANULADA),
  // se reactiva solo si aún queda cupo; si no, el pago queda aprobado y se
  // registra en el log para gestionar la devolución.
  private async activarBoleta(
    manager: EntityManager,
    boleta: Boleta,
  ): Promise<boolean> {
    if (boleta.estado === EstadoBoleta.ANULADA) {
      try {
        await assertCupoDisponible(
          manager,
          boleta.partido.id,
          boleta.localidad.id,
          boleta.id,
        );
      } catch (error) {
        if (error instanceof ConflictException) {
          this.logger.error(
            `Pago aprobado para la boleta ${boleta.id}, pero su reserva venció y la localidad se agotó: requiere devolución`,
          );
          return false;
        }
        throw error;
      }
    } else if (boleta.estado !== EstadoBoleta.PENDIENTE_PAGO) {
      return false;
    }
    boleta.estado = EstadoBoleta.ACTIVA;
    await manager.save(boleta);
    return true;
  }

  private async anularReserva(
    pagoId: string,
    boletaId: string,
    estado: EstadoPago,
  ): Promise<void> {
    await this.pagosRepository.manager.transaction(async (manager) => {
      await manager.update(Pago, { id: pagoId }, { estado });
      await manager.update(
        Boleta,
        { id: boletaId, estado: EstadoBoleta.PENDIENTE_PAGO },
        { estado: EstadoBoleta.ANULADA },
      );
    });
  }

  private async enviarCorreoBoletaPagada(pagoId: string): Promise<void> {
    const pago = await this.pagosRepository.findOne({ where: { id: pagoId } });
    if (!pago) return;
    const boleta = await this.boletasRepository.findOne({
      where: { id: pago.boleta_id },
      relations: BOLETA_CORREO_RELATIONS,
    });
    if (!boleta) return;
    const { partido } = boleta;
    const enviado = await this.notifications.enviarBoletaPagada(
      { email: boleta.aficionado.email, nombre: boleta.aficionado.nombre },
      {
        codigo: boleta.id,
        equipo_local: partido.equipo_local?.nombre ?? 'Por definir',
        equipo_visitante: partido.equipo_visitante?.nombre ?? 'Por definir',
        fecha_hora: new Date(partido.fecha_hora).toISOString(),
        escenario: partido.escenario?.nombre ?? 'Por definir',
        localidad: boleta.localidad.nombre,
        precio: pago.monto,
        ref_payco: pago.ref_payco ?? '',
      },
    );
    if (!enviado) {
      this.logger.warn(`El correo de la boleta ${boleta.id} no se pudo enviar`);
    }
  }

  // ePayco envía form-urlencoded (o query en GET): se conservan solo textos.
  private normalizar(entrada: Record<string, unknown>): Record<string, string> {
    const datos: Record<string, string> = {};
    for (const [clave, valor] of Object.entries(entrada ?? {})) {
      if (typeof valor === 'string' || typeof valor === 'number') {
        datos[clave] = String(valor).slice(0, 500);
      }
    }
    return datos;
  }
}
