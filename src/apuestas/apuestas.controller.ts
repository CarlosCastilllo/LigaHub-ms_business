import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApuestasService } from './apuestas.service';
import { FindApuestasQueryDto } from './dto/find-apuestas-query.dto';

/**
 * HU-GC-11: el administrador consulta las apuestas (todas o las de un
 * partido). No las crea, edita ni borra: la cuota y el estado de una apuesta
 * solo cambian al liquidarla.
 */
@Controller('apuestas')
export class ApuestasController {
  constructor(private readonly apuestasService: ApuestasService) {}

  @Get()
  findAll(@Query() query: FindApuestasQueryDto) {
    return this.apuestasService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.apuestasService.findOne(id);
  }
}
