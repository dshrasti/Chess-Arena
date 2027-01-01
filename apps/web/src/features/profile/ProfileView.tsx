import React, { useCallback, useEffect, useState } from 'react';
import type { PlayerStats, RecordedGame } from '@chess-arena/shared';
import { apiRequest } from '../../lib/api';
import { useAuthStore } from '../auth/authStore';
import { usePresenceStore } from '../online/presenceStore';

export const ProfileView: React.FC = () => {
  const { user, openAuthModal } = useAuthStore();
  const { statsVersion } = usePresenceStore();

  const [stats, setStats] = useState<PlayerStats | null>(null);
  const [games, setGames] = useState<RecordedGame[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadProfileData = useCallback(async () => {
    if (!user) return;
    setIsLoading(true);
    setError(null);
    try {
      const [statsRes, gamesRes] = await Promise.all([
        apiRequest<{ stats: PlayerStats }>('/api/stats/me'),
        apiRequest<{ games: RecordedGame[] }>('/api/games?mine=true&limit=15'),
      ]);
      setStats(statsRes.stats);
      setGames(gamesRes.games);
    } catch (err: any) {
      setError(err?.message || 'Could not load profile statistics.');
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadProfileData();
  }, [loadProfileData, statsVersion]);

  if (!user) {
    return (
      <div className="flex flex-col w-full max-w-[900px] mx-auto pb-space-xl">
        <div className="rounded-2xl bg-surface-card border border-border-subtle p-10 text-center space-y-4 shadow-2xl">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-surface-elevated border border-border-subtle flex items-center justify-center text-primary">
            <span className="material-symbols-outlined text-[32px]">person</span>
          </div>
          <div>
            <h1 className="font-headline-lg text-2xl font-bold text-on-surface">
              Sign in to view your player profile
            </h1>
            <p className="font-body-sm text-xs text-outline mt-1 max-w-md mx-auto">
              Real game history, win/loss/draw stats, favorite openings, and tournament results are
              stored against your Chess Arena account.
            </p>
          </div>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="px-5 py-2.5 rounded-xl bg-secondary-container hover:bg-secondary text-surface-deep text-xs font-title-md font-bold transition-all"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('register')}
              className="px-5 py-2.5 rounded-xl bg-surface-elevated hover:bg-surface-bright text-primary text-xs font-title-md font-bold border border-border-subtle transition-all"
            >
              Create Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const initials = user.displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const total = stats?.gamesPlayed ?? 0;
  const winPct = total > 0 ? Math.round(((stats?.wins ?? 0) / total) * 100) : 0;
  const lossPct = total > 0 ? Math.round(((stats?.losses ?? 0) / total) * 100) : 0;
  const drawPct = total > 0 ? Math.max(0, 100 - winPct - lossPct) : 0;

  return (
    <div className="flex flex-col w-full max-w-[1400px] mx-auto pb-space-xl space-y-space-lg">
      {/* Profile Banner */}
      <div className="relative rounded-2xl bg-surface-card border border-border-subtle p-space-lg shadow-2xl overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-primary/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-space-lg">
          <div className="flex items-start md:items-center gap-space-lg">
            <div className="relative">
              <div className="w-20 h-20 rounded-2xl bg-surface-deep border-2 border-primary/50 flex items-center justify-center font-display font-black text-3xl text-primary shadow-xl">
                {initials}
              </div>
              {user.title && (
                <span className="absolute -bottom-1 -right-1 px-2 py-0.5 rounded bg-primary-container text-on-primary-container font-label-notation text-[10px] font-bold uppercase shadow">
                  {user.title}
                </span>
              )}
            </div>

            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-headline-lg text-2xl font-bold text-on-surface">
                  {user.displayName}
                </h1>
                <span className="font-label-notation text-xs text-outline font-medium">
                  @{user.username}
                </span>
                {user.country && (
                  <span className="px-2 py-0.5 rounded bg-secondary-container/20 text-secondary text-[10px] font-label-notation font-semibold">
                    {user.country}
                  </span>
                )}
              </div>
              <p className="font-body-md text-xs text-on-surface-variant max-w-xl">
                {user.bio || `Member since ${new Date(user.createdAt).toLocaleDateString()}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadProfileData}
            className="px-3 py-1.5 rounded-lg bg-surface-elevated text-on-surface-variant hover:text-on-surface text-xs font-label-notation border border-border-subtle flex items-center gap-1"
          >
            <span className="material-symbols-outlined text-[15px]">refresh</span>
            Refresh
          </button>
        </div>

        {/* Rating Cards Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-space-sm mt-space-lg pt-space-md border-t border-border-subtle/50">
          <div className="p-3 rounded-xl bg-surface-elevated/70 border border-border-subtle">
            <span className="font-label-notation text-[10px] uppercase text-outline">Blitz</span>
            <div className="font-clock-display text-xl font-bold text-primary mt-0.5">
              {user.blitzRating}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-surface-elevated/70 border border-border-subtle">
            <span className="font-label-notation text-[10px] uppercase text-outline">Rapid</span>
            <div className="font-clock-display text-xl font-bold text-secondary mt-0.5">
              {user.rapidRating}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-surface-elevated/70 border border-border-subtle">
            <span className="font-label-notation text-[10px] uppercase text-outline">Classical</span>
            <div className="font-clock-display text-xl font-bold text-gold-light mt-0.5">
              {user.classicalRating}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-surface-elevated/70 border border-border-subtle">
            <span className="font-label-notation text-[10px] uppercase text-outline">Bullet</span>
            <div className="font-clock-display text-xl font-bold text-on-surface mt-0.5">
              {user.bulletRating}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-error-container/25 border border-error/40 text-error text-xs font-label-notation">
          {error}
        </div>
      )}

      {isLoading && !stats ? (
        <div className="p-8 text-center text-xs font-label-notation text-outline">
          Loading player statistics...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-space-md">
          <div className="p-space-md rounded-xl bg-surface-card border border-border-subtle shadow-xl">
            <span className="font-label-notation text-xs uppercase text-outline font-semibold">
              Overall Record
            </span>
            {total === 0 ? (
              <p className="font-body-sm text-xs text-outline mt-3">
                No completed games recorded yet.
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                <div className="flex justify-between text-xs font-label-notation">
                  <span className="text-secondary font-bold">
                    {stats!.wins} Wins ({winPct}%)
                  </span>
                  <span className="text-error font-bold">{stats!.losses} Losses</span>
                  <span className="text-outline">{stats!.draws} Draws</span>
                </div>
                <div className="h-2 w-full bg-surface-deep rounded-full overflow-hidden flex">
                  <div style={{ width: `${winPct}%` }} className="bg-secondary h-full" />
                  <div style={{ width: `${lossPct}%` }} className="bg-error h-full" />
                  <div style={{ width: `${drawPct}%` }} className="bg-outline h-full" />
                </div>
              </div>
            )}
          </div>

          <div className="p-space-md rounded-xl bg-surface-card border border-border-subtle shadow-xl">
            <span className="font-label-notation text-xs uppercase text-outline font-semibold">
              Favorite Opening
            </span>
            <div className="mt-2">
              {stats?.favoriteOpening ? (
                <>
                  <div className="font-title-md text-sm font-bold text-primary">
                    {stats.favoriteOpening.name} ({stats.favoriteOpening.eco})
                  </div>
                  <p className="font-body-sm text-xs text-outline mt-1">
                    {stats.favoriteOpening.winRate}% win rate across {stats.favoriteOpening.games}{' '}
                    recorded {stats.favoriteOpening.games === 1 ? 'game' : 'games'}.
                  </p>
                </>
              ) : (
                <p className="font-body-sm text-xs text-outline">
                  Play games to identify your most-played opening.
                </p>
              )}
            </div>
          </div>

          <div className="p-space-md rounded-xl bg-surface-card border border-border-subtle shadow-xl">
            <span className="font-label-notation text-xs uppercase text-outline font-semibold">
              Tournaments
            </span>
            <div className="mt-2 space-y-1 text-xs font-label-notation">
              <div className="text-gold-light font-bold">
                {stats?.tournamentWins ?? 0} Tournament Wins
              </div>
              <div className="text-on-surface-variant">
                {stats?.tournamentsPlayed ?? 0} Tournaments Joined
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Recent Games */}
      <div className="rounded-2xl bg-surface-card border border-border-subtle overflow-hidden shadow-xl">
        <div className="px-space-md py-3 bg-surface-elevated/60 border-b border-border-subtle">
          <h2 className="font-title-md text-sm font-bold text-on-surface">Recent Games</h2>
        </div>
        {games.length === 0 ? (
          <div className="p-6 text-center text-xs font-label-notation text-outline">
            No games saved yet. Complete a game in the Live Matchroom to see it here.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-deep/40 font-label-notation text-outline uppercase">
                <tr>
                  <th className="py-2.5 px-4">White</th>
                  <th className="py-2.5 px-4">Black</th>
                  <th className="py-2.5 px-4">Result</th>
                  <th className="py-2.5 px-4">Opening</th>
                  <th className="py-2.5 px-4">Termination</th>
                  <th className="py-2.5 px-4 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/50">
                {games.map((g) => (
                  <tr key={g.id} className="hover:bg-surface-elevated/40">
                    <td className="py-2.5 px-4 font-semibold text-on-surface">{g.whiteName}</td>
                    <td className="py-2.5 px-4 font-semibold text-on-surface">{g.blackName}</td>
                    <td className="py-2.5 px-4 font-clock-display font-bold text-primary">
                      {g.result}
                    </td>
                    <td className="py-2.5 px-4 font-label-notation text-outline">
                      {g.openingName ? `${g.openingEco} · ${g.openingName}` : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-label-notation text-on-surface-variant capitalize">
                      {g.termination}
                    </td>
                    <td className="py-2.5 px-4 text-right font-label-notation text-outline">
                      {new Date(g.createdAt).toLocaleDateString()}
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
