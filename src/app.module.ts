import { Module } from '@nestjs/common';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { GameModule } from './game/game.module';

@Module({
  imports: [
    // Habilita el Bus de Eventos interno de NestJS (basado en EventEmitter2)
    EventEmitterModule.forRoot({
      wildcard: true,
      delimiter: '.',
    }),
    GameModule,
  ],
})
export class AppModule {}
