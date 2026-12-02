import { jest } from '@jest/globals';
import { MisPerfilesController } from './mis-perfiles.controller';
import type { PerfilesService } from './perfiles.service';

describe('MisPerfilesController (HU-GH-01, CA-15)', () => {
  it('returns the profiles of the session user', async () => {
    const perfiles = { user_id: 42, aficionado: null, jugador: null };
    const resolverPerfiles = jest
      .fn<PerfilesService['resolverPerfiles']>()
      .mockResolvedValue(perfiles);
    const controller = new MisPerfilesController({
      resolverPerfiles,
    } as unknown as PerfilesService);

    await expect(controller.findMine(42)).resolves.toBe(perfiles);
    expect(resolverPerfiles).toHaveBeenCalledWith(42);
  });
});
