import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

const APIFY_URL = 'https://apify.epayco.co';
const TIMEOUT_MS = 15000;

/** ePayco solo acepta URLs https públicas (no localhost ni IPs locales). */
export function esUrlPublica(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return (
      protocol === 'https:' &&
      hostname !== 'localhost' &&
      !/^(127\.|10\.|192\.168\.|0\.0\.0\.0$)/.test(hostname) &&
      hostname.includes('.')
    );
  } catch {
    return false;
  }
}

/** "mi-dominio.ngrok-free.dev/" -> "https://mi-dominio.ngrok-free.dev" */
export function conEsquema(url: string): string {
  const limpia = url.trim().replace(/\/+$/, '');
  if (!limpia) return '';
  return /^https?:\/\//i.test(limpia) ? limpia : `https://${limpia}`;
}

export interface ConfiguracionEpayco {
  custIdCliente: string;
  pKey: string;
  publicKey: string;
  privateKey: string;
  test: boolean;
  /** URL pública (ngrok) de business, sin barra final. */
  publicBaseUrl: string;
  /** Origen del frontend, para la página de respuesta. */
  frontendOrigin: string;
}

export interface SesionCheckoutInput {
  /** Id del pago; ePayco lo devuelve como x_id_invoice. */
  invoice: string;
  monto: number;
  descripcion: string;
  boletaId: string;
  comprador: { email: string; nombre: string };
}

/**
 * HU-GE-04: cliente de ePayco (Smart Checkout v2). El backend inicia sesión
 * con PUBLIC_KEY:PRIVATE_KEY, crea la sesión de pago y el front la abre con
 * su sessionId; así el monto lo fija el servidor y no el navegador.
 */
@Injectable()
export class EpaycoClient {
  private readonly logger = new Logger(EpaycoClient.name);

  constructor(private readonly configService: ConfigService) {}

  /** Lanza 503 si falta alguna variable de ePayco en el .env. */
  configuracion(): ConfiguracionEpayco {
    const leer = (clave: string) =>
      (this.configService.get<string>(clave) ?? '').trim();
    const config = {
      custIdCliente: leer('EPAYCO_P_CUST_ID_CLIENTE'),
      pKey: leer('EPAYCO_P_KEY'),
      publicKey: leer('EPAYCO_PUBLIC_KEY'),
      privateKey: leer('EPAYCO_PRIVATE_KEY'),
      publicBaseUrl: conEsquema(leer('PUBLIC_BASE_URL')),
    };
    const faltantes = Object.entries(config)
      .filter(([, valor]) => !valor)
      .map(([clave]) => clave);
    if (faltantes.length > 0) {
      this.logger.error(
        `Configuración de ePayco incompleta: ${faltantes.join(', ')}`,
      );
      throw new ServiceUnavailableException(
        'El pago con ePayco no está configurado en el servidor',
      );
    }
    return {
      ...config,
      test: leer('EPAYCO_TEST').toLowerCase() !== 'false',
      frontendOrigin: (
        leer('FRONTEND_ORIGIN') || 'http://localhost:3000'
      ).replace(/\/+$/, ''),
    };
  }

  /** URL a la que ePayco envía la confirmación (webhook). */
  urlConfirmacion(config: ConfiguracionEpayco): string {
    return `${config.publicBaseUrl}/pagos/epayco/confirmacion`;
  }

  async crearSesion(input: SesionCheckoutInput): Promise<string> {
    const config = this.configuracion();
    try {
      const token = await this.login(config);
      const { data } = await axios.post<{
        success?: boolean;
        data?: {
          sessionId?: string;
          errors?: { errorMessage?: string }[];
        };
        textResponse?: string;
      }>(
        `${APIFY_URL}/payment/session/create`,
        {
          checkout_version: '2',
          name: 'LigaHub',
          description: input.descripcion.slice(0, 250),
          currency: 'COP',
          amount: input.monto,
          lang: 'ES',
          country: 'CO',
          invoice: input.invoice,
          // ePayco rechaza URLs locales ("Response is not a valid URL"). En
          // local se omite: el front abre el resultado al cerrar el checkout.
          ...(esUrlPublica(config.frontendOrigin)
            ? {
                response: `${config.frontendOrigin}/mis-boletos/pago/${input.invoice}`,
              }
            : {}),
          confirmation: this.urlConfirmacion(config),
          method: 'POST',
          extras: { extra1: input.boletaId },
          billing: {
            email: input.comprador.email,
            name: input.comprador.nombre,
          },
        },
        {
          headers: { Authorization: `Bearer ${token}` },
          timeout: TIMEOUT_MS,
        },
      );
      const sessionId = data?.data?.sessionId;
      if (!data?.success || !sessionId) {
        const detalle = (data?.data?.errors ?? [])
          .map((error) => error.errorMessage)
          .filter(Boolean)
          .join(' | ');
        this.logger.error(
          `ePayco no creó la sesión de pago: ${data?.textResponse ?? 'sin detalle'}${detalle ? ` (${detalle})` : ''}`,
        );
        throw new Error('sesión no creada');
      }
      return sessionId;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        this.logger.error(
          `Error al crear la sesión en ePayco: ${error.response?.status ?? 'sin respuesta'} ${JSON.stringify(error.response?.data ?? {})}`,
        );
      }
      throw new ServiceUnavailableException(
        'No fue posible iniciar el pago con ePayco. Intenta de nuevo en unos minutos',
      );
    }
  }

  private async login(config: ConfiguracionEpayco): Promise<string> {
    const basic = Buffer.from(
      `${config.publicKey}:${config.privateKey}`,
    ).toString('base64');
    const { data } = await axios.post<{ token?: string }>(
      `${APIFY_URL}/login`,
      {},
      {
        headers: { Authorization: `Basic ${basic}` },
        timeout: TIMEOUT_MS,
      },
    );
    if (!data?.token) throw new Error('ePayco no devolvió el token');
    return data.token;
  }
}
