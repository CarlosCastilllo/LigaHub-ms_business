import {
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

interface PermissionValidationResponse {
  allowed: boolean;
}

/**
 * Pregunta a ms-security si el dueño del token puede ejecutar `method url`.
 * ms-security valida firma, sesión activa, usuario activo y permiso. Lo usan
 * el SecurityGuard (HTTP) y el gateway del chat (WebSocket, HU-GH-01).
 */
@Injectable()
export class SecurityPermissionsClient {
  private readonly logger = new Logger(SecurityPermissionsClient.name);

  constructor(private readonly configService: ConfigService) {}

  async assertAllowed(
    token: string,
    url: string,
    method: string,
  ): Promise<void> {
    const securityBaseUrl = this.configService.get<string>('MS_SECURITY');
    if (!securityBaseUrl) {
      this.logger.error('MS_SECURITY no esta configurada');
      throw new ServiceUnavailableException(
        'Servicio de seguridad no configurado',
      );
    }

    try {
      const response = await axios.post<PermissionValidationResponse>(
        `${securityBaseUrl}/api/internal/security/permissions-validation`,
        { url, method },
        {
          headers: { Authorization: `Bearer ${token}` },
          timeout: 5000,
        },
      );

      if (response.data.allowed === true) return;

      throw new ForbiddenException(
        'No tiene permiso para acceder a este recurso',
      );
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;

      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        this.logger.warn(
          `Validacion de permisos rechazada: ${status ?? error.code ?? 'sin respuesta'}`,
        );

        if (status === 401) {
          throw new UnauthorizedException('Token inválido o expirado');
        }
        if (status === 403) {
          throw new ForbiddenException(
            'No tiene permiso para acceder a este recurso',
          );
        }
      }

      this.logger.error('No fue posible consultar el servicio de seguridad');
      throw new ServiceUnavailableException(
        'Servicio de seguridad no disponible',
      );
    }
  }
}
