import { Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import {
  BASEBALL_EVENTS,
  FanReactionEvent,
  GameResetEvent,
  HitRecordedEvent,
  HitType,
  InningChangedEvent,
  OutReason,
  OutRecordedEvent,
  PitchThrownEvent,
  PitchType,
  RunScoredEvent,
  WalkAwardedEvent,
} from '../events/baseball.events';
import { AuditLogListener } from '../listeners/audit-log.listener';
import { StatsListener } from '../listeners/stats.listener';
import { GameService } from './game.service';

export type SubscriptionChannel = 'all' | 'scoring';

const ROOM_ALL = 'channel:all';
const ROOM_SCORING = 'channel:scoring';

/**
 * GameGateway conecta el mundo WebSocket (Socket.IO) con el Bus de Eventos interno.
 *
 * - Entrada (Cliente -> Servidor): recibe mensajes mediante @SubscribeMessage
 *   y delega la acción a GameService.
 * - Salida (Servidor -> Clientes): escucha los eventos de dominio mediante @OnEvent
 *   y los difunde en tiempo real a las salas (rooms) suscritas.
 */
@WebSocketGateway({
  cors: {
    origin: '*',
  },
})
export class GameGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(GameGateway.name);

  constructor(
    private readonly gameService: GameService,
    private readonly statsListener: StatsListener,
    private readonly auditLogListener: AuditLogListener,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    // Por defecto cada cliente entra a la sala de todos los eventos
    await client.join(ROOM_ALL);
    this.logger.log(`Cliente conectado: ${client.id}`);

    // Enviamos el estado inicial, estadísticas e historial solo al cliente que recién llega
    client.emit('state:init', {
      socketId: client.id,
      channel: 'all' as SubscriptionChannel,
      gameState: this.gameService.getState(),
      stats: this.statsListener.getStats(),
      history: this.auditLogListener.getHistory(),
    });

    this.broadcastSpectatorCount();
  }

  handleDisconnect(client: Socket): void {
    this.logger.log(`Cliente desconectado: ${client.id}`);
    this.broadcastSpectatorCount();
  }

  // =========================================================================
  // EVENTOS ENTRANTES (Cliente -> Servidor vía Socket.IO)
  // =========================================================================

  @SubscribeMessage('play:pitch')
  handlePitchEvent(@MessageBody() data: { type?: PitchType }): void {
    const pitchType: PitchType = data?.type === 'ball' ? 'ball' : 'strike';
    this.gameService.throwPitch(pitchType);
  }

  @SubscribeMessage('play:hit')
  handleHitEvent(@MessageBody() data: { hitType?: HitType }): void {
    const allowed: HitType[] = ['single', 'double', 'triple', 'homerun'];
    const hitType: HitType =
      data?.hitType && allowed.includes(data.hitType) ? data.hitType : 'single';
    this.gameService.recordHit(hitType);
  }

  @SubscribeMessage('play:out')
  handleOutEvent(@MessageBody() data: { reason?: OutReason }): void {
    const allowed: OutReason[] = ['strikeout', 'groundout', 'flyout'];
    const reason: OutReason =
      data?.reason && allowed.includes(data.reason) ? data.reason : 'groundout';
    this.gameService.recordOut(reason);
  }

  @SubscribeMessage('game:reset')
  handleResetEvent(): void {
    this.gameService.resetGame();
  }

  @SubscribeMessage('game:simulate-toggle')
  handleToggleSimulation(): void {
    const active = this.gameService.toggleSimulation();
    this.server.emit('simulation:status', { active });
    this.broadcastStateSync();
  }

  @SubscribeMessage('fan:reaction')
  handleFanReaction(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { fanName?: string; emoji?: string; message?: string },
  ): void {
    this.gameService.publishFanReaction(
      client.id,
      data?.fanName ?? 'Fanático',
      data?.emoji ?? '⚾',
      data?.message ?? '',
    );
  }

  /**
   * Permite cambiar la suscripción del cliente entre salas (Pub-Sub selectivo):
   * - 'all': recibe todos los eventos jugada a jugada.
   * - 'scoring': recibe solo eventos donde se anotan carreras.
   */
  @SubscribeMessage('channel:subscribe')
  async handleChannelSubscribe(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { channel?: SubscriptionChannel },
  ): Promise<void> {
    const channel: SubscriptionChannel =
      data?.channel === 'scoring' ? 'scoring' : 'all';

    await client.leave(ROOM_ALL);
    await client.leave(ROOM_SCORING);
    await client.join(channel === 'scoring' ? ROOM_SCORING : ROOM_ALL);

    client.emit('channel:changed', {
      channel,
      description:
        channel === 'scoring'
          ? 'Suscrito solo al canal de CARRERAS (channel:scoring)'
          : 'Suscrito a TODOS los eventos del partido (channel:all)',
    });
  }

  // =========================================================================
  // LISTENERS DE EVENTOS DE DOMINIO (Event Bus interno -> Broadcast WebSocket)
  // =========================================================================

  @OnEvent(BASEBALL_EVENTS.PITCH_THROWN)
  onPitchThrown(event: PitchThrownEvent): void {
    this.emitDomainEvent(
      BASEBALL_EVENTS.PITCH_THROWN,
      'domain',
      event.description,
      event,
      ROOM_ALL,
    );
    this.broadcastStateSync();
  }

  @OnEvent(BASEBALL_EVENTS.WALK_AWARDED)
  onWalkAwarded(event: WalkAwardedEvent): void {
    this.emitDomainEvent(
      BASEBALL_EVENTS.WALK_AWARDED,
      'domain',
      event.description,
      event,
      ROOM_ALL,
    );
    this.broadcastStateSync();
  }

  @OnEvent(BASEBALL_EVENTS.HIT_RECORDED)
  onHitRecorded(event: HitRecordedEvent): void {
    this.emitDomainEvent(
      BASEBALL_EVENTS.HIT_RECORDED,
      'domain',
      event.description,
      event,
      ROOM_ALL,
    );
    this.broadcastStateSync();
  }

  @OnEvent(BASEBALL_EVENTS.OUT_RECORDED)
  onOutRecorded(event: OutRecordedEvent): void {
    this.emitDomainEvent(
      BASEBALL_EVENTS.OUT_RECORDED,
      'domain',
      event.description,
      event,
      ROOM_ALL,
    );
    this.broadcastStateSync();
  }

  @OnEvent(BASEBALL_EVENTS.RUN_SCORED)
  onRunScored(event: RunScoredEvent): void {
    // Las carreras se envían tanto a quienes escuchan todo como a la sala exclusiva de carreras
    const envelope = {
      eventName: BASEBALL_EVENTS.RUN_SCORED,
      category: 'scoring',
      description: event.description,
      payload: event,
      timestamp: event.timestamp,
    };
    this.server.to([ROOM_ALL, ROOM_SCORING]).emit('event:domain', envelope);
    this.server.to([ROOM_ALL, ROOM_SCORING]).emit('event:scoring-alert', event);
    this.broadcastStateSync();
  }

  @OnEvent(BASEBALL_EVENTS.INNING_CHANGED)
  onInningChanged(event: InningChangedEvent): void {
    this.emitDomainEvent(
      BASEBALL_EVENTS.INNING_CHANGED,
      'domain',
      event.description,
      event,
      ROOM_ALL,
    );
    this.broadcastStateSync();
  }

  @OnEvent(BASEBALL_EVENTS.GAME_RESET)
  onGameReset(event: GameResetEvent): void {
    this.server.emit('event:domain', {
      eventName: BASEBALL_EVENTS.GAME_RESET,
      category: 'system',
      description: event.description,
      payload: event,
      timestamp: event.timestamp,
    });
    this.broadcastStateSync();
  }

  @OnEvent(BASEBALL_EVENTS.FAN_REACTION)
  onFanReaction(event: FanReactionEvent): void {
    this.server.emit('fan:reaction', event);
    this.emitDomainEvent(
      BASEBALL_EVENTS.FAN_REACTION,
      'fan',
      `${event.emoji} ${event.fanName}: ${event.message}`,
      event,
      ROOM_ALL,
    );
    this.broadcastStateSync();
  }

  private emitDomainEvent(
    eventName: string,
    category: 'domain' | 'scoring' | 'fan' | 'system',
    description: string,
    payload: unknown,
    room: string,
  ): void {
    this.server.to(room).emit('event:domain', {
      eventName,
      category,
      description,
      payload,
      timestamp: new Date().toISOString(),
    });
  }

  private broadcastStateSync(): void {
    if (!this.server) return;
    this.server.emit('state:sync', {
      gameState: this.gameService.getState(),
      stats: this.statsListener.getStats(),
    });
  }

  private broadcastSpectatorCount(): void {
    if (!this.server) return;
    const count = this.server.sockets.sockets.size;
    this.server.emit('spectators:count', { count });
  }
}
