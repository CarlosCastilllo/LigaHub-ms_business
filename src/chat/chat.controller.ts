import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUserId } from '../common/security/current-user-id';
import { ChatService } from './chat.service';
import { EnviarMensajeDto } from './dto/enviar-mensaje.dto';
import { IniciarConversacionDto } from './dto/iniciar-conversacion.dto';
import { ListarMensajesQuery } from './dto/listar-mensajes.query';

// HU-GH-01. El tiempo real va por el gateway /chat; esta API sirve para listar,
// iniciar, leer el historial y como respaldo para enviar.
@Controller('chat/conversaciones')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get()
  listar(
    @CurrentUserId() userId: number,
    @Headers('authorization') authorization: string | undefined,
  ) {
    return this.chatService.listar(userId, authorization);
  }

  /** 201 si la conversación es nueva; 200 si ya existía (CA-07). */
  @Post()
  async iniciar(
    @CurrentUserId() userId: number,
    @Headers('authorization') authorization: string | undefined,
    @Body() dto: IniciarConversacionDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const resultado = await this.chatService.iniciar(userId, authorization, dto);
    res.status(resultado.nueva ? 201 : 200);
    return resultado;
  }

  @Get(':id/mensajes')
  historial(
    @CurrentUserId() userId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListarMensajesQuery,
  ) {
    return this.chatService.historial(userId, id, query);
  }

  @Post(':id/mensajes')
  enviar(
    @CurrentUserId() userId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EnviarMensajeDto,
    @Headers('authorization') authorization: string | undefined,
  ) {
    return this.chatService.enviarMensaje(userId, id, dto.contenido, authorization);
  }
}
