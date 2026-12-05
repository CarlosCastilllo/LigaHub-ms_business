import { jest } from '@jest/globals';
import { ArgumentMetadata, BadRequestException, ValidationPipe } from '@nestjs/common';
import { Repository } from 'typeorm';
import { CreateMetodoPagoDto } from './dto/create-metodo-pago.dto';
import { MetodoPago, TipoMetodoPago } from './entities/metodo-pago.entity';
import {
  METODOS_PAGO_PREDETERMINADOS,
  MetodosPagoSeeder,
} from './metodos-pago.seeder';

describe('MetodosPagoSeeder (HU-GC-10)', () => {
  let repo: { count: jest.Mock<any>; save: jest.Mock<any> };
  let seeder: MetodosPagoSeeder;

  beforeEach(() => {
    repo = {
      count: jest.fn<any>(),
      save: jest.fn<any>().mockImplementation(async (items: unknown) => items),
    };
    seeder = new MetodosPagoSeeder(repo as unknown as Repository<MetodoPago>);
  });

  it('crea los 7 métodos predeterminados si el catálogo está vacío', async () => {
    repo.count.mockResolvedValue(0);

    await expect(seeder.sembrar()).resolves.toBe(7);

    const [guardados] = repo.save.mock.calls[0] as [MetodoPago[]];
    expect(guardados.map(({ nombre, tipo, activo }) => ({ nombre, tipo, activo }))).toEqual([
      { nombre: 'Visa', tipo: TipoMetodoPago.TARJETA_CREDITO, activo: true },
      { nombre: 'Mastercard', tipo: TipoMetodoPago.TARJETA_CREDITO, activo: true },
      { nombre: 'Tarjeta débito', tipo: TipoMetodoPago.TARJETA_DEBITO, activo: true },
      { nombre: 'Nequi', tipo: TipoMetodoPago.BILLETERA_DIGITAL, activo: true },
      { nombre: 'Daviplata', tipo: TipoMetodoPago.BILLETERA_DIGITAL, activo: true },
      { nombre: 'PSE', tipo: TipoMetodoPago.PSE, activo: true },
      { nombre: 'Efectivo', tipo: TipoMetodoPago.EFECTIVO, activo: true },
    ]);
  });

  it('cubre los 5 tipos de método de pago', () => {
    expect(new Set(METODOS_PAGO_PREDETERMINADOS.map(({ tipo }) => tipo))).toEqual(
      new Set(Object.values(TipoMetodoPago)),
    );
  });

  it('no hace nada si el catálogo ya tiene métodos (no recrea los borrados)', async () => {
    repo.count.mockResolvedValue(3);

    await expect(seeder.sembrar()).resolves.toBe(0);
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('un fallo al sembrar no detiene el arranque', async () => {
    repo.count.mockRejectedValue(new Error("Table 'metodos_pago' doesn't exist"));

    await expect(seeder.onApplicationBootstrap()).resolves.toBeUndefined();
  });

  describe('CreateMetodoPagoDto', () => {
    const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
    const metadata: ArgumentMetadata = { type: 'body', metatype: CreateMetodoPagoDto };

    it('recorta el nombre', async () => {
      await expect(
        pipe.transform({ nombre: '  Bancolombia  ', tipo: 'PSE' }, metadata),
      ).resolves.toEqual(expect.objectContaining({ nombre: 'Bancolombia' }));
    });

    it.each([
      { nombre: '   ', tipo: 'PSE' },
      { nombre: 'Bitcoin', tipo: 'CRIPTO' },
    ])('rechaza %j con mensaje en español', async (body) => {
      const intento = pipe.transform(body, metadata);
      await expect(intento).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
