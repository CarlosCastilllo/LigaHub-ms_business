import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { SecurityPermissionsClient } from '../common/security/security-permissions.client';
import { EquipoJugador } from '../equipo-jugador/entities/equipo-jugador.entity';
import { Jugador } from '../jugadores/entities/jugador.entity';
import { Partido } from '../partidos/entities/partido.entity';
import { Pelota } from '../pelotas/entities/pelota.entity';
import { PosicionEspacial } from './entities/posicion-espacial.entity';
import { PosicionesEspacialesController } from './posiciones-espaciales.controller';
import { PosicionesEspacialesService } from './posiciones-espaciales.service';
import { PosicionesEspacialesGateway } from './realtime/posiciones-espaciales.gateway';
import { PythonSimulatorRunner } from './simulador/python-simulator.runner';
import { SeguimientoSimulatorService } from './simulador/seguimiento-simulator.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PosicionEspacial,
      Jugador,
      Pelota,
      Partido,
      EquipoJugador,
    ]),
  ],
  controllers: [PosicionesEspacialesController],
  providers: [
    PosicionesEspacialesService,
    PosicionesEspacialesGateway,
    PythonSimulatorRunner,
    SeguimientoSimulatorService,
    SecurityPermissionsClient,
  ],
  exports: [PosicionesEspacialesService],
})
export class PosicionesEspacialesModule {}
