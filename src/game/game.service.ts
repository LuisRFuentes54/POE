import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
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
  TeamSide,
  WalkAwardedEvent,
} from '../events/baseball.events';
import { GameState } from './game.types';

/**
 * GameService actúa como PRODUCTOR de eventos de dominio.
 *
 * Observa que este servicio NO conoce ni a Socket.IO, ni a StatsListener,
 * ni a AuditLogListener. Solo actualiza el estado del partido y emite eventos
 * al bus interno (EventEmitter2). Cualquier servicio interesado reacciona
 * de forma desacoplada.
 */
@Injectable()
export class GameService implements OnModuleDestroy {
  private state: GameState;
  private simulationTimer: NodeJS.Timeout | null = null;

  constructor(private readonly eventEmitter: EventEmitter2) {
    this.state = this.createInitialState();
  }

  onModuleDestroy(): void {
    this.stopSimulation();
  }

  getState(): GameState {
    return {
      ...this.state,
      teams: {
        away: { ...this.state.teams.away },
        home: { ...this.state.teams.home },
      },
      bases: { ...this.state.bases },
    };
  }

  /**
   * Procesa un lanzamiento (Strike o Bola) y dispara eventos encadenados
   * si se alcanzan 3 strikes (Ponche -> Out) o 4 bolas (Base por bolas).
   */
  throwPitch(type: PitchType): void {
    const batter = this.state.currentBatter;
    const pitcher = this.state.currentPitcher;

    if (type === 'strike') {
      this.state.strikes += 1;
    } else {
      this.state.balls += 1;
    }

    const label = type === 'strike' ? 'Strike' : 'Bola';
    const description = `${pitcher} lanza ${label} a ${batter} (Conteo ${this.state.balls}-${this.state.strikes})`;
    this.state.lastPlay = description;

    const pitchEvent: PitchThrownEvent = {
      type,
      batter,
      pitcher,
      balls: this.state.balls,
      strikes: this.state.strikes,
      description,
      timestamp: new Date().toISOString(),
    };
    this.eventEmitter.emit(BASEBALL_EVENTS.PITCH_THROWN, pitchEvent);

    // Reglas reactivas en cascada: 3 strikes => Ponche (Out)
    if (this.state.strikes >= 3) {
      this.recordOut('strikeout');
      return;
    }

    // 4 bolas => Base por bolas (Walk)
    if (this.state.balls >= 4) {
      this.awardWalk();
    }
  }

  /**
   * Registra un batazo imparable (Sencillo, Doble, Triple o Home Run).
   * Si anotan corredores, emite el evento derivado `baseball.run.scored`.
   */
  recordHit(hitType: HitType): void {
    const batter = this.state.currentBatter;
    const side = this.state.battingTeam;
    const team = this.state.teams[side];
    team.hits += 1;

    const basesToAdvance: Record<HitType, number> = {
      single: 1,
      double: 2,
      triple: 3,
      homerun: 4,
    };

    const hitLabels: Record<HitType, string> = {
      single: 'Sencillo',
      double: 'Doble',
      triple: 'Triple',
      homerun: 'HOME RUN',
    };

    const runsAdded = this.advanceRunners(basesToAdvance[hitType], batter);
    const description =
      hitType === 'homerun'
        ? `¡${batter} conecta un JONRÓN descomunal! (${runsAdded} ${runsAdded === 1 ? 'carrera' : 'carreras'})`
        : `${batter} conecta ${hitLabels[hitType]} al jardín${runsAdded > 0 ? ` y remolca ${runsAdded}` : ''}`;

    this.state.lastPlay = description;

    const hitEvent: HitRecordedEvent = {
      hitType,
      batter,
      team: side,
      runsScored: runsAdded,
      description,
      timestamp: new Date().toISOString(),
    };
    this.eventEmitter.emit(BASEBALL_EVENTS.HIT_RECORDED, hitEvent);

    if (runsAdded > 0) {
      this.emitRunScored(side, runsAdded, batter, hitLabels[hitType]);
    }

    this.advanceToNextBatter();
  }

