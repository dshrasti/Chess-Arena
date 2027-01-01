export type Color = 'w' | 'b';
export type PieceSymbol = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export type RatingCategory = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'puzzle';

export type GameMode = 'local_pvp' | 'local_engine' | 'online' | 'analysis' | 'practice';

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

export type TerminationReason =
  | 'checkmate'
  | 'resignation'
  | 'timeout'
  | 'stalemate'
  | 'repetition'
  | 'fifty-move'
  | 'insufficient-material'
  | 'timeout-vs-insufficient-material'
  | 'agreement'
  | 'abandonment';

export type DrawReason =
  | 'stalemate'
  | 'threefold_repetition'
  | 'fifty_move'
  | 'insufficient_material'
  | 'agreement';

export interface TimeControlConfig {
  name: string;
  category: RatingCategory;
  baseSeconds: number;
  incrementSeconds: number;
  delaySeconds?: number;
}

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  country?: string;
  bio?: string;
  rating: Record<RatingCategory, number>;
  ratingDeviation: Record<RatingCategory, number>;
  isProvisional: Record<RatingCategory, boolean>;
  createdAt: string;
}

export type MoveQuality =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'miss'
  | 'blunder';

export interface MoveAnnotation {
  ply: number;
  comment?: string;
  nag?: string;
  quality?: MoveQuality;
  arrows?: Array<{ from: string; to: string; color: string }>;
  squares?: Array<{ square: string; color: string }>;
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  tier: 'bronze' | 'silver' | 'gold' | 'platinum';
  icon: string;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  title: string | null;
  country: string | null;
  bio: string | null;
  blitzRating: number;
  rapidRating: number;
  bulletRating: number;
  classicalRating: number;
  puzzleRating: number;
  puzzleStreak: number;
  createdAt: string;
}

export interface AuthSessionResponse {
  token: string;
  user: PublicUser;
}

export interface ArenaStats {
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  whiteWins: number;
  blackWins: number;
  onlineUsers: number;
  registeredUsers: number;
  activeTournaments: number;
  openTournaments: number;
  scope: 'global' | 'player';
  playerStats: PlayerStats | null;
  timestamp: string;
}

export interface PlayerStats {
  userId: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  favoriteOpening: {
    eco: string;
    name: string;
    games: number;
    wins: number;
    winRate: number;
  } | null;
  tournamentWins: number;
  tournamentsPlayed: number;
}

export interface RecordedGame {
  id: string;
  whiteUserId: string | null;
  blackUserId: string | null;
  whiteName: string;
  blackName: string;
  timeControl: string;
  category: 'bullet' | 'blitz' | 'rapid' | 'classical';
  mode: 'local_pvp' | 'local_engine' | 'online';
  result: '1-0' | '0-1' | '1/2-1/2';
  termination: string;
  pgn: string;
  openingEco: string | null;
  openingName: string | null;
  winnerUserId: string | null;
  playedByUserId: string | null;
  playerColor: 'w' | 'b' | null;
  moveCount: number;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  title: string | null;
  country: string | null;
  blitzRating: number;
  rapidRating: number;
  bulletRating: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number | null;
}

export type TournamentFormat = 'single_elimination' | 'round_robin' | 'swiss' | 'arena';
export type TournamentStatus = 'upcoming' | 'registering' | 'live' | 'completed' | 'cancelled';

export interface TournamentSummary {
  id: string;
  title: string;
  description: string;
  format: TournamentFormat;
  timeControl: string;
  prizePool: string;
  maxParticipants: number;
  participantCount: number;
  registrationDeadline: string;
  startsAt: string;
  status: TournamentStatus;
  createdBy: string;
  creatorUsername: string;
  creatorDisplayName: string;
  currentRound: number;
  isRegistered: boolean;
  isRegistrationOpen: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TournamentParticipant {
  id: string;
  tournamentId: string;
  userId: string;
  username: string;
  displayName: string;
  title: string | null;
  blitzRating: number;
  rapidRating: number;
  seed: number | null;
  registeredAt: string;
}

export interface TournamentMatch {
  id: string;
  tournamentId: string;
  round: number;
  matchNumber: number;
  whiteUserId: string | null;
  whiteName: string | null;
  blackUserId: string | null;
  blackName: string | null;
  winnerUserId: string | null;
  winnerName: string | null;
  result: '1-0' | '0-1' | '1/2-1/2' | 'bye' | null;
  status: 'pending' | 'live' | 'completed' | 'bye';
  nextMatchId: string | null;
  completedAt: string | null;
}

export interface TournamentStanding {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  title: string | null;
  points: number;
  gamesPlayed: number;
  wins: number;
  draws: number;
  losses: number;
  byes: number;
}

export interface TournamentDetail extends TournamentSummary {
  participants: TournamentParticipant[];
  matches: TournamentMatch[];
  standings: TournamentStanding[];
}

