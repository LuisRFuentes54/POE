import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Sirve el archivo HTML estático (public/index.html) desde la raíz "/"
  app.useStaticAssets(join(__dirname, '..', 'public'));

  const port = process.env.PORT ?? 3000;
  await app.listen(port);

  logger.log(`⚾ Servidor MLB Event-Driven escuchando en http://localhost:${port}`);
  logger.log(`🔌 Socket.IO disponible en ws://localhost:${port}`);
}

bootstrap();