  /**
   * Registra un out. Si el equipo llega a 3 outs, dispara automáticamente
   * el evento `baseball.inning.changed`.
   */
  recordOut(reason: OutReason = 'groundout'): void {
    const batter = this.state.currentBatter;
    const side = this.state.battingTeam;
    this.state.outs += 1;

    const reasonLabels: Record<OutReason, string> = {
      strikeout: 'se poncha tirándole',
      groundout: 'falla con rodado al cuadro',
      flyout: 'eleva elevado capturado en los jardines',
    };

    const description = `${batter} ${reasonLabels[reason]} — Out #${this.state.outs}`;
    this.state.lastPlay = description;

    const outEvent: OutRecordedEvent = {
      reason,
      batter,
      outs: this.state.outs,
      team: side,
      description,
      timestamp: new Date().toISOString(),
    };
    this.eventEmitter.emit(BASEBALL_EVENTS.OUT_RECORDED, outEvent);

    this.advanceToNextBatter();

    // Cascada de eventos: 3 outs => Cambio de entrada
    if (this.state.outs >= 3) {
      this.changeInning();
    }
  }

  /**
   * Reinicia el marcador y emite el evento `baseball.game.reset`.
   */
  resetGame(): void {
    const wasSimulating = this.state.autoSimulationActive;
    this.state = this.createInitialState();
    this.state.autoSimulationActive = wasSimulating;

    const event: GameResetEvent = {
      description: 'Se reinició el partido: ¡Play Ball en la 1ra entrada!',
      timestamp: new Date().toISOString(),
    };
    this.eventEmitter.emit(BASEBALL_EVENTS.GAME_RESET, event);
  }

  /**
   * Emite una reacción o comentario de un fanático conectado.
   */
  publishFanReaction(
    socketId: string,
    fanName: string,
    emoji: string,
    message: string,
  ): void {
    const event: FanReactionEvent = {
      socketId,
      fanName: fanName.trim() || 'Fanático',
      emoji: emoji || '⚾',
      message: message.trim() || '¡Vamos equipo!',
      timestamp: new Date().toISOString(),
    };
    this.eventEmitter.emit(BASEBALL_EVENTS.FAN_REACTION, event);
  }

  /**
   * Activa o detiene un simulador automático que genera eventos periódicos
   * cada 4.5 segundos para observar el flujo reactivo con calma.
   */
  toggleSimulation(): boolean {
    if (this.simulationTimer) {
      this.stopSimulation();
      return false;
    }

    this.state.autoSimulationActive = true;
    this.simulationTimer = setInterval(() => {
      this.triggerRandomPlay();
    }, 4500);

    return true;
  }

  stopSimulation(): void {
    if (this.simulationTimer) {
      clearInterval(this.simulationTimer);
      this.simulationTimer = null;
    }
    this.state.autoSimulationActive = false;
  }

  private triggerRandomPlay(): void {
    const roll = Math.random();
    if (roll < 0.28) {
      this.throwPitch('strike');
    } else if (roll < 0.5) {
      this.throwPitch('ball');
    } else if (roll < 0.68) {
      this.recordOut(Math.random() < 0.5 ? 'groundout' : 'flyout');
    } else if (roll < 0.84) {
      this.recordHit('single');
    } else if (roll < 0.93) {
      this.recordHit('double');
    } else {
      this.recordHit('homerun');
    }
  }

  private awardWalk(): void {
    const batter = this.state.currentBatter;
    const side = this.state.battingTeam;
    let runsAdded = 0;

    // Solo avanzan los corredores forzados en base por bolas
    if (this.state.bases.first && this.state.bases.second && this.state.bases.third) {
      runsAdded = 1;
    }
    if (this.state.bases.first && this.state.bases.second) {
      this.state.bases.third = this.state.bases.second;
    }
    if (this.state.bases.first) {
      this.state.bases.second = this.state.bases.first;
    }
    this.state.bases.first = batter;

    const description = `Base por bolas para ${batter}${runsAdded > 0 ? ' (¡entra carrera forzada!)' : ''}`;
    this.state.lastPlay = description;

    const walkEvent: WalkAwardedEvent = {
      batter,
      team: side,
      description,
      timestamp: new Date().toISOString(),
    };
    this.eventEmitter.emit(BASEBALL_EVENTS.WALK_AWARDED, walkEvent);

    if (runsAdded > 0) {
      this.emitRunScored(side, runsAdded, batter, 'Base por bolas con bases llenas');
    }

    this.advanceToNextBatter();
  }

