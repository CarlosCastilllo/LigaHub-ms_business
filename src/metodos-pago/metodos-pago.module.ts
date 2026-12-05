import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MetodoPago } from './entities/metodo-pago.entity';
import { MetodosPagoController } from './metodos-pago.controller';
import { MetodosPagoSeeder } from './metodos-pago.seeder';
import { MetodosPagoService } from './metodos-pago.service';

@Module({
  imports: [TypeOrmModule.forFeature([MetodoPago])],
  controllers: [MetodosPagoController],
  // HU-GC-10: MetodosPagoSeeder crea el catálogo inicial si está vacío.
  providers: [MetodosPagoService, MetodosPagoSeeder],
  exports: [MetodosPagoService],
})
export class MetodosPagoModule {}
