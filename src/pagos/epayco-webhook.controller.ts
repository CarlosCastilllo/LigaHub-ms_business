import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { Public } from '../common/security/public.decorator';
import { PagosService } from './pagos.service';

/**
 * HU-GE-04: URL de confirmación de ePayco (webhook, servidor a servidor).
 * Es pública porque ePayco no envía token de ms-security: cada aviso se
 * autentica con la firma x_signature. ePayco puede usar POST o GET.
 */
@Public()
@Controller('pagos/epayco')
export class EpaycoWebhookController {
  constructor(private readonly pagosService: PagosService) {}

  @Post('confirmacion')
  @HttpCode(200)
  confirmarPost(@Body() body: Record<string, unknown>) {
    return this.pagosService.confirmarEpayco(body);
  }

  @Get('confirmacion')
  confirmarGet(@Query() query: Record<string, unknown>) {
    return this.pagosService.confirmarEpayco(query);
  }
}
