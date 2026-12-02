import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Aficionado } from '../aficionados/entities/aficionado.entity';
import { Jugador } from '../jugadores/entities/jugador.entity';
import { MisPerfilesController } from './mis-perfiles.controller';
import { PerfilesService } from './perfiles.service';

@Module({
  imports: [TypeOrmModule.forFeature([Aficionado, Jugador])],
  controllers: [MisPerfilesController],
  providers: [PerfilesService],
  exports: [PerfilesService],
})
export class PerfilesModule {}
