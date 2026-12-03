import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { MiAficionadoService } from '../aficionados/mi-aficionado/mi-aficionado.service';
import { CurrentUserId } from '../common/security/current-user-id';
import {
  CompraBoletaResponseDto,
  MiPagoResponseDto,
  toMiPagoResumen,
} from '../pagos/dto/pago-response.dto';
import { PagosService } from '../pagos/pagos.service';
import { BoletasService } from './boletas.service';
import { CreateMiBoletaDto } from './dto/create-mi-boleta.dto';
import { toMiBoletaResponse } from './dto/mi-boleta-response.dto';

/**
 * HU-C / HU-GE-04: el aficionado de la sesión compra boletas a su nombre,
 * las paga con ePayco y consulta las suyas. No hay edición ni anulación:
 * solo la hace el administrador.
 */
@Controller('aficionados/me')
export class MisBoletasController {
  constructor(
    private readonly miAficionadoService: MiAficionadoService,
    private readonly boletasService: BoletasService,
    private readonly pagosService: PagosService,
  ) {}

  @Get('partidos-disponibles')
  async partidosDisponibles() {
    // Las reservas vencidas liberan su cupo antes de mostrarlo.
    await this.pagosService.liberarReservasVencidas();
    return this.boletasService.partidosDisponibles();
  }

  @Get('boletas')
  async findMine(@CurrentUserId() userId: number) {
    const { id } = await this.miAficionadoService.resolverAficionado(userId);
    await this.pagosService.liberarReservasVencidas();
    const boletas = await this.boletasService.findByAficionado(id);
    return boletas.map(toMiBoletaResponse);
  }

  /**
   * Reserva la boleta (PENDIENTE_PAGO) y crea la sesión de pago en ePayco.
   * La boleta queda ACTIVA cuando ePayco confirma el pago en el webhook.
   */
  @Post('boletas')
  async comprar(
    @CurrentUserId() userId: number,
    @Body() dto: CreateMiBoletaDto,
  ): Promise<CompraBoletaResponseDto> {
    const { id: aficionadoId } =
      await this.miAficionadoService.resolverAficionado(userId);
    this.pagosService.assertConfigurado();
    await this.pagosService.liberarReservasVencidas();
    const reserva = await this.boletasService.reservarParaPago(
      aficionadoId,
      dto.partido_id,
      dto.localidad_id,
    );
    const checkout = await this.pagosService.iniciarCheckout(reserva);
    const boleta = await this.boletasService.findOwned(
      reserva.boleta.id,
      aficionadoId,
    );
    return {
      boleta: toMiBoletaResponse(boleta),
      pago: toMiPagoResumen(reserva.pago),
      checkout,
    };
  }

  /** Estado del pago para la página de respuesta de ePayco. */
  @Get('pagos/:id')
  async miPago(
    @CurrentUserId() userId: number,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MiPagoResponseDto> {
    const { id: aficionadoId } =
      await this.miAficionadoService.resolverAficionado(userId);
    return this.pagosService.findOwned(id, aficionadoId);
  }
}
