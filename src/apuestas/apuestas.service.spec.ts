import { jest } from '@jest/globals';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Repository } from 'typeorm';
import { Aficionado } from '../aficionados/entities/aficionado.entity';
import {
  EstadoMetodoPagoAficionado,
  MetodoPagoAficionado,
} from '../metodos-pago-aficionado/entities/metodo-pago-aficionado.entity';
import { MetodoPago } from '../metodos-pago/entities/metodo-pago.entity';
import { EstadoPartido, Partido } from '../partidos/entities/partido.entity';
import { ApuestasService } from './apuestas.service';
import { CUOTAS_POR_PRONOSTICO } from './cuotas';
import { CreateMiApuestaDto } from './dto/create-mi-apuesta.dto';
import {
  Apuesta,
  EstadoApuesta,
  MotivoAnulacionApuesta,
  PronosticoApuesta,
} from './entities/apuesta.entity';

describe('ApuestasService (HU-GC-11)', () => {
  let service: ApuestasService;
  let apuestasRepository: {
    save: jest.Mock<any>;
    find: jest.Mock<any>;
    findOne: jest.Mock<any>;
    update: jest.Mock<any>;
    count: jest.Mock<any>;
  };
  let partidosRepository: {
    find: jest.Mock<any>;
    findOne: jest.Mock<any>;
    save: jest.Mock<any>;
  };
  let mpaRepository: { findOne: jest.Mock<any> };

  const ahora = new Date('2026-12-01T12:00:00Z');
  const manana = new Date('2026-12-02T20:00:00Z');
  const ayer = new Date('2026-11-30T20:00:00Z');
  const aficionadoId = '550e8400-e29b-41d4-a716-446655440080';
  const otroAficionadoId = '550e8400-e29b-41d4-a716-446655440081';
  const partidoId = '550e8400-e29b-41d4-a716-446655440060';
  const apuestaId = '550e8400-e29b-41d4-a716-446655440095';
  const metodoId = '550e8400-e29b-41d4-a716-446655440100';

  function partido(cambios: Partial<Partido> = {}): Partido {
    return Object.assign(new Partido(), {
      id: partidoId,
      estado: EstadoPartido.PROGRAMADO,
      fecha_hora: manana,
      apuestas_habilitadas: true,
      cuota_local: 1.8,
      cuota_empate: 3.2,
      cuota_visitante: 4.5,
      ...cambios,
    });
  }

  function metodo(
    duenoId = aficionadoId,
    estado = EstadoMetodoPagoAficionado.ACTIVO,
  ): MetodoPagoAficionado {
    return Object.assign(new MetodoPagoAficionado(), {
      id: metodoId,
      referencia: '**** 4242',
      estado,
      aficionado: Object.assign(new Aficionado(), { id: duenoId }),
    });
  }

  function apuesta(cambios: Partial<Apuesta> = {}): Apuesta {
    return Object.assign(new Apuesta(), {
      id: apuestaId,
      fecha_apuesta: new Date('2026-11-29T10:00:00Z'),
      monto: 20000,
      pronostico: PronosticoApuesta.LOCAL,
      cuota: 1.8,
      estado: EstadoApuesta.PENDIENTE,
      valor_liquidado: null,
      partido: partido(),
      metodo_pago_aficionado: metodo(),
      ...cambios,
    });
  }

  const dto: CreateMiApuestaDto = {
    partido_id: partidoId,
    pronostico: PronosticoApuesta.VISITANTE,
    monto: 20000,
    metodo_pago_aficionado_id: metodoId,
  };

  beforeEach(() => {
    apuestasRepository = {
      save: jest.fn<any>().mockImplementation(async (entity: Apuesta) =>
        Object.assign(entity, { id: apuestaId }),
      ),
      find: jest.fn<any>().mockResolvedValue([]),
      findOne: jest.fn<any>(),
      update: jest.fn<any>().mockResolvedValue({ affected: 1 }),
      count: jest.fn<any>().mockResolvedValue(0),
    };
    partidosRepository = {
      find: jest.fn<any>().mockResolvedValue([]),
      findOne: jest.fn<any>().mockResolvedValue(partido()),
      save: jest.fn<any>().mockImplementation(async (entity: Partido) => entity),
    };
    mpaRepository = { findOne: jest.fn<any>().mockResolvedValue(metodo()) };
    service = new ApuestasService(
      apuestasRepository as unknown as Repository<Apuesta>,
      partidosRepository as unknown as Repository<Partido>,
      mpaRepository as unknown as Repository<MetodoPagoAficionado>,
    );
  });

  describe('partidosApostables', () => {
    it('solo lista partidos habilitados, programados y sin iniciar, con sus cuotas', async () => {
      partidosRepository.find.mockResolvedValue([
        partido(),
        partido({ id: 'sin-cuotas', cuota_local: null }),
      ]);

      const result = await service.partidosApostables(ahora);

      const [{ where }] = partidosRepository.find.mock.calls[0] as [
        { where: Record<string, unknown> },
      ];
      expect(where).toEqual(
        expect.objectContaining({
          apuestas_habilitadas: true,
          estado: EstadoPartido.PROGRAMADO,
        }),
      );
      expect(result).toHaveLength(1);
      expect(result[0].cuotas).toEqual({
        LOCAL: 1.8,
        EMPATE: 3.2,
        VISITANTE: 4.5,
      });
    });
  });

  describe('apostar', () => {
    it('guarda la apuesta pendiente con la cuota vigente del partido', async () => {
      apuestasRepository.findOne.mockResolvedValue(apuesta());

      await service.apostar(aficionadoId, dto, ahora);

      expect(apuestasRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          monto: 20000,
          pronostico: PronosticoApuesta.VISITANTE,
          cuota: 4.5,
          estado: EstadoApuesta.PENDIENTE,
          aficionado: { id: aficionadoId },
        }),
      );
    });

    it('acepta la apuesta si la cuota vista coincide', async () => {
      apuestasRepository.findOne.mockResolvedValue(apuesta());

      await expect(
        service.apostar(aficionadoId, { ...dto, cuota_vista: 4.5 }, ahora),
      ).resolves.toBeDefined();
    });

    it('rechaza la apuesta si la cuota cambió desde que el aficionado la vio', async () => {
      await expect(
        service.apostar(aficionadoId, { ...dto, cuota_vista: 4 }, ahora),
      ).rejects.toThrow('La cuota cambió a 4.50');
      expect(apuestasRepository.save).not.toHaveBeenCalled();
    });

    it.each([
      ['las apuestas no están habilitadas', partido({ apuestas_habilitadas: false }), 'no están habilitadas'],
      ['el partido está en juego', partido({ estado: EstadoPartido.EN_JUEGO }), 'están cerradas'],
      ['el partido finalizó', partido({ estado: EstadoPartido.FINALIZADO }), 'están cerradas'],
      ['ya pasó la hora del partido', partido({ fecha_hora: ayer }), 'están cerradas'],
      ['el partido no tiene cuotas', partido({ cuota_empate: null }), 'no tiene cuotas'],
    ])('rechaza la apuesta si %s', async (_caso, partidoActual, mensaje) => {
      partidosRepository.findOne.mockResolvedValue(partidoActual);

      const intento = service.apostar(aficionadoId, dto, ahora);

      await expect(intento).rejects.toBeInstanceOf(ConflictException);
      await expect(intento).rejects.toThrow(mensaje);
      expect(apuestasRepository.save).not.toHaveBeenCalled();
    });

    it('rechaza un método de pago de otro aficionado', async () => {
      mpaRepository.findOne.mockResolvedValue(metodo(otroAficionadoId));

      await expect(
        service.apostar(aficionadoId, dto, ahora),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(apuestasRepository.save).not.toHaveBeenCalled();
    });

    it('rechaza un método de pago inactivo', async () => {
      mpaRepository.findOne.mockResolvedValue(
        metodo(aficionadoId, EstadoMetodoPagoAficionado.INACTIVO),
      );

      await expect(
        service.apostar(aficionadoId, dto, ahora),
      ).rejects.toThrow('no está activo');
    });

    it('HU-GC-10: rechaza un método que el administrador desactivó en el catálogo', async () => {
      mpaRepository.findOne.mockResolvedValue(
        Object.assign(metodo(), {
          metodo_pago: Object.assign(new MetodoPago(), {
            nombre: 'Daviplata',
            activo: false,
          }),
        }),
      );

      await expect(
        service.apostar(aficionadoId, dto, ahora),
      ).rejects.toThrow('"Daviplata" ya no está disponible');
      expect(apuestasRepository.save).not.toHaveBeenCalled();
    });

    it('responde 404 si el partido o el método no existen', async () => {
      partidosRepository.findOne.mockResolvedValueOnce(null);
      await expect(
        service.apostar(aficionadoId, dto, ahora),
      ).rejects.toBeInstanceOf(NotFoundException);

      mpaRepository.findOne.mockResolvedValueOnce(null);
      await expect(
        service.apostar(aficionadoId, dto, ahora),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('cancelar', () => {
    it('anula la apuesta pendiente, devuelve el monto y guarda el motivo', async () => {
      apuestasRepository.findOne.mockResolvedValue(apuesta());

      await service.cancelar(apuestaId, aficionadoId, ahora);

      expect(apuestasRepository.update).toHaveBeenCalledWith(
        { id: apuestaId, estado: EstadoApuesta.PENDIENTE },
        {
          estado: EstadoApuesta.ANULADA,
          motivo_anulacion: MotivoAnulacionApuesta.CANCELADA_POR_AFICIONADO,
          valor_liquidado: 20000,
          fecha_liquidacion: ahora,
        },
      );
    });

    it('no cancela una apuesta ya liquidada', async () => {
      apuestasRepository.findOne.mockResolvedValue(
        apuesta({ estado: EstadoApuesta.GANADA }),
      );

      await expect(
        service.cancelar(apuestaId, aficionadoId, ahora),
      ).rejects.toThrow('Solo se pueden cancelar apuestas pendientes');
      expect(apuestasRepository.update).not.toHaveBeenCalled();
    });

    it.each([
      ['está en juego', { estado: EstadoPartido.EN_JUEGO }],
      ['ya pasó su hora', { fecha_hora: ayer }],
    ])('no cancela si el partido %s', async (_caso, cambios) => {
      apuestasRepository.findOne.mockResolvedValue(
        apuesta({ partido: partido(cambios) }),
      );

      await expect(
        service.cancelar(apuestaId, aficionadoId, ahora),
      ).rejects.toThrow('el partido inició');
      expect(apuestasRepository.update).not.toHaveBeenCalled();
    });

    it('no anula dos veces si otra operación ya la liquidó', async () => {
      apuestasRepository.findOne.mockResolvedValue(apuesta());
      apuestasRepository.update.mockResolvedValue({ affected: 0 });

      await expect(
        service.cancelar(apuestaId, aficionadoId, ahora),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('responde 404 si la apuesta es de otro aficionado', async () => {
      apuestasRepository.findOne.mockResolvedValue(null);

      await expect(
        service.cancelar(apuestaId, otroAficionadoId, ahora),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('resumen', () => {
    it('calcula la ganancia neta solo con las apuestas ganadas', async () => {
      apuestasRepository.find.mockResolvedValue([
        apuesta({ estado: EstadoApuesta.GANADA, monto: 20000, valor_liquidado: 36000 }),
        apuesta({ estado: EstadoApuesta.GANADA, monto: 10000, valor_liquidado: 45000 }),
        apuesta({ estado: EstadoApuesta.PERDIDA, monto: 50000, valor_liquidado: 0 }),
        apuesta({ estado: EstadoApuesta.ANULADA, monto: 15000, valor_liquidado: 15000 }),
        apuesta({ estado: EstadoApuesta.PENDIENTE, monto: 30000 }),
      ]);

      await expect(service.resumen(aficionadoId)).resolves.toEqual({
        total_apuestas: 5,
        pendientes: 1,
        ganadas: 2,
        perdidas: 1,
        anuladas: 1,
        total_apostado: 80000,
        total_pagado: 81000,
        ganancia_neta: 51000,
      });
    });
  });

  describe('findAll', () => {
    it('filtra por partido para el administrador', async () => {
      apuestasRepository.find.mockResolvedValue([
        apuesta({ valor_liquidado: 36000, estado: EstadoApuesta.GANADA }),
      ]);

      const result = await service.findAll({ partido_id: partidoId });

      expect(apuestasRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { partido: { id: partidoId } } }),
      );
      expect(result[0]).toEqual(
        expect.objectContaining({ partido_id: partidoId, valor_liquidado: 36000 }),
      );
    });

    it('responde 404 si el partido del filtro no existe', async () => {
      partidosRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findAll({ partido_id: partidoId }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('configurarApuestasPartido', () => {
    const sinCuotas = { cuota_local: null, cuota_empate: null, cuota_visitante: null };

    it('habilita con la tabla fija si no se envían cuotas', async () => {
      partidosRepository.findOne.mockResolvedValue(
        partido({ apuestas_habilitadas: false, ...sinCuotas }),
      );

      const result = await service.configurarApuestasPartido(
        partidoId,
        { habilitadas: true },
        ahora,
      );

      expect(result).toEqual({
        partido_id: partidoId,
        apuestas_habilitadas: true,
        cuotas: CUOTAS_POR_PRONOSTICO,
        total_apuestas: 0,
      });
    });

    it('habilita con las cuotas del administrador', async () => {
      partidosRepository.findOne.mockResolvedValue(
        partido({ apuestas_habilitadas: false, ...sinCuotas }),
      );

      const result = await service.configurarApuestasPartido(
        partidoId,
        { habilitadas: true, cuotas: { local: 1.5, empate: 3.4, visitante: 6 } },
        ahora,
      );

      expect(result.cuotas).toEqual({ LOCAL: 1.5, EMPATE: 3.4, VISITANTE: 6 });
    });

    it('no cambia las cuotas si el partido ya tiene apuestas', async () => {
      apuestasRepository.count.mockResolvedValue(3);

      await expect(
        service.configurarApuestasPartido(
          partidoId,
          { habilitadas: true, cuotas: { local: 1.5, empate: 3.2, visitante: 4.5 } },
          ahora,
        ),
      ).rejects.toThrow('ya tiene apuestas registradas');
      expect(partidosRepository.save).not.toHaveBeenCalled();
    });

    it('con apuestas permite cerrar y reabrir sin cambiar las cuotas', async () => {
      apuestasRepository.count.mockResolvedValue(3);

      const cerrado = await service.configurarApuestasPartido(
        partidoId,
        { habilitadas: false },
        ahora,
      );
      const reabierto = await service.configurarApuestasPartido(
        partidoId,
        { habilitadas: true, cuotas: { local: 1.8, empate: 3.2, visitante: 4.5 } },
        ahora,
      );

      expect(cerrado.apuestas_habilitadas).toBe(false);
      expect(reabierto.apuestas_habilitadas).toBe(true);
      expect(reabierto.cuotas).toEqual({ LOCAL: 1.8, EMPATE: 3.2, VISITANTE: 4.5 });
    });

    it('no habilita apuestas en un partido que ya inició', async () => {
      partidosRepository.findOne.mockResolvedValue(
        partido({ estado: EstadoPartido.EN_JUEGO, apuestas_habilitadas: false }),
      );

      await expect(
        service.configurarApuestasPartido(partidoId, { habilitadas: true }, ahora),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
