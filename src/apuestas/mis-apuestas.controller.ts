import {
  Body,
  Controller,
  Delete,
  Get,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { MiAficionadoService } from '../aficionados/mi-aficionado/mi-aficionado.service';
import { CurrentUserId } from '../common/security/current-user-id';
import { ApuestaNotificacionesService } from './apuesta-notificaciones.service';
import { ApuestasService } from './apuestas.service';
import { CreateMiApuestaDto } from './dto/create-mi-apuesta.dto';
import { toMiApuestaResponse } from './dto/mi-apuesta-response.dto';

/**
 * HU-GC-11: el aficionado de la sesión consulta los partidos abiertos a
 * apuestas, apuesta con sus propios métodos de pago, consulta y cancela sus
 * apuestas. La cuota la fija el partido; la liquidación es automática.
 */
@Controller('aficionados/me')
export class MisApuestasController {
  private readonly logger = new Logger(MisApuestasController.name);

  constructor(
    private readonly miAficionadoService: MiAficionadoService,
    private readonly apuestasService: ApuestasService,
    private readonly notificaciones: ApuestaNotificacionesService,
  ) {}

  @Get('partidos-apostables')
  async partidosApostables(@CurrentUserId() userId: number) {
    await this.miAficionadoService.resolverAficionado(userId);
    return this.apuestasService.partidosApostables();
  }

  @Get('apuestas')
  async findMine(@CurrentUserId() userId: number) {
    const { id } = await this.miAficionadoService.resolverAficionado(userId);
    const apuestas = await this.apuestasService.findByAficionado(id);
    const ahora = new Date();
    return apuestas.map((apuesta) => toMiApuestaResponse(apuesta, ahora));
  }

  // Va antes de las rutas con :id.
  @Get('apuestas/resumen')
  async resumen(@CurrentUserId() userId: number) {
    const { id } = await this.miAficionadoService.resolverAficionado(userId);
    return this.apuestasService.resumen(id);
  }

  @Post('apuestas')
  async apostar(
    @CurrentUserId() userId: number,
    @Body() dto: CreateMiApuestaDto,
  ) {
    const { id: aficionadoId } =
      await this.miAficionadoService.resolverAficionado(userId);
    const apuesta = await this.apuestasService.apostar(aficionadoId, dto);
    // El correo no bloquea ni hace fallar el registro de la apuesta.
    this.notificaciones
      .notificarRegistro(apuesta.id)
      .catch((error: unknown) =>
        this.logger.error(
          `No fue posible notificar la apuesta ${apuesta.id}: ${String(error)}`,
        ),
      );
    return toMiApuestaResponse(apuesta);
  }

  /** Cancela la apuesta (queda ANULADA y se devuelve el monto). */
  @Delete('apuestas/:id')
  async cancelar(
    @CurrentUserId() userId: number,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { id: aficionadoId } =
      await this.miAficionadoService.resolverAficionado(userId);
    const apuesta = await this.apuestasService.cancelar(id, aficionadoId);
    this.notificaciones
      .notificarLiquidacion([apuesta.id])
      .catch((error: unknown) =>
        this.logger.error(
          `No fue posible notificar la cancelación de la apuesta ${apuesta.id}: ${String(error)}`,
        ),
      );
    return toMiApuestaResponse(apuesta);
  }
}
