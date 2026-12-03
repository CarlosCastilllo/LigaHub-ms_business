import { jest } from '@jest/globals';
import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { conEsquema, EpaycoClient, esUrlPublica } from './epayco.client';

describe('EpaycoClient (HU-GE-04)', () => {
  let env: Record<string, string | undefined>;
  const client = new EpaycoClient({
    get: (clave: string) => env[clave],
  } as unknown as ConfigService);
  let postSpy: ReturnType<typeof jest.spyOn>;

  beforeEach(() => {
    env = {
      EPAYCO_P_CUST_ID_CLIENTE: '9999',
      EPAYCO_P_KEY: 'llave',
      EPAYCO_PUBLIC_KEY: 'pub',
      EPAYCO_PRIVATE_KEY: 'priv',
      EPAYCO_TEST: 'true',
      PUBLIC_BASE_URL: 'liga.ngrok-free.dev/',
      FRONTEND_ORIGIN: undefined,
    };
    postSpy = jest.spyOn(axios, 'post');
  });

  afterEach(() => postSpy.mockRestore());

  it.each([
    ['liga.ngrok-free.dev', 'https://liga.ngrok-free.dev'],
    ['https://liga.ngrok-free.dev/', 'https://liga.ngrok-free.dev'],
    ['http://localhost:3030', 'http://localhost:3030'],
    ['', ''],
  ])('normalizes the public URL %s', (entrada, esperada) => {
    expect(conEsquema(entrada)).toBe(esperada);
  });

  it('answers 503 when a key is missing', () => {
    env.EPAYCO_P_KEY = ' ';

    expect(() => client.configuracion()).toThrow(ServiceUnavailableException);
  });

  it('uses test mode unless EPAYCO_TEST is "false"', () => {
    expect(client.configuracion().test).toBe(true);
    env.EPAYCO_TEST = 'false';
    expect(client.configuracion().test).toBe(false);
  });

  it('logs in with public:private and creates the session with the confirmation URL', async () => {
    postSpy
      .mockResolvedValueOnce({ data: { token: 'jwt' } } as never)
      .mockResolvedValueOnce({
        data: { success: true, data: { sessionId: 'sesion-1' } },
      } as never);

    await expect(
      client.crearSesion({
        invoice: 'pago-1',
        monto: 45000,
        descripcion: 'Boleta',
        boletaId: 'boleta-1',
        comprador: { email: 'ana@example.com', nombre: 'Ana' },
      }),
    ).resolves.toBe('sesion-1');

    expect(postSpy).toHaveBeenNthCalledWith(
      1,
      'https://apify.epayco.co/login',
      {},
      expect.objectContaining({
        headers: {
          Authorization: `Basic ${Buffer.from('pub:priv').toString('base64')}`,
        },
      }),
    );
    expect(postSpy).toHaveBeenNthCalledWith(
      2,
      'https://apify.epayco.co/payment/session/create',
      expect.objectContaining({
        checkout_version: '2',
        currency: 'COP',
        amount: 45000,
        invoice: 'pago-1',
        confirmation: 'https://liga.ngrok-free.dev/pagos/epayco/confirmacion',
        extras: { extra1: 'boleta-1' },
        billing: { email: 'ana@example.com', name: 'Ana' },
      }),
      expect.objectContaining({ headers: { Authorization: 'Bearer jwt' } }),
    );
    // ePayco rechaza http://localhost como URL de respuesta.
    expect(postSpy.mock.calls[1][1]).not.toHaveProperty('response');
  });

  it('sends the response URL when the frontend has a public https origin', async () => {
    env.FRONTEND_ORIGIN = 'https://ligahub.example.com/';
    postSpy
      .mockResolvedValueOnce({ data: { token: 'jwt' } } as never)
      .mockResolvedValueOnce({
        data: { success: true, data: { sessionId: 'sesion-1' } },
      } as never);

    await client.crearSesion({
      invoice: 'pago-1',
      monto: 45000,
      descripcion: 'Boleta',
      boletaId: 'boleta-1',
      comprador: { email: 'ana@example.com', nombre: 'Ana' },
    });

    expect(postSpy.mock.calls[1][1]).toMatchObject({
      response: 'https://ligahub.example.com/mis-boletos/pago/pago-1',
    });
  });

  it.each([
    ['http://localhost:3000', false],
    ['https://localhost:3000', false],
    ['https://127.0.0.1', false],
    ['http://ligahub.example.com', false],
    ['https://ligahub.example.com', true],
    ['no es url', false],
  ])('esUrlPublica(%s) = %s', (url, esperado) => {
    expect(esUrlPublica(url)).toBe(esperado);
  });

  it('answers 503 when ePayco does not create the session', async () => {
    postSpy
      .mockResolvedValueOnce({ data: { token: 'jwt' } } as never)
      .mockResolvedValueOnce({ data: { success: false } } as never);

    await expect(
      client.crearSesion({
        invoice: 'pago-1',
        monto: 45000,
        descripcion: 'Boleta',
        boletaId: 'boleta-1',
        comprador: { email: 'ana@example.com', nombre: 'Ana' },
      }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
