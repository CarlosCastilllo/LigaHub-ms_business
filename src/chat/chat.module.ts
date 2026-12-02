import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SecurityPermissionsClient } from '../common/security/security-permissions.client';
import { SecurityUsersClient } from '../common/security/security-users.client';
import { PerfilesModule } from '../perfiles/perfiles.module';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { Conversacion } from './entities/conversacion.entity';
import { Mensaje } from './entities/mensaje.entity';
import { ChatEventsPublisher } from './realtime/chat-events.publisher';
import { ChatGateway } from './realtime/chat.gateway';

@Module({
  imports: [TypeOrmModule.forFeature([Conversacion, Mensaje]), PerfilesModule],
  controllers: [ChatController],
  providers: [
    ChatService,
    ChatGateway,
    ChatEventsPublisher,
    SecurityUsersClient,
    SecurityPermissionsClient,
  ],
})
export class ChatModule {}
