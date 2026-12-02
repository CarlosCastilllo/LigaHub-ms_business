import { Body, Controller, Get, Post } from '@nestjs/common';
import { CurrentUserId } from '../../common/security/current-user-id';
import { CreateMiJugadorDto } from '../dto/create-mi-jugador.dto';
import { JugadoresService } from '../jugadores.service';

// HU-GH-01. Debe registrarse antes que JugadoresController para que "me" no
// llegue al ParseUUIDPipe de /jugadores/:id.
@Controller('jugadores/me')
export class MiJugadorController {
  constructor(private readonly jugadoresService: JugadoresService) {}

  @Get()
  findMine(@CurrentUserId() userId: number) {
    return this.jugadoresService.findMine(userId);
  }

  @Post()
  create(@CurrentUserId() userId: number, @Body() dto: CreateMiJugadorDto) {
    return this.jugadoresService.createPropio(userId, dto);
  }
}
