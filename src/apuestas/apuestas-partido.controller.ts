import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApuestasLiquidacionService } from './apuestas-liquidacion.service';
import { ApuestasService } from './apuestas.service';
import { HabilitarApuestasDto } from './dto/habilitar-apuestas.dto';

/**
 * HU-GC-11: el administrador abre o cierra las apuestas de un partido, fija
 * sus cuotas y, si hiciera falta, vuelve a lanzar la liquidación.
 */
@Controller('partidos/:id/apuestas')
export class ApuestasPartidoController {
  constructor(
    private readonly apuestasService: ApuestasService,
    private readonly liquidacion: ApuestasLiquidacionService,
  ) {}

  @Get()
  estado(@Param('id', ParseUUIDPipe) id: string) {
    return this.apuestasService.estadoApuestasPartido(id);
  }

  @Patch()
  configurar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: HabilitarApuestasDto,
  ) {
    return this.apuestasService.configurarApuestasPartido(id, dto);
  }

  /** Reintento: liquida las apuestas que sigan pendientes. */
  @Post('liquidacion')
  liquidar(@Param('id', ParseUUIDPipe) id: string) {
    return this.liquidacion.liquidar(id);
  }
}
