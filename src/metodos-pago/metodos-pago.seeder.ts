import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { MetodoPago, TipoMetodoPago } from './entities/metodo-pago.entity';

/** HU-GC-10: catálogo con el que arranca la plataforma. */
export const METODOS_PAGO_PREDETERMINADOS: ReadonlyArray<
  Pick<MetodoPago, 'nombre' | 'tipo'>
> = [
  { nombre: 'Visa', tipo: TipoMetodoPago.TARJETA_CREDITO },
  { nombre: 'Mastercard', tipo: TipoMetodoPago.TARJETA_CREDITO },
  { nombre: 'Tarjeta débito', tipo: TipoMetodoPago.TARJETA_DEBITO },
  { nombre: 'Nequi', tipo: TipoMetodoPago.BILLETERA_DIGITAL },
  { nombre: 'Daviplata', tipo: TipoMetodoPago.BILLETERA_DIGITAL },
  { nombre: 'PSE', tipo: TipoMetodoPago.PSE },
  { nombre: 'Efectivo', tipo: TipoMetodoPago.EFECTIVO },
];

/**
 * Siembra el catálogo de métodos de pago al arrancar, solo si está vacío.
 * Así un método que el administrador borre o renombre no vuelve a aparecer.
 * Un fallo (p. ej. migraciones sin correr) se registra y no detiene la app.
 */
@Injectable()
export class MetodosPagoSeeder implements OnApplicationBootstrap {
  private readonly logger = new Logger(MetodosPagoSeeder.name);

  constructor(
    @InjectRepository(MetodoPago)
    private readonly metodosPagoRepository: Repository<MetodoPago>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      await this.sembrar();
    } catch (error) {
      this.logger.error(
        `No fue posible sembrar los métodos de pago: ${String(error)}`,
      );
    }
  }

  /** Devuelve cuántos métodos creó (0 si el catálogo ya tenía datos). */
  async sembrar(): Promise<number> {
    if ((await this.metodosPagoRepository.count()) > 0) return 0;
    await this.metodosPagoRepository.save(
      METODOS_PAGO_PREDETERMINADOS.map((metodo) =>
        Object.assign(new MetodoPago(), { ...metodo, activo: true }),
      ),
    );
    this.logger.log(
      `Catálogo de métodos de pago creado con ${METODOS_PAGO_PREDETERMINADOS.length} métodos`,
    );
    return METODOS_PAGO_PREDETERMINADOS.length;
  }
}
