/**
 * Catálogo central de nombres de eventos de dominio (Event Bus interno).
 *
 * Usar constantes evita errores de escritura y documenta claramente el contrato
 * entre Productores (GameService) y Consumidores (Listeners y WebSocket Gateway).
 */
export const BASEBALL_EVENTS = {
  PITCH_THROWN: 'baseball.pitch.thrown',
  WALK_AWARDED: 'baseball.walk.awarded',
  HIT_RECORDED: 'baseball.hit.recorded',
  OUT_RECORDED: 'baseball.out.recorded',
  RUN_SCORED: 'baseball.run.scored',
  INNING_CHANGED: 'baseball.inning.changed',
  GAME_RESET: 'baseball.game.reset',
  FAN_REACTION: 'fan.reaction.sent',
} as const;

export type BaseballEventName =
  (typeof BASEBALL_EVENTS)[keyof typeof BASEBALL_EVENTS];

export type TeamSide = 'away' | 'home';
export type InningHalf = 'top' | 'bottom';
export type PitchType = 'strike' | 'ball';
export type HitType = 'single' | 'double' | 'triple' | 'homerun';
export type OutReason = 'strikeout' | 'groundout' | 'flyout';

export interface PitchThrownEvent {
  type: PitchType;
  batter: string;
  pitcher: string;
  balls: number;
  strikes: number;
  description: string;
  timestamp: string;
}

export interface WalkAwardedEvent {
  batter: string;
  team: TeamSide;
  description: string;
  timestamp: string;
}

export interface HitRecordedEvent {
  hitType: HitType;
  batter: string;
  team: TeamSide;
  runsScored: number;
  description: string;
  timestamp: string;
}

export interface OutRecordedEvent {
  reason: OutReason;
  batter: string;
  outs: number;
  team: TeamSide;
  description: string;
  timestamp: string;
}

export interface RunScoredEvent {
  team: TeamSide;
  teamCode: string;
  teamName: string;
  runsAdded: number;
  score: { away: number; home: number };
  batter: string;
  reason: string;
  description: string;
  timestamp: string;
}

export interface InningChangedEvent {
  inning: number;
  half: InningHalf;
  battingTeam: TeamSide;
  battingTeamName: string;
  description: string;
  timestamp: string;
}

export interface GameResetEvent {
  description: string;
  timestamp: string;
}

export interface FanReactionEvent {
  socketId: string;
  fanName: string;
  emoji: string;
  message: string;
  timestamp: string;
}
