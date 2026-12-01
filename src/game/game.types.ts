import { InningHalf, TeamSide } from '../events/baseball.events';

export interface TeamInfo {
  code: string;
  name: string;
  runs: number;
  hits: number;
  lineup: string[];
  lineupIndex: number;
  pitcher: string;
}

export interface BasesState {
  first: string | null;
  second: string | null;
  third: string | null;
}

export interface GameState {
  teams: {
    away: TeamInfo;
    home: TeamInfo;
  };
  inning: number;
  half: InningHalf;
  battingTeam: TeamSide;
  balls: number;
  strikes: number;
  outs: number;
  bases: BasesState;
  currentBatter: string;
  currentPitcher: string;
  lastPlay: string;
  autoSimulationActive: boolean;
}

export interface GameStats {
  totalDomainEvents: number;
  pitches: number;
  strikes: number;
  balls: number;
  hits: number;
  homeRuns: number;
  walks: number;
  strikeouts: number;
  outs: number;
  runsScored: number;
  inningChanges: number;
  fanReactions: number;
}

export interface EventLogEntry {
  id: number;
  eventName: string;
  category: 'domain' | 'scoring' | 'fan' | 'system';
  description: string;
  payload: unknown;
  timestamp: string;
}
