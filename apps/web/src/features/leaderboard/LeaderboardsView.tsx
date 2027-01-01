import React, { useCallback, useEffect, useState } from 'react';
import type { LeaderboardEntry } from '@chess-arena/shared';
import { apiRequest } from '../../lib/api';
import { usePresenceStore } from '../online/presenceStore';

export const LeaderboardsView: React.FC = () => {
  const { statsVersion } = usePresenceStore();
  const [players, setPlayers] = useState<LeaderboardEntry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLeaderboard = useCallback(async () => {
    setError(null);
    if (players.length === 0) setIsLoading(true);
    try {
      const data = await apiRequest<{ players: LeaderboardEntry[] }>('/api/leaderboard?limit=50');
      setPlayers(data.players);
    } catch (err: any) {
      setError(err?.message || 'Unable to load leaderboard from backend.');
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadLeaderboard();
  }, [loadLeaderboard, statsVersion]);

  return (
    <div className="flex flex-col w-full max-w-[1400px] mx-auto pb-space-xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-space-md mb-space-lg">
        <div className="flex flex-col space-y-1">
          <div className="flex items-center gap-space-sm">
            <span className="px-2 py-0.5 rounded text-gold-light bg-surface-card font-label-notation text-[11px] tracking-widest uppercase font-semibold border border-border-subtle">
              Live Database Rankings
            </span>
            <span className="text-outline font-label-notation text-body-sm">•</span>
            <span className="font-label-notation text-[11px] text-secondary">
              {players.length} Registered {players.length === 1 ? 'Player' : 'Players'}
            </span>
          </div>
          <h1 className="font-headline-lg text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            Arena Leaderboards
          </h1>
          <p className="font-body-md text-sm text-on-surface-variant max-w-2xl">
            Actual registered players ranked by live database ratings and recorded game performance.
          </p>
        </div>

        <button
          type="button"
          onClick={loadLeaderboard}
          className="px-3 py-2 rounded-xl bg-surface-card hover:bg-surface-elevated text-on-surface-variant text-xs font-label-notation border border-border-subtle flex items-center gap-1.5 self-start sm:self-auto"
        >
          <span className="material-symbols-outlined text-[16px]">refresh</span>
          Refresh
        </button>
      </div>

      {error && (
        <div className="mb-space-md p-space-md rounded-xl bg-error-container/25 border border-error/40 text-error flex items-center justify-between gap-3">
          <span className="text-xs font-label-notation">{error}</span>
          <button
            type="button"
            onClick={loadLeaderboard}
            className="px-3 py-1 rounded bg-error-container/40 text-on-error-container text-xs font-label-notation font-semibold border border-error/40"
          >
            Retry
          </button>
        </div>
      )}

      <div className="bg-surface-card rounded-2xl shadow-2xl border border-border-subtle overflow-hidden">
        {isLoading ? (
          <div className="p-10 text-center text-xs font-label-notation text-outline">
            Loading leaderboard...
          </div>
        ) : players.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <span className="material-symbols-outlined text-[36px] text-outline">leaderboard</span>
            <h3 className="font-title-md text-sm font-bold text-on-surface">
              No registered players yet
            </h3>
            <p className="font-body-sm text-xs text-outline">
              Create an account and complete games to appear on the real leaderboard.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-body-md text-sm">
              <thead>
                <tr className="bg-surface-elevated/70 border-b border-border-subtle font-label-notation text-xs text-outline uppercase tracking-wider">
                  <th className="py-3 px-4 text-center">Rank</th>
                  <th className="py-3 px-4">Player</th>
                  <th className="py-3 px-4">Country</th>
                  <th className="py-3 px-4 text-right">Blitz</th>
                  <th className="py-3 px-4 text-right">Rapid</th>
                  <th className="py-3 px-4 text-right">Games</th>
                  <th className="py-3 px-4 text-right">Win Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/50">
                {players.map((player) => (
                  <tr
                    key={player.userId}
                    className="hover:bg-surface-elevated/50 transition-colors text-on-surface"
                  >
                    <td className="py-3 px-4 text-center font-label-notation font-bold">
                      <span className={player.rank <= 3 ? 'text-gold-light' : 'text-outline'}>
                        #{player.rank}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        {player.title && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-label-notation font-bold uppercase bg-primary/10 text-primary">
                            {player.title}
                          </span>
                        )}
                        <span className="font-semibold text-on-surface">{player.displayName}</span>
                        <span className="font-label-notation text-xs text-outline">
                          @{player.username}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-label-notation text-xs text-outline">
                      {player.country || '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-clock-display font-bold text-secondary">
                      {player.blitzRating}
                    </td>
                    <td className="py-3 px-4 text-right font-clock-display font-bold text-on-surface">
                      {player.rapidRating}
                    </td>
                    <td className="py-3 px-4 text-right font-label-notation text-on-surface-variant">
                      {player.gamesPlayed}
                    </td>
                    <td className="py-3 px-4 text-right font-label-notation text-mint-bright font-bold">
                      {player.winRate !== null ? `${player.winRate}%` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
