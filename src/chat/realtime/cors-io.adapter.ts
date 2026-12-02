import { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { Server, ServerOptions } from 'socket.io';

/**
 * HU-GH-01: el navegador se conecta directamente al WebSocket (el proxy de
 * Next no admite upgrade). Solo el servidor Socket.IO acepta el origen del
 * frontend; la API REST sigue sin CORS.
 */
export class CorsIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly origin: string,
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions): Server {
    return super.createIOServer(port, {
      ...options,
      cors: { origin: this.origin, methods: ['GET', 'POST'] },
    } as ServerOptions);
  }
}
