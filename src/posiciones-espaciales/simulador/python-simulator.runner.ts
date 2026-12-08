import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { PlantillaCancha } from '../../deportes/plantilla-cancha';

export interface PythonSimulatorProcess {
  process: ChildProcess;
  ready: Promise<void>;
}

@Injectable()
export class PythonSimulatorRunner {
  private readonly logger = new Logger(PythonSimulatorRunner.name);

  launch(
    partidoId: string,
    jugadorIds: string[],
    pelotaId: string | null,
    plantillaCancha: PlantillaCancha,
    token: string,
  ): PythonSimulatorProcess {
    const python = process.env.PYTHON_EXECUTABLE || 'python';
    const script =
      process.env.HU_GC_09_SIMULATOR_SCRIPT ||
      join(process.cwd(), 'scripts', 'hu-gc-09-simulador.py');
    const baseUrl =
      process.env.LIGAHUB_MS_BUSINESS_URL ||
      `http://localhost:${process.env.PORT || 3030}`;
    const args = [
      script,
      '--partido-id',
      partidoId,
      '--plantilla-cancha',
      plantillaCancha,
      '--url',
      baseUrl,
    ];
    for (const jugadorId of jugadorIds) {
      args.push('--jugador-id', jugadorId);
    }
    if (pelotaId) args.push('--pelota-id', pelotaId);

    let child: ChildProcess;
    try {
      child = spawn(python, args, {
        env: {
          ...process.env,
          LIGAHUB_TOKEN: token,
          LIGAHUB_MS_BUSINESS_URL: baseUrl,
          PYTHONUNBUFFERED: '1',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
    } catch (error) {
      this.logger.error(
        `No se pudo iniciar el proceso Python: ${String(error)}`,
      );
      throw new ServiceUnavailableException(
        'No fue posible iniciar el simulador Python',
      );
    }

    child.stderr?.on('data', (data: Buffer) => {
      this.logger.warn(`Simulador ${partidoId}: ${data.toString().trim()}`);
    });

    let buffer = '';
    const ready = new Promise<void>((resolve, reject) => {
      let settled = false;
      const onData = (data: Buffer) => {
        buffer += data.toString();
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        if (lines.some((line) => line.trim() === 'SEGUIMIENTO_LISTO')) {
          settle();
        }
      };
      const timeout = setTimeout(() => {
        settle(
          new ServiceUnavailableException(
            'El simulador Python no se conectó a ms_business a tiempo',
          ),
        );
        child.kill();
      }, 15000);
      timeout.unref?.();

      const settle = (error?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (error) {
          child.stdout?.off('data', onData);
          reject(error);
        } else resolve();
      };

      child.stdout?.on('data', onData);
      child.once('error', (error) => {
        child.stdout?.off('data', onData);
        settle(
          new ServiceUnavailableException(
            `No fue posible ejecutar Python: ${error.message}`,
          ),
        );
      });
      child.once('exit', (code, signal) => {
        child.stdout?.off('data', onData);
        if (code === 0) {
          settle(
            new ServiceUnavailableException(
              'El simulador Python terminó antes de conectarse',
            ),
          );
          return;
        }
        settle(
          new ServiceUnavailableException(
            `El simulador Python terminó antes de conectarse (${signal ?? code ?? 'sin código'})`,
          ),
        );
      });
    });

    return { process: child, ready };
  }
}
