import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { CreateDeporteDto } from './create-deporte.dto';
import { UpdateDeporteDto } from './update-deporte.dto';
import { PlantillaCancha } from '../plantilla-cancha';
import { spanishValidationException } from '../../common/validation/spanish-validation-exception';

async function erroresDe<T extends object>(
  dtoClass: new () => T,
  payload: object,
): Promise<string[]> {
  const errores = await validate(plainToInstance(dtoClass, payload));
  return errores.map(({ property }) => property);
}

describe('Deporte DTOs', () => {
  const validationPipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: spanishValidationException,
  });

  it('normalizes the spaces of nombre and descripcion', () => {
    const dto = plainToInstance(CreateDeporteDto, {
      nombre: '  Fútbol   sala ',
      descripcion: '  Deporte  de equipo ',
      plantilla_cancha: PlantillaCancha.FUTBOL,
    });

    expect(dto.nombre).toBe('Fútbol sala');
    expect(dto.descripcion).toBe('Deporte  de equipo');
  });

  it('rejects values made only of spaces', async () => {
    await expect(
      erroresDe(CreateDeporteDto, {
        nombre: '   ',
        descripcion: '   ',
        plantilla_cancha: PlantillaCancha.FUTBOL,
      }),
    ).resolves.toEqual(['nombre', 'descripcion']);
  });

  it('requires one of the supported explicit court templates on creation', async () => {
    await expect(
      erroresDe(CreateDeporteDto, {
        nombre: 'Tenis',
        descripcion: 'Deporte con raqueta',
      }),
    ).resolves.toContain('plantilla_cancha');
    await expect(
      erroresDe(CreateDeporteDto, {
        nombre: 'Tenis',
        descripcion: 'Deporte con raqueta',
        plantilla_cancha: 'OTRA',
      }),
    ).resolves.toContain('plantilla_cancha');
  });

  it('normalizes nombre on update', () => {
    const dto = plainToInstance(UpdateDeporteDto, { nombre: ' Fútbol ' });

    expect(dto.nombre).toBe('Fútbol');
  });

  it('allows only supported non-null templates on update', async () => {
    await expect(
      erroresDe(UpdateDeporteDto, {
        plantilla_cancha: PlantillaCancha.TENIS,
      }),
    ).resolves.toEqual([]);
    await expect(
      erroresDe(UpdateDeporteDto, { plantilla_cancha: null }),
    ).resolves.toContain('plantilla_cancha');
    await expect(
      erroresDe(UpdateDeporteDto, { plantilla_cancha: 'OTRA' }),
    ).resolves.toContain('plantilla_cancha');
  });

  it('accepts plantilla_cancha with the strict API validation pipe', async () => {
    const result = await validationPipe.transform(
      { plantilla_cancha: PlantillaCancha.TENIS },
      { type: 'body', metatype: UpdateDeporteDto },
    );

    expect(result).toBeInstanceOf(UpdateDeporteDto);
    expect(result.plantilla_cancha).toBe(PlantillaCancha.TENIS);
  });

  it('returns Spanish messages for unknown fields and invalid enum values', async () => {
    const errorCampoExtra = await validationPipe
      .transform(
        { plantilla_cancha: PlantillaCancha.TENIS, campo_extra: true },
        { type: 'body', metatype: UpdateDeporteDto },
      )
      .then(
        () => undefined,
        (error: unknown) => error,
      );
    expect(errorCampoExtra).toBeInstanceOf(BadRequestException);
    if (errorCampoExtra instanceof BadRequestException) {
      expect(errorCampoExtra.getResponse()).toMatchObject({
        statusCode: 400,
        message: ['La propiedad "campo_extra" no está permitida.'],
      });
    }

    const errorEnum = await validationPipe
      .transform(
        { plantilla_cancha: 'OTRA' },
        { type: 'body', metatype: UpdateDeporteDto },
      )
      .then(
        () => undefined,
        (error: unknown) => error,
      );
    expect(errorEnum).toBeInstanceOf(BadRequestException);
    if (errorEnum instanceof BadRequestException) {
      expect(errorEnum.getResponse()).toMatchObject({
        statusCode: 400,
        message: [
          'plantilla_cancha debe ser uno de estos valores: FUTBOL, BALONCESTO, TENIS.',
        ],
      });
    }
  });
});
