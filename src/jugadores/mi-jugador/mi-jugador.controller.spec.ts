import { jest } from '@jest/globals';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { CreateMiJugadorDto } from '../dto/create-mi-jugador.dto';
import type { JugadoresService } from '../jugadores.service';
import { MiJugadorController } from './mi-jugador.controller';

describe('MiJugadorController (HU-GH-01, CA-16)', () => {
  const service = {
    findMine: jest.fn<JugadoresService['findMine']>(),
    createPropio: jest.fn<JugadoresService['createPropio']>(),
  };
  const controller = new MiJugadorController(service as unknown as JugadoresService);
  const dto = { fecha_nacimiento: '1986-10-08', nacionalidad: 'Colombiana' };
  const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true });

  beforeEach(() => jest.resetAllMocks());

  it('uses the session user to read and create the profile', async () => {
    await controller.findMine(42);
    await controller.create(42, dto);

    expect(service.findMine).toHaveBeenCalledWith(42);
    expect(service.createPropio).toHaveBeenCalledWith(42, dto);
  });

  it('accepts the birth date and nationality', async () => {
    await expect(
      pipe.transform(dto, { type: 'body', metatype: CreateMiJugadorDto }),
    ).resolves.toEqual(dto);
  });

  it.each([{ user_id: 7 }, { activo: false }])(
    'rejects fields fixed by the server (%o)',
    async (extra) => {
      await expect(
        pipe.transform({ ...dto, ...extra }, { type: 'body', metatype: CreateMiJugadorDto }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );

  it('rejects an invalid date or an empty nationality', async () => {
    for (const body of [
      { ...dto, fecha_nacimiento: '08/10/1986' },
      { ...dto, nacionalidad: '' },
    ]) {
      await expect(
        pipe.transform(body, { type: 'body', metatype: CreateMiJugadorDto }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });
});
