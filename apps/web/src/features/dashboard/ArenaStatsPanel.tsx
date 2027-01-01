import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ArenaStats } from '@chess-arena/shared';
import { apiRequest } from '../../lib/api';
import { useAuthStore } from '../auth/authStore';
import { usePresenceStore } from '../online/presenceStore';

export const ArenaStatsPanel: React.FC = () => {
  const { user, openAuthModal } = useAuthStore();
  const { onlineCount, isConnected, statsVersion } = usePresenceStore();

  const [stats, setStats] = useState<ArenaStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);

  const loadStats = useCallback(async () => {
    setError(null);
    if (!hasLoadedRef.current) setIsLoading(true);
    try {
      const data = await apiRequest<ArenaStats>('/api/stats/arena');
      setStats(data);
      hasLoadedRef.current = true;
    } catch (err: any) {
      setError(err?.message || 'Unable to load Arena Stats from the backend.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats, user?.id, statsVersion]);

  const liveOnlineUsers = isConnected && onlineCount !== null ? onlineCount : stats?.onlineUsers ?? null;

  const isPlayerScope = stats?.scope === 'player' && Boolean(user);
  const gamesPlayed = stats?.gamesPlayed ?? 0;
  const wins = stats?.wins ?? 0;
  const losses = stats?.losses ?? 0;
  const draws = stats?.draws ?? 0;

  const winPct = gamesPlayed > 0 ? Math.round((wins / gamesPlayed) * 100) : 0;
  const drawPct = gamesPlayed > 0 ? Math.round((draws / gamesPlayed) * 100) : 0;
  const lossPct = gamesPlayed > 0 ? Math.max(0, 100 - winPct - drawPct) : 0;

  return (
    <section
      aria-label="Arena Stats"
      data-testid="arena-stats-panel"
      className="rounded-2xl bg-surface-card border border-border-subtle p-space-md sm:p-space-lg shadow-xl space-y-space-md"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-surface-elevated border border-border-subtle flex items-center justify-center text-primary">
            <span className="material-symbols-outlined text-[20px]">monitoring</span>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-title-md text-base font-bold text-on-surface">Arena Stats</h2>
              <span className="px-2 py-0.5 rounded bg-surface-elevated text-[10px] font-label-notation uppercase tracking-wider text-secondary border border-border-subtle">
                {isPlayerScope ? 'Your Record' : 'Global Arena'}
              </span>
            </div>
            <p className="font-label-notation text-[11px] text-outline">
              {isPlayerScope
                ? `Live database statistics for @${user!.username}`
                : 'Real-time database totals across Chess Arena'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!user && (
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="px-3 py-1.5 rounded-lg bg-surface-elevated hover:bg-surface-bright text-primary text-xs font-label-notation font-semibold border border-border-subtle transition-colors"
            >
              Sign in for personal stats
            </button>
          )}
          <button
            type="button"
            onClick={loadStats}
            disabled={isLoading}
            className="px-2.5 py-1.5 rounded-lg bg-surface-elevated hover:bg-surface-bright text-on-surface-variant hover:text-on-surface text-xs font-label-notation flex items-center gap-1 border border-border-subtle transition-colors disabled:opacity-50"
            title="Refresh Arena Stats"
          >
            <span className={`material-symbols-outlined text-[15px] ${isLoading ? 'animate-spin' : ''}`}>
              refresh
            </span>
            Refresh
          </button>
        </div>
      </div>

      {/* Loading State */}
      {isLoading && !stats && (
        <div
          data-testid="arena-stats-loading"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-space-sm"
        >
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="p-3 rounded-xl bg-surface-elevated/60 border border-border-subtle animate-pulse space-y-2"
            >
              <div className="h-2.5 w-16 rounded bg-surface-bright/60" />
              <div className="h-6 w-12 rounded bg-surface-bright/80" />
            </div>
          ))}
        </div>
      )}

      {/* Error State */}
      {error && (
        <div
          data-testid="arena-stats-error"
          className="p-space-md rounded-xl bg-error-container/25 border border-error/40 text-error flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <span className="material-symbols-outlined text-[20px] flex-shrink-0 mt-0.5">
              cloud_off
            </span>
            <div>
              <div className="font-title-md text-xs font-bold">Could not load Arena Stats</div>
              <div className="font-label-notation text-[11px] text-error/90 mt-0.5">{error}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={loadStats}
            className="px-3 py-1.5 rounded-lg bg-error-container/40 hover:bg-error-container/60 text-on-error-container text-xs font-label-notation font-semibold border border-error/40 transition-colors flex-shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loaded Stats Grid */}
      {stats && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-space-sm">
            <div className="p-3 rounded-xl bg-surface-elevated/80 border border-border-subtle">
              <span className="font-label-notation text-[10px] uppercase tracking-wider text-outline">
                Games Played
              </span>
              <div
                data-testid="stat-games-played"
                className="font-clock-display text-xl font-bold text-on-surface mt-0.5"
              >
                {gamesPlayed.toLocaleString()}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-surface-elevated/80 border border-border-subtle">
              <span className="font-label-notation text-[10px] uppercase tracking-wider text-outline">
                {isPlayerScope ? 'Wins' : 'Decisive Games'}
              </span>
              <div
                data-testid="stat-wins"
                className="font-clock-display text-xl font-bold text-secondary mt-0.5"
              >
                {wins.toLocaleString()}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-surface-elevated/80 border border-border-subtle">
              <span className="font-label-notation text-[10px] uppercase tracking-wider text-outline">
                {isPlayerScope ? 'Losses' : 'White / Black'}
              </span>
              <div
                data-testid="stat-losses"
                className="font-clock-display text-xl font-bold text-error mt-0.5"
              >
                {isPlayerScope
                  ? losses.toLocaleString()
                  : `${stats.whiteWins} / ${stats.blackWins}`}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-surface-elevated/80 border border-border-subtle">
              <span className="font-label-notation text-[10px] uppercase tracking-wider text-outline">
                Draws
              </span>
              <div
                data-testid="stat-draws"
                className="font-clock-display text-xl font-bold text-on-surface-variant mt-0.5"
              >
                {draws.toLocaleString()}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-surface-elevated/80 border border-border-subtle">
              <span className="font-label-notation text-[10px] uppercase tracking-wider text-outline flex items-center gap-1">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    isConnected ? 'bg-secondary animate-pulse' : 'bg-outline/50'
                  }`}
                />
                Online Users
              </span>
              <div
                data-testid="stat-online-users"
                className="font-clock-display text-xl font-bold text-gold-light mt-0.5"
              >
                {liveOnlineUsers !== null ? liveOnlineUsers.toLocaleString() : '—'}
              </div>
            </div>

            <div className="p-3 rounded-xl bg-surface-elevated/80 border border-border-subtle">
              <span className="font-label-notation text-[10px] uppercase tracking-wider text-outline">
                Registered Users
              </span>
              <div
                data-testid="stat-registered-users"
                className="font-clock-display text-xl font-bold text-primary mt-0.5"
              >
                {stats.registeredUsers.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Empty State or W/D/L Breakdown Bar */}
          {gamesPlayed === 0 ? (
            <div
              data-testid="arena-stats-empty"
              className="p-3.5 rounded-xl bg-surface-deep/60 border border-dashed border-border-subtle flex flex-wrap items-center justify-between gap-2 text-xs text-outline font-label-notation"
            >
              <span className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[16px] text-primary">info</span>
                No completed games recorded yet. Finish a match in the Live Matchroom to populate real statistics.
              </span>
              <span className="text-on-surface-variant">
                {stats.openTournaments} Open · {stats.activeTournaments} Live Tournaments
              </span>
            </div>
          ) : (
            <div className="space-y-1.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-label-notation text-outline">
                {isPlayerScope ? (
                  <span>
                    <strong className="text-secondary">{winPct}%</strong> Wins ·{' '}
                    <strong className="text-on-surface-variant">{drawPct}%</strong> Draws ·{' '}
                    <strong className="text-error">{lossPct}%</strong> Losses
                  </span>
                ) : (
                  <span>
                    <strong className="text-secondary">{stats.whiteWins}</strong> White Wins ·{' '}
                    <strong className="text-on-surface-variant">{stats.draws}</strong> Draws ·{' '}
                    <strong className="text-primary">{stats.blackWins}</strong> Black Wins
                  </span>
                )}
                <span>
                  {stats.openTournaments} Open · {stats.activeTournaments} Live Tournaments
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-surface-deep overflow-hidden flex">
                {isPlayerScope ? (
                  <>
                    <div style={{ width: `${winPct}%` }} className="bg-secondary h-full transition-all" />
                    <div style={{ width: `${drawPct}%` }} className="bg-outline h-full transition-all" />
                    <div style={{ width: `${lossPct}%` }} className="bg-error h-full transition-all" />
                  </>
                ) : (
                  <>
                    <div
                      style={{ width: `${Math.round((stats.whiteWins / gamesPlayed) * 100)}%` }}
                      className="bg-secondary h-full transition-all"
                    />
                    <div
                      style={{ width: `${Math.round((stats.draws / gamesPlayed) * 100)}%` }}
                      className="bg-outline h-full transition-all"
                    />
                    <div
                      style={{ width: `${Math.round((stats.blackWins / gamesPlayed) * 100)}%` }}
                      className="bg-primary h-full transition-all"
                    />
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
