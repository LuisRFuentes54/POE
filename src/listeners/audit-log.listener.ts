import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  BASEBALL_EVENTS,
  FanReactionEvent,
  GameResetEvent,
  HitRecordedEvent,
  InningChangedEvent,
  OutRecordedEvent,
  PitchThrownEvent,
  RunScoredEvent,
  WalkAwardedEvent,
} from '../events/baseball.events';
import { EventLogEntry } from '../game/game.types';

/**
 * CONSUMIDOR DESACOPLADO #2: AuditLogListener
 *
 * Mantiene una bitácora (Event Log) de los últimos eventos ocurridos en el
 * sistema para auditoría y visualización en tiempo real en el cliente.
 */
@Injectable()
export class AuditLogListener {
  private readonly logger = new Logger(AuditLogListener.name);
  private readonly maxEntries = 50;
  private sequence = 0;
  private history: EventLogEntry[] = [];

  getHistory(): EventLogEntry[] {
    return [...this.history];
  }

  @OnEvent(BASEBALL_EVENTS.PITCH_THROWN)
  onPitch(event: PitchThrownEvent): void {
    this.record(BASEBALL_EVENTS.PITCH_THROWN, 'domain', event.description, event);
  }

  @OnEvent(BASEBALL_EVENTS.WALK_AWARDED)
  onWalk(event: WalkAwardedEvent): void {
    this.record(BASEBALL_EVENTS.WALK_AWARDED, 'domain', event.description, event);
  }

  @OnEvent(BASEBALL_EVENTS.HIT_RECORDED)
  onHit(event: HitRecordedEvent): void {
    this.record(BASEBALL_EVENTS.HIT_RECORDED, 'domain', event.description, event);
  }

  @OnEvent(BASEBALL_EVENTS.OUT_RECORDED)
  onOut(event: OutRecordedEvent): void {
    this.record(BASEBALL_EVENTS.OUT_RECORDED, 'domain', event.description, event);
  }

  @OnEvent(BASEBALL_EVENTS.RUN_SCORED)
  onRunScored(event: RunScoredEvent): void {
    this.record(BASEBALL_EVENTS.RUN_SCORED, 'scoring', event.description, event);
  }

  @OnEvent(BASEBALL_EVENTS.INNING_CHANGED)
  onInningChanged(event: InningChangedEvent): void {
    this.record(
      BASEBALL_EVENTS.INNING_CHANGED,
      'domain',
      event.description,
      event,
    );
  }

  @OnEvent(BASEBALL_EVENTS.GAME_RESET)
  onGameReset(event: GameResetEvent): void {
    this.history = [];
    this.record(BASEBALL_EVENTS.GAME_RESET, 'system', event.description, event);
  }

  @OnEvent(BASEBALL_EVENTS.FAN_REACTION)
  onFanReaction(event: FanReactionEvent): void {
    this.record(
      BASEBALL_EVENTS.FAN_REACTION,
      'fan',
      `${event.emoji} ${event.fanName}: ${event.message}`,
      event,
    );
  }

  private record(
    eventName: string,
    category: EventLogEntry['category'],
    description: string,
    payload: unknown,
  ): void {
    this.sequence += 1;
    const entry: EventLogEntry = {
      id: this.sequence,
      eventName,
      category,
      description,
      payload,
      timestamp: new Date().toISOString(),
    };

    this.history.unshift(entry);
    if (this.history.length > this.maxEntries) {
      this.history.pop();
    }

    this.logger.log(`[${eventName}] ${description}`);
  }
}
