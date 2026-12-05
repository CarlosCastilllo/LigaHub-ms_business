import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

export interface DestinatarioCorreo {
  email: string;
  nombre: string;
}

export interface PartidoCorreo {
  equipo_local: string;
  equipo_visitante: string;
  // ISO 8601; el servicio de correo lo muestra en hora de Colombia.
  fecha_hora: string;
  torneo: string;
  fase: string;
  escenario: string | null;
  direccion: string | null;
}

// HU-GC-07: marcador del partido en los correos de gol y de resumen.
export interface MarcadorCorreo {
  equipo_local: string;
  equipo_visitante: string;
  goles_local: number;
  goles_visitante: number;
  torneo: string;
  fase: string;
}

export interface GolCorreo {
  jugador: string;
  equipo: string;
  minuto: number;
}

export interface ResumenCorreo extends MarcadorCorreo {
  fecha_hora: string;
  escenario: string | null;
}

// HU-GE-04: datos de la boleta pagada para el correo de confirmación.
export interface BoletaPagadaCorreo {
  codigo: string;
  equipo_local: string;
  equipo_visitante: string;
  // ISO 8601; el servicio de correo lo muestra en hora de Colombia.
  fecha_hora: string;
  escenario: string;
  localidad: string;
  precio: number;
  ref_payco: string;
}

// HU-GC-11: datos de la apuesta registrada.
export interface ApuestaRegistradaCorreo {
  codigo: string;
  equipo_local: string;
  equipo_visitante: string;
  // ISO 8601; el servicio de correo lo muestra en hora de Colombia.
  fecha_hora: string;
  seleccion: string;
  monto: number;
  cuota: number;
  ganancia_potencial: number;
  metodo_pago: string;
}

// HU-GC-11: resultado de la liquidación de la apuesta.
export interface ApuestaLiquidadaCorreo {
  codigo: string;
  equipo_local: string;
  equipo_visitante: string;
  seleccion: string;
  monto: number;
  cuota: number;
  estado: 'GANADA' | 'PERDIDA' | 'ANULADA';
  valor_liquidado: number;
  motivo: string | null;
  marcador: string | null;
}

// Cliente de ms-notificaciones (Flask + Gmail). Autentica con X-Service-Key.
// El resultado distingue las entregas confirmadas de los fallos del transporte.
@Injectable()
export class NotificationsClient {
  private readonly logger = new Logger(NotificationsClient.name);

  constructor(private readonly configService: ConfigService) {}

  async enviarVinculacion(email: string, clave: string, minutes: number): Promise<boolean> {
    const enviados = await this.enviar(
      '/api/aficionados/vinculacion/send',
      { email, clave, expires_minutes: minutes },
      'de vinculación de aficionado',
    );
    return enviados === 1;
  }

  // HU-GC-06: aviso de nuevo partido.
  enviarNuevoPartido(
    destinatarios: DestinatarioCorreo[],
    partido: PartidoCorreo,
  ): Promise<number> {
    return this.enviar(
      '/api/partidos/nuevo',
      { destinatarios, partido },
      'del nuevo partido',
    );
  }

  // HU-GC-07: aviso de un gol registrado con el partido en juego.
  enviarGol(
    destinatarios: DestinatarioCorreo[],
    partido: MarcadorCorreo,
    gol: GolCorreo,
  ): Promise<number> {
    return this.enviar(
      '/api/partidos/gol',
      { destinatarios, partido, gol },
      'del gol',
    );
  }

  // HU-GC-07: resumen del partido al finalizarlo.
  enviarResumenPartido(
    destinatarios: DestinatarioCorreo[],
    partido: ResumenCorreo,
    goles: GolCorreo[],
  ): Promise<number> {
    return this.enviar(
      '/api/partidos/resumen',
      { destinatarios, partido, goles },
      'del resumen del partido',
    );
  }

  // HU-GE-04: confirmación de la compra cuando ePayco aprueba el pago.
  async enviarBoletaPagada(
    destinatario: DestinatarioCorreo,
    boleta: BoletaPagadaCorreo,
  ): Promise<boolean> {
    const enviados = await this.enviar(
      '/api/boletas/confirmacion',
      { destinatario, boleta },
      'de la boleta pagada',
    );
    return enviados === 1;
  }

  // HU-GC-11: confirmación de la apuesta registrada.
  async enviarApuestaRegistrada(
    destinatario: DestinatarioCorreo,
    apuesta: ApuestaRegistradaCorreo,
  ): Promise<boolean> {
    const enviados = await this.enviar(
      '/api/apuestas/registrada',
      { destinatario, apuesta },
      'de la apuesta registrada',
    );
    return enviados === 1;
  }

  // HU-GC-11: aviso de la apuesta liquidada (ganada, perdida o anulada).
  async enviarApuestaLiquidada(
    destinatario: DestinatarioCorreo,
    apuesta: ApuestaLiquidadaCorreo,
  ): Promise<boolean> {
    const enviados = await this.enviar(
      '/api/apuestas/liquidada',
      { destinatario, apuesta },
      'de la apuesta liquidada',
    );
    return enviados === 1;
  }

  private async enviar(
    ruta: string,
    body: object,
    descripcion: string,
  ): Promise<number> {
    const baseUrl = this.configService.get<string>('EMAIL_SERVICE_URL');
    const apiKey = this.configService.get<string>('EMAIL_SERVICE_API_KEY');
    if (!baseUrl || !apiKey) {
      this.logger.warn(
        'EMAIL_SERVICE_URL o EMAIL_SERVICE_API_KEY sin configurar: no se envían correos',
      );
      return 0;
    }
    try {
      const { data } = await axios.post<{ enviados?: number }>(
        `${baseUrl}${ruta}`,
        body,
        {
          headers: { 'X-Service-Key': apiKey },
          // Gmail envía un correo por destinatario: puede tardar.
          timeout: 60000,
        },
      );
      return data?.enviados ?? 0;
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      this.logger.error(
        `No fue posible enviar los correos ${descripcion}: ${status ?? 'sin respuesta'}`,
      );
      return 0;
    }
  }
}
