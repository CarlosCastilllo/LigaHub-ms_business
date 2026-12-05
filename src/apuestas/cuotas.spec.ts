import { ArgumentMetadata, BadRequestException, ValidationPipe } from '@nestjs/common';
import { EstadoPartido } from '../partidos/entities/partido.entity';
import {
  partidoSinIniciar,
  resultadoDelMarcador,
  valorLiquidado,
} from './cuotas';
import { HabilitarApuestasDto } from './dto/habilitar-apuestas.dto';
import { EstadoApuesta, PronosticoApuesta } from './entities/apuesta.entity';

describe('reglas de apuestas (HU-GC-11)', () => {
  it('el resultado oficial sale del marcador', () => {
    expect(resultadoDelMarcador({ goles_local: 2, goles_visitante: 1 })).toBe(
      PronosticoApuesta.LOCAL,
    );
    expect(resultadoDelMarcador({ goles_local: 0, goles_visitante: 1 })).toBe(
      PronosticoApuesta.VISITANTE,
    );
    expect(resultadoDelMarcador({ goles_local: 0, goles_visitante: 0 })).toBe(
      PronosticoApuesta.EMPATE,
    );
  });

  it('valor liquidado: ganada monto x cuota, perdida 0, anulada el monto', () => {
    expect(valorLiquidado(EstadoApuesta.GANADA, 15000, 1.85)).toBe(27750);
    expect(valorLiquidado(EstadoApuesta.PERDIDA, 15000, 1.85)).toBe(0);
    expect(valorLiquidado(EstadoApuesta.ANULADA, 15000, 1.85)).toBe(15000);
    expect(() => valorLiquidado(EstadoApuesta.PENDIENTE, 15000, 1.85)).toThrow();
  });

  it('el partido no ha iniciado solo si está programado y su hora no llegó', () => {
    const ahora = new Date('2026-12-01T12:00:00Z');
    const despues = new Date('2026-12-01T12:00:01Z');

    expect(
      partidoSinIniciar({ estado: EstadoPartido.PROGRAMADO, fecha_hora: despues }, ahora),
    ).toBe(true);
    expect(
      partidoSinIniciar({ estado: EstadoPartido.PROGRAMADO, fecha_hora: ahora }, ahora),
    ).toBe(false);
    expect(
      partidoSinIniciar({ estado: EstadoPartido.EN_JUEGO, fecha_hora: despues }, ahora),
    ).toBe(false);
  });

  describe('HabilitarApuestasDto', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const metadata: ArgumentMetadata = {
      type: 'body',
      metatype: HabilitarApuestasDto,
    };
    const validar = (body: object) => pipe.transform(body, metadata);

    it('acepta habilitar con o sin cuotas', async () => {
      await expect(validar({ habilitadas: true })).resolves.toBeDefined();
      await expect(
        validar({ habilitadas: true, cuotas: { local: 1.01, empate: 3.25, visitante: 50 } }),
      ).resolves.toBeDefined();
    });

    it.each([
      { local: 1, empate: 3, visitante: 2 },
      { local: 51, empate: 3, visitante: 2 },
      { local: 1.555, empate: 3, visitante: 2 },
      { local: 2, empate: 3 },
    ])('rechaza las cuotas %j', async (cuotas) => {
      await expect(validar({ habilitadas: true, cuotas })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });
});
