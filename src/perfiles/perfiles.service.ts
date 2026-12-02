import { ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Aficionado } from '../aficionados/entities/aficionado.entity';
import { Jugador } from '../jugadores/entities/jugador.entity';
import { PerfilesResponseDto, TipoPerfil } from './dto/perfiles-response.dto';

/**
 * HU-GH-01. Hincha (Aficionado) y Jugador son perfiles opcionales de una misma
 * cuenta de ms-security, enlazados por user_id (composición, no herencia).
 * Aquí vive la única regla de elegibilidad para el chat (decisión D-1).
 */
@Injectable()
export class PerfilesService {
  constructor(
    @InjectRepository(Aficionado)
    private readonly aficionadosRepository: Repository<Aficionado>,
    @InjectRepository(Jugador)
    private readonly jugadoresRepository: Repository<Jugador>,
  ) {}

  async resolverPerfiles(userId: number): Promise<PerfilesResponseDto> {
    const [aficionado, jugador] = await Promise.all([
      this.aficionadosRepository.findOne({ where: { user_id: userId } }),
      this.jugadoresRepository.findOne({ where: { user_id: userId } }),
    ]);
    return {
      user_id: userId,
      aficionado: aficionado ? { id: aficionado.id, nombre: aficionado.nombre } : null,
      jugador: jugador ? { id: jugador.id, activo: jugador.activo } : null,
    };
  }

  /** Tipos de perfil que puede mostrar el chat para cada cuenta. */
  async resolverTiposDe(userIds: number[]): Promise<Map<number, TipoPerfil[]>> {
    const tipos = new Map<number, TipoPerfil[]>(userIds.map((id) => [id, []]));
    if (userIds.length === 0) return tipos;
    const [aficionados, jugadores] = await Promise.all([
      this.aficionadosRepository.find({ where: { user_id: In(userIds) } }),
      this.jugadoresRepository.find({ where: { user_id: In(userIds), activo: true } }),
    ]);
    for (const { user_id } of aficionados) {
      if (user_id !== null) tipos.get(user_id)?.push('HINCHA');
    }
    for (const { user_id } of jugadores) tipos.get(user_id)?.push('JUGADOR');
    return tipos;
  }

  esElegible(perfiles: PerfilesResponseDto): boolean {
    return perfiles.aficionado !== null || perfiles.jugador?.activo === true;
  }

  async assertElegible(userId: number): Promise<void> {
    if (!this.esElegible(await this.resolverPerfiles(userId))) {
      throw new ForbiddenException(
        'Debes completar tu perfil de hincha o jugador para usar el chat',
      );
    }
  }
}
