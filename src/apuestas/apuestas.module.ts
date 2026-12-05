import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AficionadosModule } from '../aficionados/aficionados.module';
import { NotificationsClient } from '../common/notifications/notifications.client';
import { MetodoPagoAficionado } from '../metodos-pago-aficionado/entities/metodo-pago-aficionado.entity';
import { Partido } from '../partidos/entities/partido.entity';
import { ApuestaNotificacionesService } from './apuesta-notificaciones.service';
import { ApuestasLiquidacionService } from './apuestas-liquidacion.service';
import { ApuestasPartidoController } from './apuestas-partido.controller';
import { ApuestasController } from './apuestas.controller';
import { ApuestasService } from './apuestas.service';
import { Apuesta } from './entities/apuesta.entity';
import { MisApuestasController } from './mis-apuestas.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([Apuesta, Partido, MetodoPagoAficionado]),
    AficionadosModule,
  ],
  controllers: [
    ApuestasController,
    MisApuestasController,
    ApuestasPartidoController,
  ],
  providers: [
    ApuestasService,
    ApuestasLiquidacionService,
    ApuestaNotificacionesService,
    NotificationsClient,
  ],
  // PartidosModule liquida las apuestas al finalizar o cancelar un partido.
  exports: [ApuestasService, ApuestasLiquidacionService],
})
export class ApuestasModule {}
