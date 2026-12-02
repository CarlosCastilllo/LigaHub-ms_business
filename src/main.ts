import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { CorsIoAdapter } from './chat/realtime/cors-io.adapter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  // HU-GH-01: el WebSocket del chat solo acepta el origen del frontend.
  const frontendOrigin =
    app.get(ConfigService).get<string>('FRONTEND_ORIGIN') ?? 'http://localhost:3000';
  app.useWebSocketAdapter(new CorsIoAdapter(app, frontendOrigin));
  await app.listen(process.env.PORT ?? 3030);
}
void bootstrap();
