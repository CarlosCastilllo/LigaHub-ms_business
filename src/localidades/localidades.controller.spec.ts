import { jest } from '@jest/globals';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { LocalidadesController } from './localidades.controller';
import { LocalidadesService } from './localidades.service';

describe('LocalidadesController', () => {
  let app: INestApplication<App>;
  const id = '550e8400-e29b-41d4-a716-446655440010';
  const alta = {
    nombre: '\t Nórte \u00a0',
    capacidad: 10,
    precio: 0,
    escenario_id: id,
  };
  const service = { create: jest.fn(), update: jest.fn() };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [LocalidadesController],
      providers: [{ provide: LocalidadesService, useValue: service }],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  afterAll(() => app.close());

  it('recorta los espacios y conserva la grafía en POST y PATCH', async () => {
    await request(app.getHttpServer())
      .post('/localidades')
      .send(alta)
      .expect(201);
    expect(service.create).toHaveBeenCalledWith({ ...alta, nombre: 'Nórte' });
    await request(app.getHttpServer())
      .patch(`/localidades/${id}`)
      .send({ nombre: alta.nombre })
      .expect(200);
    expect(service.update).toHaveBeenCalledWith(
      id,
      expect.objectContaining({ nombre: 'Nórte' }),
    );
  });

  it('rechaza nombres vacíos, importes inválidos e identificadores incorrectos', async () => {
    const api = request(app.getHttpServer());
    await api
      .post('/localidades')
      .send({ ...alta, nombre: '\t \u00a0' })
      .expect(400);
    await api
      .post('/localidades')
      .send({ ...alta, precio: 0.001 })
      .expect(400);
    await api
      .post('/localidades')
      .send({ ...alta, escenario_id: 'invalido' })
      .expect(400);
    await api
      .patch('/localidades/invalido')
      .send({ nombre: 'Sur' })
      .expect(400);
    await api.patch(`/localidades/${id}`).send({ nombre: null }).expect(400);
    await api.patch(`/localidades/${id}`).send({ nombre: '   ' }).expect(400);
  });
});