  private advanceRunners(bases: number, batter: string): number {
    let scored = 0;
    const { first, second, third } = this.state.bases;

    if (bases === 4) {
      // Home Run: anotan todos los corredores + el bateador
      scored = 1 + (first ? 1 : 0) + (second ? 1 : 0) + (third ? 1 : 0);
      this.state.bases = { first: null, second: null, third: null };
      return scored;
    }

    // Creamos un arreglo de 3 posiciones [1ra, 2da, 3ra] y desplazamos
    const occupied = [first, second, third];
    const nextBases: [string | null, string | null, string | null] = [
      null,
      null,
      null,
    ];

    for (let i = 2; i >= 0; i--) {
      const runner = occupied[i];
      if (!runner) continue;
      const targetIndex = i + bases;
      if (targetIndex >= 3) {
        scored += 1;
      } else {
        nextBases[targetIndex] = runner;
      }
    }

    // Colocamos al bateador en la base correspondiente
    nextBases[bases - 1] = batter;

    this.state.bases = {
      first: nextBases[0],
      second: nextBases[1],
      third: nextBases[2],
    };

    return scored;
  }

  private emitRunScored(
    side: TeamSide,
    runsAdded: number,
    batter: string,
    reason: string,
  ): void {
    const team = this.state.teams[side];
    team.runs += runsAdded;

    const event: RunScoredEvent = {
      team: side,
      teamCode: team.code,
      teamName: team.name,
      runsAdded,
      score: {
        away: this.state.teams.away.runs,
        home: this.state.teams.home.runs,
      },
      batter,
      reason,
      description: `¡CARRERA para ${team.name}! (+${runsAdded}) por ${reason} de ${batter} — Marcador: ${this.state.teams.away.code} ${this.state.teams.away.runs} - ${this.state.teams.home.runs} ${this.state.teams.home.code}`,
      timestamp: new Date().toISOString(),
    };
    this.eventEmitter.emit(BASEBALL_EVENTS.RUN_SCORED, event);
  }

  private changeInning(): void {
    this.state.outs = 0;
    this.state.balls = 0;
    this.state.strikes = 0;
    this.state.bases = { first: null, second: null, third: null };

    if (this.state.half === 'top') {
      this.state.half = 'bottom';
      this.state.battingTeam = 'home';
    } else {
      this.state.half = 'top';
      this.state.inning += 1;
      this.state.battingTeam = 'away';
    }

    this.syncCurrentMatchup();
    const battingTeam = this.state.teams[this.state.battingTeam];
    const halfLabel = this.state.half === 'top' ? 'Alta' : 'Baja';
    const description = `Cambio de entrada: ${halfLabel} del ${this.state.inning}º inning — Al bate ${battingTeam.name}`;
    this.state.lastPlay = description;

    const event: InningChangedEvent = {
      inning: this.state.inning,
      half: this.state.half,
      battingTeam: this.state.battingTeam,
      battingTeamName: battingTeam.name,
      description,
      timestamp: new Date().toISOString(),
    };
    this.eventEmitter.emit(BASEBALL_EVENTS.INNING_CHANGED, event);
  }

  private advanceToNextBatter(): void {
    this.state.balls = 0;
    this.state.strikes = 0;
    const team = this.state.teams[this.state.battingTeam];
    team.lineupIndex = (team.lineupIndex + 1) % team.lineup.length;
    this.syncCurrentMatchup();
  }

  private syncCurrentMatchup(): void {
    const battingSide = this.state.battingTeam;
    const pitchingSide: TeamSide = battingSide === 'away' ? 'home' : 'away';
    const battingTeam = this.state.teams[battingSide];
    const pitchingTeam = this.state.teams[pitchingSide];

    this.state.currentBatter = battingTeam.lineup[battingTeam.lineupIndex];
    this.state.currentPitcher = pitchingTeam.pitcher;
  }

  private createInitialState(): GameState {
    const awayLineup = [
      'F. Lindor',
      'J. Soto',
      'P. Alonso',
      'B. Nimmo',
      'M. Vientos',
    ];
    const homeLineup = [
      'R. Acuña Jr.',
      'O. Albies',
      'A. Riley',
      'M. Olson',
      'M. Ozuna',
    ];

    return {
      teams: {
        away: {
          code: 'NYM',
          name: 'Mets',
          runs: 0,
          hits: 0,
          lineup: awayLineup,
          lineupIndex: 0,
          pitcher: 'S. Manaea',
        },
        home: {
          code: 'ATL',
          name: 'Braves',
          runs: 0,
          hits: 0,
          lineup: homeLineup,
          lineupIndex: 0,
          pitcher: 'C. Sale',
        },
      },
      inning: 1,
      half: 'top',
      battingTeam: 'away',
      balls: 0,
      strikes: 0,
      outs: 0,
      bases: { first: null, second: null, third: null },
      currentBatter: awayLineup[0],
      currentPitcher: 'C. Sale',
      lastPlay: '¡Play Ball! Listos para iniciar el encuentro.',
      autoSimulationActive: false,
    };
  }
}
