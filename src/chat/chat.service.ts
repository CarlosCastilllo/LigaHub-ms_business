import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, LessThan, Repository } from 'typeorm';
import { isDuplicateEntry } from '../common/database/is-duplicate-entry';
import { SecurityUsersClient } from '../common/security/security-users.client';
import { PerfilesService } from '../perfiles/perfiles.service';
import {
  ConversacionResponseDto,
  IniciarConversacionResponseDto,
} from './dto/conversacion-response.dto';
import { IniciarConversacionDto } from './dto/iniciar-conversacion.dto';
import {
  LIMITE_HISTORIAL_POR_DEFECTO,
  ListarMensajesQuery,
} from './dto/listar-mensajes.query';
import { MensajeResponseDto } from './dto/mensaje-response.dto';
import { Conversacion } from './entities/conversacion.entity';
import { Mensaje } from './entities/mensaje.entity';
import { ChatMapper } from './mappers/chat.mapper';
import { ChatEventsPublisher } from './realtime/chat-events.publisher';

const DESTINATARIO_NO_DISPONIBLE = 'El destinatario no está disponible';

/**
 * HU-GH-01: chat individual entre hinchas y jugadores. El usuario siempre sale
 * del token; una conversación solo la ven y la usan sus dos participantes.
 */
@Injectable()
export class ChatService {
  constructor(
    @InjectRepository(Conversacion)
    private readonly conversacionesRepository: Repository<Conversacion>,
    @InjectRepository(Mensaje)
    private readonly mensajesRepository: Repository<Mensaje>,
    private readonly perfilesService: PerfilesService,
    private readonly securityUsers: SecurityUsersClient,
    private readonly publisher: ChatEventsPublisher,
  ) {}

  /** CA-11: conversaciones del usuario, las de actividad más reciente primero. */
  async listar(userId: number): Promise<ConversacionResponseDto[]> {
    await this.perfilesService.assertElegible(userId);
    const conversaciones = await this.conversacionesRepository.find({
      where: [{ usuario_menor_id: userId }, { usuario_mayor_id: userId }],
      order: { ultimo_mensaje_en: 'DESC', creada_en: 'DESC' },
    });
    const otros = conversaciones.map(
      (conversacion) => ChatMapper.otroParticipante(conversacion, userId).user_id,
    );
    const [tipos, ultimos] = await Promise.all([
      this.perfilesService.resolverTiposDe(otros),
      Promise.all(conversaciones.map((conversacion) => this.ultimoMensaje(conversacion.id))),
    ]);
    return conversaciones.map((conversacion, i) =>
      ChatMapper.toConversacionDto(conversacion, userId, tipos.get(otros[i]) ?? [], ultimos[i]),
    );
  }

  /**
   * CA-03 a CA-07: inicia la conversación con la cuenta de ese correo o
   * devuelve la existente. Todas las causas de destinatario no elegible
   * responden el mismo 404 (decisión D-2).
   */
  async iniciar(
    userId: number,
    authorization: string | undefined,
    dto: IniciarConversacionDto,
  ): Promise<IniciarConversacionResponseDto> {
    await this.perfilesService.assertElegible(userId);

    const destinatario = await this.securityUsers.lookupByEmail(dto.email, authorization);
    if (!destinatario) throw new NotFoundException(DESTINATARIO_NO_DISPONIBLE);
    if (destinatario.id === userId) {
      throw new BadRequestException('No puedes iniciar una conversación contigo mismo');
    }
    const perfilesDestino = await this.perfilesService.resolverPerfiles(destinatario.id);
    if (!this.perfilesService.esElegible(perfilesDestino)) {
      throw new NotFoundException(DESTINATARIO_NO_DISPONIBLE);
    }

    const emisor = await this.securityUsers.findCurrentUser(authorization);
    const [menor, mayor] =
      userId < destinatario.id
        ? [{ ...emisor, id: userId }, destinatario]
        : [destinatario, { ...emisor, id: userId }];
    const datos = {
      usuario_menor_id: menor.id,
      usuario_mayor_id: mayor.id,
      usuario_menor_nombre: menor.name,
      usuario_menor_email: menor.email,
      usuario_mayor_nombre: mayor.name,
      usuario_mayor_email: mayor.email,
    };

    let nueva = false;
    let conversacion = await this.findPar(menor.id, mayor.id);
    if (conversacion) {
      conversacion = await this.conversacionesRepository.save(Object.assign(conversacion, datos));
    } else {
      try {
        conversacion = await this.conversacionesRepository.save(
          Object.assign(new Conversacion(), datos, {
            creada_en: new Date(),
            ultimo_mensaje_en: null,
          }),
        );
        nueva = true;
      } catch (error) {
        // Otra solicitud creó la misma pareja a la vez: se reutiliza (CA-07).
        if (!isDuplicateEntry(error)) throw error;
        conversacion = await this.findPar(menor.id, mayor.id);
        if (!conversacion) throw error;
      }
    }

    const tipos = await this.perfilesService.resolverTiposDe([destinatario.id]);
    const ultimo = nueva ? null : await this.ultimoMensaje(conversacion.id);
    return Object.assign(
      ChatMapper.toConversacionDto(conversacion, userId, tipos.get(destinatario.id) ?? [], ultimo),
      { nueva },
    );
  }

