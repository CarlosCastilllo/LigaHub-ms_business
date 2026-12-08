import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

export interface SecurityUserContact {
  email: string;
  name: string;
}

/** Cuenta de ms-security con su id (HU-GH-01). */
export interface SecurityAccount {
  id: number;
  name: string;
  email: string;
}

// Consulta usuarios de ms-security; Business no accede a su base de datos.
@Injectable()
export class SecurityUsersClient {
  private readonly logger = new Logger(SecurityUsersClient.name);

  constructor(private readonly configService: ConfigService) {}

  // Datos de contacto del usuario; null si no existe o security no responde.
  // No lanza: se usa en procesos secundarios (p. ej. correos) que no deben
  // hacer fallar la operación principal.
  async findUserContact(
    userId: number,
    authorization?: string,
  ): Promise<SecurityUserContact | null> {
    const securityBaseUrl = this.configService.get<string>('MS_SECURITY');
    if (!securityBaseUrl) return null;
    try {
      const { data } = await axios.get<Partial<SecurityUserContact>>(
        `${securityBaseUrl}/api/users/${userId}`,
        {
          headers: authorization ? { Authorization: authorization } : undefined,
          timeout: 5000,
        },
      );
      if (!data?.email) return null;
      return { email: data.email, name: data.name ?? '' };
    } catch (error) {
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      this.logger.warn(
        `No fue posible obtener el correo del usuario ${userId}: ${status ?? 'sin respuesta'}`,
      );
      return null;
    }
  }

  async assertUserExists(
    userId: number,
    authorization?: string,
  ): Promise<void> {
    const securityBaseUrl = this.configService.get<string>('MS_SECURITY');
    if (!securityBaseUrl) {
      throw new ServiceUnavailableException(
        'Servicio de seguridad no configurado',
      );
    }

    try {
      await axios.get(`${securityBaseUrl}/api/users/${userId}`, {
        headers: authorization ? { Authorization: authorization } : undefined,
        timeout: 5000,
      });
    } catch (error) {
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      if (status === 404) {
        throw new NotFoundException(
          `No se encontró el usuario con id ${userId}`,
        );
      }
      if (status === 401) {
        throw new UnauthorizedException('Token inválido o expirado');
      }
      if (status === 403) {
        throw new ForbiddenException(
          'No tiene permiso para consultar usuarios',
        );
      }
      this.logger.error(
        `No fue posible consultar el usuario ${userId}: ${status ?? 'sin respuesta'}`,
      );
      throw new ServiceUnavailableException(
        'Servicio de seguridad no disponible',
      );
    }
  }
  /**
   * HU-GH-01: cuenta activa con ese correo, o null si no existe o está
   * inactiva (404). Los demás errores se traducen a 401/403/503.
   */
  async lookupByEmail(
    email: string,
    authorization?: string,
  ): Promise<SecurityAccount | null> {
    const securityBaseUrl = this.requireBaseUrl();
    try {
      const { data } = await axios.post<SecurityAccount>(
        `${securityBaseUrl}/api/internal/users/lookup`,
        { email },
        {
          headers: authorization ? { Authorization: authorization } : undefined,
          timeout: 5000,
        },
      );
      return { id: Number(data.id), name: data.name, email: data.email };
    } catch (error) {
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      if (status === 404) return null;
      throw this.translate(status, 'buscar el destinatario');
    }
  }

  /**
   * HU-GH-01 (CA-18): si cada cuenta sigue activa. Una cuenta que ms-security
   * no informa (p. ej. eliminada) se considera inactiva.
   */
  async estadoDeCuentas(
    userIds: number[],
    authorization?: string,
  ): Promise<Map<number, boolean>> {
    const estados = new Map<number, boolean>(userIds.map((id) => [id, false]));
    if (userIds.length === 0) return estados;
    const securityBaseUrl = this.requireBaseUrl();
    try {
      const { data } = await axios.post<{ id: number; active: boolean }[]>(
        `${securityBaseUrl}/api/internal/users/status`,
        { ids: [...new Set(userIds)] },
        {
          headers: authorization ? { Authorization: authorization } : undefined,
          timeout: 5000,
        },
      );
      for (const { id, active } of data ?? []) {
        if (estados.has(Number(id))) estados.set(Number(id), active === true);
      }
      return estados;
    } catch (error) {
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      throw this.translate(status, 'consultar el estado de las cuentas');
    }
  }

  /** HU-GH-01: nombre y correo del dueño del token (GET /api/auth/me). */
  async findCurrentUser(authorization?: string): Promise<SecurityAccount> {
    const securityBaseUrl = this.requireBaseUrl();
    try {
      const { data } = await axios.get<SecurityAccount>(
        `${securityBaseUrl}/api/auth/me`,
        {
          headers: authorization ? { Authorization: authorization } : undefined,
          timeout: 5000,
        },
      );
      return { id: Number(data.id), name: data.name, email: data.email };
    } catch (error) {
      const status = axios.isAxiosError(error)
        ? error.response?.status
        : undefined;
      throw this.translate(status, 'consultar el usuario de la sesión');
    }
  }

  private requireBaseUrl(): string {
    const securityBaseUrl = this.configService.get<string>('MS_SECURITY');
    if (!securityBaseUrl) {
      throw new ServiceUnavailableException(
        'Servicio de seguridad no configurado',
      );
    }
    return securityBaseUrl;
  }

  private translate(status: number | undefined, accion: string): Error {
    if (status === 401) {
      return new UnauthorizedException('Token inválido o expirado');
    }
    if (status === 403) {
      return new ForbiddenException(
        'No tiene permiso para acceder a este recurso',
      );
    }
    this.logger.error(`No fue posible ${accion}: ${status ?? 'sin respuesta'}`);
    return new ServiceUnavailableException(
      'Servicio de seguridad no disponible',
    );
  }
}
