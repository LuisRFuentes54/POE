import { Module } from '@nestjs/common';
import { AuditLogListener } from '../listeners/audit-log.listener';
import { StatsListener } from '../listeners/stats.listener';
import { GameGateway } from './game.gateway';
import { GameService } from './game.service';

@Module({
  providers: [
    GameService,
    // Registramos primero los listeners internos para que procesen
    // estadísticas y bitácora antes de que GameGateway emita el estado a los clientes.
    StatsListener,
    AuditLogListener,
    GameGateway,
  ],
})
export class GameModule {}