  /** CA-10, CA-12: historial ascendente, paginado hacia atrás. */
  async historial(
    userId: number,
    conversacionId: string,
    query: ListarMensajesQuery,
  ): Promise<MensajeResponseDto[]> {
    await this.perfilesService.assertElegible(userId);
    const conversacion = await this.findParticipada(conversacionId, userId);
    const mensajes = await this.mensajesRepository.find({
      where: {
        conversacion_id: conversacion.id,
        ...(query.antes ? { enviado_en: LessThan(new Date(query.antes)) } : {}),
      },
      order: { enviado_en: 'DESC', id: 'DESC' },
      take: query.limite ?? LIMITE_HISTORIAL_POR_DEFECTO,
    });
    return mensajes
      .reverse()
      .map((mensaje) => ChatMapper.toMensajeDto(mensaje, conversacion));
  }

  /**
   * CA-08, CA-09, CA-13: guarda el mensaje (remitente y fecha los fija el
   * servidor) y lo emite a ambos participantes.
   */
  async enviarMensaje(
    userId: number,
    conversacionId: string,
    contenido: string,
  ): Promise<MensajeResponseDto> {
    await this.perfilesService.assertElegible(userId);
    const conversacion = await this.findParticipada(conversacionId, userId);
    const texto = typeof contenido === 'string' ? contenido.trim() : '';
    if (!texto) throw new BadRequestException('El mensaje no puede estar vacío');

    const enviadoEn = new Date();
    const mensaje = await this.conversacionesRepository.manager.transaction(
      async (manager: EntityManager) => {
        const guardado = await manager.save(
          Object.assign(new Mensaje(), {
            conversacion_id: conversacion.id,
            remitente_user_id: userId,
            contenido: texto,
            enviado_en: enviadoEn,
          }),
        );
        await manager.update(Conversacion, { id: conversacion.id }, { ultimo_mensaje_en: enviadoEn });
        return guardado;
      },
    );

    const dto = ChatMapper.toMensajeDto(mensaje, conversacion);
    this.publisher.mensajeNuevo(
      [conversacion.usuario_menor_id, conversacion.usuario_mayor_id],
      dto,
    );
    return dto;
  }

  /** Para quien no participa, la conversación "no existe" (CA-12). */
  private async findParticipada(id: string, userId: number): Promise<Conversacion> {
    const conversacion = await this.conversacionesRepository.findOne({
      where: [
        { id, usuario_menor_id: userId },
        { id, usuario_mayor_id: userId },
      ],
    });
    if (!conversacion) throw new NotFoundException('La conversación no fue encontrada');
    return conversacion;
  }

  private findPar(menorId: number, mayorId: number): Promise<Conversacion | null> {
    return this.conversacionesRepository.findOne({
      where: { usuario_menor_id: menorId, usuario_mayor_id: mayorId },
    });
  }

  private ultimoMensaje(conversacionId: string): Promise<Mensaje | null> {
    return this.mensajesRepository.findOne({
      where: { conversacion_id: conversacionId },
      order: { enviado_en: 'DESC', id: 'DESC' },
    });
  }
}
