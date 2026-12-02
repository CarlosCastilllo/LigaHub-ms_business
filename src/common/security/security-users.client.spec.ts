import { jest } from '@jest/globals';
import {
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import { SecurityUsersClient } from './security-users.client';

describe('SecurityUsersClient', () => {
  const config = { get: () => 'http://security' } as unknown as ConfigService;
  const client = new SecurityUsersClient(config);
  let getSpy: ReturnType<typeof jest.spyOn>;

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

  beforeEach(() => {
    getSpy = jest.spyOn(axios, 'get');
  });

  afterEach(() => {
    getSpy.mockRestore();
  });

  it('asks ms-security for the user with the caller token', async () => {
    getSpy.mockResolvedValue({ data: { id: 7 } } as never);

    await expect(client.assertUserExists(7, 'Bearer t')).resolves.toBeUndefined();
    expect(getSpy).toHaveBeenCalledWith('http://security/api/users/7', {
      headers: { Authorization: 'Bearer t' },
      timeout: 5000,
    });
  });

  it.each([
    [404, NotFoundException],
    [401, UnauthorizedException],
    [403, ForbiddenException],
    [500, ServiceUnavailableException],
    [undefined, ServiceUnavailableException],
  ])('maps a %s response to the right exception', async (status, expected) => {
    getSpy.mockRejectedValue(httpError(status) as never);

    await expect(client.assertUserExists(7, 'Bearer t')).rejects.toBeInstanceOf(
      expected,
    );
  });
  describe('lookupByEmail (HU-GH-01)', () => {
    let postSpy: ReturnType<typeof jest.spyOn>;

    beforeEach(() => {
      postSpy = jest.spyOn(axios, 'post');
    });

    afterEach(() => {
      postSpy.mockRestore();
    });

    it('posts the email (never in the URL) with the caller token', async () => {
      postSpy.mockResolvedValue({
        data: { id: '7', name: 'Dairo', email: 'dairo@liga.test' },
      } as never);

      await expect(client.lookupByEmail('dairo@liga.test', 'Bearer t')).resolves.toEqual({
        id: 7,
        name: 'Dairo',
        email: 'dairo@liga.test',
      });
      expect(postSpy).toHaveBeenCalledWith(
        'http://security/api/internal/users/lookup',
        { email: 'dairo@liga.test' },
        { headers: { Authorization: 'Bearer t' }, timeout: 5000 },
      );
    });

    it('returns null when the account does not exist or is inactive', async () => {
      postSpy.mockRejectedValue(httpError(404) as never);

      await expect(client.lookupByEmail('x@liga.test', 'Bearer t')).resolves.toBeNull();
    });

    it.each([
      [401, UnauthorizedException],
      [403, ForbiddenException],
      [500, ServiceUnavailableException],
      [undefined, ServiceUnavailableException],
    ])('maps a %s response', async (status, expected) => {
      postSpy.mockRejectedValue(httpError(status) as never);

      await expect(client.lookupByEmail('x@liga.test', 'Bearer t')).rejects.toBeInstanceOf(
        expected,
      );
    });
  });

  describe('findCurrentUser (HU-GH-01)', () => {
    it('reads the session owner from /api/auth/me', async () => {
      getSpy.mockResolvedValue({
        data: { id: 42, name: 'Ana', email: 'ana@liga.test', roles: [] },
      } as never);

      await expect(client.findCurrentUser('Bearer t')).resolves.toEqual({
        id: 42,
        name: 'Ana',
        email: 'ana@liga.test',
      });
      expect(getSpy).toHaveBeenCalledWith('http://security/api/auth/me', {
        headers: { Authorization: 'Bearer t' },
        timeout: 5000,
      });
    });

    it('maps a 401 response', async () => {
      getSpy.mockRejectedValue(httpError(401) as never);

      await expect(client.findCurrentUser('Bearer t')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });
  describe('estadoDeCuentas (HU-GH-01, CA-18)', () => {
    let postSpy: ReturnType<typeof jest.spyOn>;

    beforeEach(() => {
      postSpy = jest.spyOn(axios, 'post');
    });

    afterEach(() => {
      postSpy.mockRestore();
    });

    it('asks for the ids once and treats unreported accounts as inactive', async () => {
      postSpy.mockResolvedValue({ data: [{ id: 7, active: true }, { id: 9, active: false }] } as never);

      const estados = await client.estadoDeCuentas([7, 9, 11, 7], 'Bearer t');

      expect(postSpy).toHaveBeenCalledWith(
        'http://security/api/internal/users/status',
        { ids: [7, 9, 11] },
        { headers: { Authorization: 'Bearer t' }, timeout: 5000 },
      );
      expect([...estados.entries()]).toEqual([
        [7, true],
        [9, false],
        [11, false],
      ]);
    });

    it('does not call ms-security without ids', async () => {
      await expect(client.estadoDeCuentas([], 'Bearer t')).resolves.toEqual(new Map());
      expect(postSpy).not.toHaveBeenCalled();
    });

    it.each([
      [401, UnauthorizedException],
      [403, ForbiddenException],
      [500, ServiceUnavailableException],
      [undefined, ServiceUnavailableException],
    ])('maps a %s response', async (status, expected) => {
      postSpy.mockRejectedValue(httpError(status) as never);

      await expect(client.estadoDeCuentas([7], 'Bearer t')).rejects.toBeInstanceOf(expected);
    });
  });
});
