import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { CreatePosicionEspacialDto } from './dto/create-posicion-espacial.dto';
import { UpdatePosicionEspacialDto } from './dto/update-posicion-espacial.dto';
import { PosicionesEspacialesService } from './posiciones-espaciales.service';
import { SeguimientoSimulatorService } from './simulador/seguimiento-simulator.service';

@Controller('posiciones-espaciales')
export class PosicionesEspacialesController {
  constructor(
    private readonly posicionesService: PosicionesEspacialesService,
    private readonly seguimientoService: SeguimientoSimulatorService,
  ) {}

  @Post()
  create(@Body() dto: CreatePosicionEspacialDto) {
    return this.posicionesService.create(dto);
  }

  @Get()
  findAll() {
    return this.posicionesService.findAll();
  }

  @Get('partido/:partidoId')
  findByPartido(@Param('partidoId', ParseUUIDPipe) partidoId: string) {
    return this.posicionesService.findByPartido(partidoId);
  }

  @Post('partido/:partidoId/seguimiento')
  startSeguimiento(
    @Param('partidoId', ParseUUIDPipe) partidoId: string,
    @Headers('authorization') authorization?: string,
  ) {
    return this.seguimientoService.iniciar(partidoId, authorization);
  }

  @Get('partido/:partidoId/seguimiento')
  estadoSeguimiento(@Param('partidoId', ParseUUIDPipe) partidoId: string) {
    return this.seguimientoService.estado(partidoId);
  }

  @Delete('partido/:partidoId/seguimiento')
  stopSeguimiento(@Param('partidoId', ParseUUIDPipe) partidoId: string) {
    return this.seguimientoService.detener(partidoId);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.posicionesService.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePosicionEspacialDto,
  ) {
    return this.posicionesService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.posicionesService.remove(id);
  }
}
