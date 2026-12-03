import { jest } from '@jest/globals';
import {
  ExecutionContext,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import { Public } from '../security/public.decorator';
import { SecurityPermissionsClient } from '../security/security-permissions.client';
import { SecurityGuard } from './security.guard';

const httpError = (status?: number) =>
  new AxiosError(
    'request failed',
    status ? String(status) : 'ECONNREFUSED',
    undefined,
    undefined,
    status
      ? {
          status,
          statusText: '',
          data: {},
          headers: {},
          config: { headers: new AxiosHeaders() },
        }
      : undefined,
  );

class RutaProtegida {
  handler() {}
}

@Public()
class RutaPublica {
  handler() {}
}

const httpContext = (
  authorization?: string,
  controller: new () => { handler: () => void } = RutaProtegida,
): ExecutionContext =>
  ({
    getType: () => 'http',
    getHandler: () => controller.prototype.handler,
    getClass: () => controller,
    switchToHttp: () => ({
      getRequest: () => ({
        headers: authorization ? { authorization } : {},
        path: '/chat/conversaciones',
        method: 'GET',
      }),
    }),
  }) as unknown as ExecutionContext;

describe('SecurityGuard', () => {
  let msSecurity: string | undefined;
  const config = { get: () => msSecurity } as unknown as ConfigService;
  const guard = new SecurityGuard(
    new SecurityPermissionsClient(config),
    new Reflector(),
  );
  let postSpy: ReturnType<typeof jest.spyOn>;

  beforeEach(() => {
    msSecurity = 'http://security';
    postSpy = jest.spyOn(axios, 'post');
  });

  afterEach(() => {
    postSpy.mockRestore();
  });

  it('allows the request when ms-security grants the permission', async () => {
    postSpy.mockResolvedValue({ data: { allowed: true } } as never);

    await expect(guard.canActivate(httpContext('Bearer t'))).resolves.toBe(true);
    expect(postSpy).toHaveBeenCalledWith(
      'http://security/api/internal/security/permissions-validation',
      { url: '/chat/conversaciones', method: 'GET' },
      { headers: { Authorization: 'Bearer t' }, timeout: 5000 },
    );
  });

  it.each([undefined, 'Basic t', 'Bearer', 'Bearer a b'])(
    'rejects a missing or malformed Authorization header (%s)',
    async (authorization) => {
      await expect(guard.canActivate(httpContext(authorization))).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(postSpy).not.toHaveBeenCalled();
    },
  );

  it('returns 403 when the permission is denied', async () => {
    postSpy.mockResolvedValue({ data: { allowed: false } } as never);

    await expect(guard.canActivate(httpContext('Bearer t'))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it.each([
    [401, UnauthorizedException],
    [403, ForbiddenException],
    [500, ServiceUnavailableException],
    [undefined, ServiceUnavailableException],
  ])('maps a %s answer from ms-security', async (status, expected) => {
    postSpy.mockRejectedValue(httpError(status) as never);

    await expect(guard.canActivate(httpContext('Bearer t'))).rejects.toBeInstanceOf(
      expected,
    );
  });

  it('returns 503 when MS_SECURITY is not configured', async () => {
    msSecurity = undefined;

    await expect(guard.canActivate(httpContext('Bearer t'))).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('lets @Public routes (ePayco webhook) through without a token', async () => {
    await expect(
      guard.canActivate(httpContext(undefined, RutaPublica)),
    ).resolves.toBe(true);
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('leaves WebSocket contexts to the chat gateway', async () => {
    const wsContext = { getType: () => 'ws' } as unknown as ExecutionContext;

    await expect(guard.canActivate(wsContext)).resolves.toBe(true);
    expect(postSpy).not.toHaveBeenCalled();
  });
});
