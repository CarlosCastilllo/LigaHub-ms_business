import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { IS_PUBLIC_KEY } from '../security/public.decorator';
import { SecurityPermissionsClient } from '../security/security-permissions.client';

@Injectable()
export class SecurityGuard implements CanActivate {
  constructor(
    private readonly permissions: SecurityPermissionsClient,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // APP_GUARD también se aplica a los mensajes de los gateways WebSocket.
    // El gateway del chat autentica la conexión y cada envío contra
    // ms-security por su cuenta (HU-GH-01), así que aquí solo se valida HTTP.
    if (context.getType() !== 'http') return true;

    // HU-GE-04: el webhook de ePayco no trae token; valida su propia firma.
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const token = this.extractBearerToken(request.headers.authorization);
    await this.permissions.assertAllowed(token, request.path, request.method);
    return true;
  }

  private extractBearerToken(authorization?: string): string {
    if (!authorization) {
      throw new UnauthorizedException('Falta el token de autorización');
    }

    const [scheme, token] = authorization.split(' ');
    if (
      scheme !== 'Bearer' ||
      !token ||
      authorization.split(' ').length !== 2
    ) {
      throw new UnauthorizedException(
        'El formato del encabezado de autorización no es válido',
      );
    }

    return token;
  }
}
