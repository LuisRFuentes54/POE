import { Injectable } from '@nestjs/common';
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
import { GameStats } from '../game/game.types';

/**
 * CONSUMIDOR DESACOPLADO #1: StatsListener
 *
 * Escucha los eventos de dominio emitidos por GameService mediante @OnEvent
 * y mantiene estadísticas en vivo sin acoplar la lógica de juego con analíticas.
 */
@Injectable()
export class StatsListener {
  private stats: GameStats = this.createEmptyStats();

  getStats(): GameStats {
    return { ...this.stats };
  }

  @OnEvent(BASEBALL_EVENTS.PITCH_THROWN)
  handlePitch(event: PitchThrownEvent): void {
    this.stats.totalDomainEvents += 1;
    this.stats.pitches += 1;
    if (event.type === 'strike') {
      this.stats.strikes += 1;
    } else {
      this.stats.balls += 1;
    }
  }

  @OnEvent(BASEBALL_EVENTS.WALK_AWARDED)
  handleWalk(_event: WalkAwardedEvent): void {
    this.stats.totalDomainEvents += 1;
    this.stats.walks += 1;
  }

  @OnEvent(BASEBALL_EVENTS.HIT_RECORDED)
  handleHit(event: HitRecordedEvent): void {
    this.stats.totalDomainEvents += 1;
    this.stats.hits += 1;
    if (event.hitType === 'homerun') {
      this.stats.homeRuns += 1;
    }
  }

  @OnEvent(BASEBALL_EVENTS.OUT_RECORDED)
  handleOut(event: OutRecordedEvent): void {
    this.stats.totalDomainEvents += 1;
    this.stats.outs += 1;
    if (event.reason === 'strikeout') {
      this.stats.strikeouts += 1;
    }
  }

  @OnEvent(BASEBALL_EVENTS.RUN_SCORED)
  handleRunScored(event: RunScoredEvent): void {
    this.stats.totalDomainEvents += 1;
    this.stats.runsScored += event.runsAdded;
  }

  @OnEvent(BASEBALL_EVENTS.INNING_CHANGED)
  handleInningChanged(_event: InningChangedEvent): void {
    this.stats.totalDomainEvents += 1;
    this.stats.inningChanges += 1;
  }

  @OnEvent(BASEBALL_EVENTS.FAN_REACTION)
  handleFanReaction(_event: FanReactionEvent): void {
    this.stats.totalDomainEvents += 1;
    this.stats.fanReactions += 1;
  }

  @OnEvent(BASEBALL_EVENTS.GAME_RESET)
  handleGameReset(_event: GameResetEvent): void {
    this.stats = this.createEmptyStats();
    this.stats.totalDomainEvents = 1;
  }

  private createEmptyStats(): GameStats {
    return {
      totalDomainEvents: 0,
      pitches: 0,
      strikes: 0,
      balls: 0,
      hits: 0,
      homeRuns: 0,
      walks: 0,
      strikeouts: 0,
      outs: 0,
      runsScored: 0,
      inningChanges: 0,
      fanReactions: 0,
    };
  }
}
