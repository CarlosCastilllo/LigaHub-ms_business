import { jest } from '@jest/globals';
import { ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { Aficionado } from '../aficionados/entities/aficionado.entity';
import { Jugador } from '../jugadores/entities/jugador.entity';
import { PerfilesService } from './perfiles.service';

describe('PerfilesService (HU-GH-01)', () => {
  const aficionados = { findOne: jest.fn<Repository<Aficionado>['findOne']>(), find: jest.fn<Repository<Aficionado>['find']>() };
  const jugadores = { findOne: jest.fn<Repository<Jugador>['findOne']>(), find: jest.fn<Repository<Jugador>['find']>() };
  const service = new PerfilesService(
    aficionados as unknown as Repository<Aficionado>,
    jugadores as unknown as Repository<Jugador>,
  );

  const hincha = Object.assign(new Aficionado(), { id: 'afi', user_id: 42, nombre: 'Dairo Moreno' });
  const jugador = (activo: boolean) =>
    Object.assign(new Jugador(), { id: 'jug', user_id: 42, activo });

  beforeEach(() => {
    jest.resetAllMocks();
    aficionados.findOne.mockResolvedValue(null);
    jugadores.findOne.mockResolvedValue(null);
  });

  it('returns both profiles of the same account (CA-17)', async () => {
    aficionados.findOne.mockResolvedValue(hincha);
    jugadores.findOne.mockResolvedValue(jugador(true));

    await expect(service.resolverPerfiles(42)).resolves.toEqual({
      user_id: 42,
      aficionado: { id: 'afi', nombre: 'Dairo Moreno' },
      jugador: { id: 'jug', activo: true },
    });
    expect(aficionados.findOne).toHaveBeenCalledWith({ where: { user_id: 42 } });
    expect(jugadores.findOne).toHaveBeenCalledWith({ where: { user_id: 42 } });
  });

  it.each([
    ['without profiles', null, null, false],
    ['only as hincha', hincha, null, true],
    ['only as active jugador', null, jugador(true), true],
    ['only as inactive jugador', null, jugador(false), false],
    ['as hincha and inactive jugador', hincha, jugador(false), true],
  ])('decides chat eligibility %s', async (_caso, afi, jug, elegible) => {
    aficionados.findOne.mockResolvedValue(afi);
    jugadores.findOne.mockResolvedValue(jug);

    expect(service.esElegible(await service.resolverPerfiles(42))).toBe(elegible);
    if (elegible) {
      await expect(service.assertElegible(42)).resolves.toBeUndefined();
    } else {
      await expect(service.assertElegible(42)).rejects.toThrow(
        new ForbiddenException('Debes completar tu perfil de hincha o jugador para usar el chat'),
      );
    }
  });

  it('labels several accounts with their profile types', async () => {
    aficionados.find.mockResolvedValue([hincha]);
    jugadores.find.mockResolvedValue([jugador(true), Object.assign(jugador(true), { user_id: 7 })]);

    const tipos = await service.resolverTiposDe([42, 7, 9]);

    expect(tipos.get(42)).toEqual(['HINCHA', 'JUGADOR']);
    expect(tipos.get(7)).toEqual(['JUGADOR']);
    expect(tipos.get(9)).toEqual([]);
  });

  it('does not query when there are no accounts', async () => {
    await expect(service.resolverTiposDe([])).resolves.toEqual(new Map());
    expect(aficionados.find).not.toHaveBeenCalled();
  });
});
