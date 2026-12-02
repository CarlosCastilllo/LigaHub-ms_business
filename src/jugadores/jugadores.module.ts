import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SecurityUsersClient } from '../common/security/security-users.client';
import { Jugador } from './entities/jugador.entity';
import { JugadoresController } from './jugadores.controller';
import { JugadoresService } from './jugadores.service';
import { MiJugadorController } from './mi-jugador/mi-jugador.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Jugador])],
  // MiJugadorController va primero: /jugadores/me antes que /jugadores/:id.
  controllers: [MiJugadorController, JugadoresController],
  providers: [JugadoresService, SecurityUsersClient],
  exports: [JugadoresService],
})
export class JugadoresModule {}
