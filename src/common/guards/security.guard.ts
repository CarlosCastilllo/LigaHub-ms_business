import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { SecurityPermissionsClient } from '../security/security-permissions.client';

@Injectable()
export class SecurityGuard implements CanActivate {
  constructor(private readonly permissions: SecurityPermissionsClient) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // APP_GUARD también se aplica a los mensajes de los gateways WebSocket.
    // El gateway del chat autentica la conexión y cada envío contra
    // ms-security por su cuenta (HU-GH-01), así que aquí solo se valida HTTP.
    if (context.getType() !== 'http') return true;

    const request = context.switchToHttp().getRequest<Request>();
    const token = this.extractBearerToken(request.headers.authorization);
    await this.permissions.assertAllowed(token, request.path, request.method);
    return true;
  }

  private extractBearerToken(authorization?: string): string {
    if (!authorization) {
      throw new UnauthorizedException('Token de autorizacion faltante');
    }

    const [scheme, token] = authorization.split(' ');
    if (scheme !== 'Bearer' || !token || authorization.split(' ').length !== 2) {
      throw new UnauthorizedException('Formato de Authorization invalido');
    }

    return token;
  }
}
