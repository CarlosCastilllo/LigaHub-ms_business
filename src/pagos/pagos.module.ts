import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Boleta } from '../boletas/entities/boleta.entity';
import { NotificationsClient } from '../common/notifications/notifications.client';
import { Pago } from './entities/pago.entity';
import { EpaycoWebhookController } from './epayco-webhook.controller';
import { EpaycoClient } from './epayco/epayco.client';
import { PagosService } from './pagos.service';

/** HU-GE-04: pago de boletas con ePayco. */
@Module({
  imports: [TypeOrmModule.forFeature([Pago, Boleta])],
  controllers: [EpaycoWebhookController],
  providers: [PagosService, EpaycoClient, NotificationsClient],
  exports: [PagosService],
})
export class PagosModule {}
