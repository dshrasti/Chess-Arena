import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  TournamentDetail,
  TournamentFormat,
  TournamentStatus,
  TournamentSummary,
} from '@chess-arena/shared';
import { apiRequest } from '../../lib/api';
import { useAuthStore } from '../auth/authStore';
import { usePresenceStore } from '../online/presenceStore';

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusBadgeClass(status: TournamentStatus): string {
  switch (status) {
    case 'live':
      return 'bg-secondary-container/25 text-secondary border border-secondary/30';
    case 'registering':
      return 'bg-primary/15 text-primary border border-primary/30';
    case 'upcoming':
      return 'bg-surface-elevated text-gold-light border border-border-subtle';
    case 'completed':
      return 'bg-surface-container-high text-on-surface-variant border border-border-subtle';
    case 'cancelled':
      return 'bg-error-container/30 text-error border border-error/30';
  }
}

function formatLabel(format: TournamentFormat): string {
  switch (format) {
    case 'single_elimination':
      return 'Single Elimination';
    case 'round_robin':
      return 'Round Robin';
    case 'swiss':
      return 'Swiss';
    case 'arena':
      return 'Arena';
  }
}

export const TournamentsView: React.FC = () => {
  const { user, openAuthModal } = useAuthStore();
  const { tournamentVersion } = usePresenceStore();

  const [tournaments, setTournaments] = useState<TournamentSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | TournamentStatus>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<TournamentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'participants' | 'bracket' | 'standings'>('overview');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const skipDetailFetchIdRef = useRef<string | null>(null);

  // Create modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formFormat, setFormFormat] = useState<TournamentFormat>('single_elimination');
  const [formTimeControl, setFormTimeControl] = useState('5+3 Blitz');
  const [formPrizePool, setFormPrizePool] = useState('');
  const [formMaxParticipants, setFormMaxParticipants] = useState(8);
  const [formDeadline, setFormDeadline] = useState(() => {
    const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [formStartsAt, setFormStartsAt] = useState(() => {
    const d = new Date(Date.now() + 26 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [createError, setCreateError] = useState<string | null>(null);
  const [createBusy, setCreateBusy] = useState(false);

  const loadList = useCallback(async () => {
    setError(null);
    if (tournaments.length === 0) setIsLoading(true);
    try {
      const qs = statusFilter === 'all' ? '' : `?status=${encodeURIComponent(statusFilter)}`;
      const data = await apiRequest<{ tournaments: TournamentSummary[] }>(`/api/tournaments${qs}`);
      setTournaments(data.tournaments);
    } catch (err: any) {
      setError(err?.message || 'Unable to load tournaments from backend.');
    } finally {
      setIsLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const loadDetail = useCallback(async (id: string) => {
    setDetailError(null);
    setDetailLoading(true);
    try {
      const data = await apiRequest<{ tournament: TournamentDetail }>(`/api/tournaments/${id}`);
      setDetail(data.tournament);
    } catch (err: any) {
      setDetailError(err?.message || 'Unable to load tournament details.');
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList, user?.id, tournamentVersion]);

  useEffect(() => {
    if (!selectedId) return;
    if (skipDetailFetchIdRef.current === selectedId) {
      skipDetailFetchIdRef.current = null;
      return;
    }
    loadDetail(selectedId);
  }, [selectedId, loadDetail, user?.id, tournamentVersion]);

  const handleOpenCreate = () => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    setCreateError(null);
    setShowCreateModal(true);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateBusy(true);
    setCreateError(null);
    try {
      const res = await apiRequest<{ tournament: TournamentDetail }>('/api/tournaments', {
        method: 'POST',
        body: JSON.stringify({
          title: formTitle,
          description: formDesc,
          format: formFormat,
          timeControl: formTimeControl,
          prizePool: formPrizePool,
          maxParticipants: Number(formMaxParticipants),
          registrationDeadline: new Date(formDeadline).toISOString(),
          startsAt: new Date(formStartsAt).toISOString(),
        }),
      });
      setShowCreateModal(false);
      setFormTitle('');
      setFormDesc('');
      setFormPrizePool('');
      setSelectedId(res.tournament.id);
      setDetail(res.tournament);
      setDetailTab('overview');
      await loadList();
    } catch (err: any) {
      setCreateError(err?.message || 'Failed to create tournament.');
    } finally {
      setCreateBusy(false);
    }
  };

  const runTournamentAction = async (
    fn: () => Promise<{ tournament: TournamentDetail }>,
    successMsg: string
  ) => {
    setActionBusy(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await fn();
      setDetail(res.tournament);
      setActionSuccess(successMsg);
      await loadList();
    } catch (err: any) {
      setActionError(err?.message || 'Action failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRegister = (id: string) => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    runTournamentAction(
      () => apiRequest(`/api/tournaments/${id}/register`, { method: 'POST' }),
      'Successfully registered for this tournament.'
    );
  };

  const handleLeave = (id: string) => {
    runTournamentAction(
      () => apiRequest(`/api/tournaments/${id}/register`, { method: 'DELETE' }),
      'You have left this tournament.'
    );
  };

  const handleRemoveParticipant = (tournamentId: string, userId: string) => {
    runTournamentAction(
      () =>
        apiRequest(`/api/tournaments/${tournamentId}/participants/${userId}`, {
          method: 'DELETE',
        }),
      'Participant removed.'
    );
  };

  const handleStart = (id: string) => {
    runTournamentAction(
      () => apiRequest(`/api/tournaments/${id}/start`, { method: 'POST' }),
      'Tournament started! Bracket/pairings generated.'
    ).then(() => setDetailTab('bracket'));
  };

  const handleRecordResult = (
    tournamentId: string,
    matchId: string,
    result: '1-0' | '0-1' | '1/2-1/2'
  ) => {
    runTournamentAction(
      () =>
        apiRequest(`/api/tournaments/${tournamentId}/matches/${matchId}/result`, {
          method: 'POST',
          body: JSON.stringify({ result }),
        }),
      `Recorded result ${result}.`
    );
  };

  const isHost = Boolean(user && detail && detail.createdBy === user.id);
  const liveCount = tournaments.filter((t) => t.status === 'live').length;

  // Group matches by round
  const roundsMap = new Map<number, TournamentDetail['matches']>();
  if (detail) {
    for (const m of detail.matches) {
      const arr = roundsMap.get(m.round) || [];
      arr.push(m);
      roundsMap.set(m.round, arr);
    }
  }
  const rounds = Array.from(roundsMap.entries()).sort((a, b) => a[0] - b[0]);

  return (
    <div className="flex flex-col w-full max-w-[1400px] mx-auto pb-space-xl space-y-space-lg">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-space-md">
        <div className="flex flex-col space-y-1">
          <div className="flex items-center gap-space-sm flex-wrap">
            <span className="px-2 py-0.5 rounded text-gold-light bg-surface-card font-label-notation text-[11px] tracking-widest uppercase font-semibold border border-border-subtle">
              Live Tournament System
            </span>
            <span className="text-outline font-label-notation text-body-sm">•</span>
            <span className="font-label-notation text-[11px] text-mint-bright flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  liveCount > 0 ? 'bg-mint-bright animate-ping' : 'bg-outline/50'
                }`}
              />
              {liveCount} Live {liveCount === 1 ? 'Tournament' : 'Tournaments'}
            </span>
          </div>
          <h1 className="font-headline-lg text-2xl sm:text-3xl font-bold text-on-surface tracking-tight">
            Championship Tournaments & Arenas
          </h1>
          <p className="font-body-md text-sm text-on-surface-variant max-w-2xl">
            Create tournaments, manage registrations with real participant counts, generate brackets,
            and track live standings.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadList}
            className="px-3 py-2 rounded-xl bg-surface-card hover:bg-surface-elevated text-on-surface-variant text-xs font-label-notation border border-border-subtle flex items-center gap-1.5 transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">refresh</span>
            Refresh
          </button>
          <button
            type="button"
            onClick={handleOpenCreate}
            data-testid="create-tournament-btn"
            className="px-4 py-2 rounded-xl bg-secondary-container hover:bg-secondary text-surface-deep font-title-md text-xs font-bold shadow-lg flex items-center gap-1.5 transition-all"
          >
            <span className="material-symbols-outlined text-[18px]">add_circle</span>
            Create Tournament
          </button>
        </div>
      </div>

      {/* Status Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'registering', 'live', 'upcoming', 'completed'] as const).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(status)}
            className={`px-3 py-1.5 rounded-lg text-xs font-label-notation uppercase tracking-wider font-semibold transition-colors border ${
              statusFilter === status
                ? 'bg-primary/15 text-primary border-primary/40'
                : 'bg-surface-card text-outline hover:text-on-surface border-border-subtle'
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      {/* Error State */}
      {error && (
        <div className="p-space-md rounded-xl bg-error-container/25 border border-error/40 text-error flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-label-notation">
            <span className="material-symbols-outlined text-[18px]">error</span>
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadList}
            className="px-3 py-1 rounded-lg bg-error-container/40 text-on-error-container text-xs font-label-notation font-semibold border border-error/40"
          >
            Retry
          </button>
        </div>
      )}

      {/* Detail View (when a tournament is selected) */}
      {selectedId && (
        <div className="rounded-2xl bg-surface-card border border-border-subtle p-space-md sm:p-space-lg shadow-2xl space-y-space-md">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border-subtle">
            <button
              type="button"
              onClick={() => {
                setSelectedId(null);
                setDetail(null);
                setActionError(null);
                setActionSuccess(null);
              }}
              className="text-xs font-label-notation text-outline hover:text-primary flex items-center gap-1"
            >
              <span className="material-symbols-outlined text-[16px]">arrow_back</span>
              Back to all tournaments
            </button>
            {detail && (
              <span className={`px-2.5 py-0.5 rounded text-[10px] font-label-notation font-bold uppercase ${statusBadgeClass(detail.status)}`}>
                {detail.status}
              </span>
            )}
          </div>

          {detailLoading && !detail && (
            <div className="py-10 text-center text-xs font-label-notation text-outline">
              Loading tournament details...
            </div>
          )}

          {detailError && (
            <div className="p-3 rounded-lg bg-error-container/25 border border-error/40 text-error text-xs font-label-notation">
              {detailError}
            </div>
          )}

          {detail && (
            <>
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-space-md">
                <div className="space-y-1">
                  <h2 className="font-headline-lg text-xl sm:text-2xl font-bold text-on-surface">
                    {detail.title}
                  </h2>
                  <p className="font-body-sm text-xs text-on-surface-variant">
                    {formatLabel(detail.format)} · {detail.timeControl} · Hosted by @{detail.creatorUsername}
                  </p>
                  {detail.description && (
                    <p className="font-body-sm text-xs text-outline max-w-2xl pt-1">
                      {detail.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {detail.isRegistered ? (
                    detail.status !== 'live' &&
                    detail.status !== 'completed' && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => handleLeave(detail.id)}
                        className="px-4 py-2 rounded-xl bg-error-container/30 hover:bg-error-container/50 text-error text-xs font-label-notation font-bold border border-error/40 transition-colors disabled:opacity-50"
                      >
                        Leave Tournament
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      disabled={actionBusy || !detail.isRegistrationOpen}
                      onClick={() => handleRegister(detail.id)}
                      className="px-4 py-2 rounded-xl bg-secondary-container hover:bg-secondary text-surface-deep text-xs font-title-md font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {detail.isRegistrationOpen
                        ? 'Register to Join'
                        : detail.participantCount >= detail.maxParticipants
                        ? 'Tournament Full'
                        : 'Registration Closed'}
                    </button>
                  )}

                  {isHost &&
                    (detail.status === 'registering' || detail.status === 'upcoming') && (
                      <button
                        type="button"
                        disabled={actionBusy || detail.participantCount < 2}
                        onClick={() => handleStart(detail.id)}
                        className="px-4 py-2 rounded-xl bg-primary/20 hover:bg-primary/30 text-primary text-xs font-title-md font-bold border border-primary/40 transition-colors disabled:opacity-40"
                        title={
                          detail.participantCount < 2
                            ? 'At least 2 participants required'
                            : 'Generate bracket and start tournament'
                        }
                      >
                        Start Tournament
                      </button>
                    )}
                </div>
              </div>

              {actionError && (
                <div className="p-3 rounded-lg bg-error-container/25 border border-error/40 text-error text-xs font-label-notation">
                  {actionError}
                </div>
              )}
              {actionSuccess && (
                <div className="p-3 rounded-lg bg-secondary-container/20 border border-secondary/40 text-secondary text-xs font-label-notation">
                  {actionSuccess}
                </div>
              )}

              {/* Detail Tabs */}
              <div className="flex flex-wrap gap-2 border-b border-border-subtle pb-2">
                {(
                  [
                    ['overview', 'Overview'],
                    ['participants', `Participants (${detail.participantCount})`],
                    ['bracket', `Bracket / Pairings (${detail.matches.length})`],
                    ['standings', 'Standings'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDetailTab(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-label-notation font-semibold transition-colors ${
                      detailTab === key
                        ? 'bg-surface-elevated text-primary border border-primary/30'
                        : 'text-outline hover:text-on-surface'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Overview Tab */}
              {detailTab === 'overview' && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-space-sm">
                  <div className="p-3 rounded-xl bg-surface-elevated border border-border-subtle">
                    <span className="text-[10px] font-label-notation uppercase text-outline">Participants</span>
                    <div className="font-clock-display text-lg font-bold text-on-surface mt-0.5">
                      {detail.participantCount}/{detail.maxParticipants}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-elevated border border-border-subtle">
                    <span className="text-[10px] font-label-notation uppercase text-outline">Deadline</span>
                    <div className="font-label-notation text-xs font-bold text-on-surface mt-1">
                      {formatDate(detail.registrationDeadline)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-elevated border border-border-subtle">
                    <span className="text-[10px] font-label-notation uppercase text-outline">Starts</span>
                    <div className="font-label-notation text-xs font-bold text-on-surface mt-1">
                      {formatDate(detail.startsAt)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-surface-elevated border border-border-subtle">
                    <span className="text-[10px] font-label-notation uppercase text-outline">Prize Pool</span>
                    <div className="font-clock-display text-base font-bold text-gold-light mt-0.5">
                      {detail.prizePool || 'Unlisted'}
                    </div>
                  </div>
                </div>
              )}

              {/* Participants Tab */}
              {detailTab === 'participants' && (
                <div>
                  {detail.participants.length === 0 ? (
                    <div className="p-6 text-center text-xs font-label-notation text-outline bg-surface-deep/50 rounded-xl border border-dashed border-border-subtle">
                      No participants registered yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-border-subtle/50 rounded-xl border border-border-subtle overflow-hidden">
                      {detail.participants.map((p, idx) => (
                        <div
                          key={p.id}
                          className="px-4 py-2.5 flex items-center justify-between bg-surface-elevated/40 text-xs"
                        >
                          <div className="flex items-center gap-3">
                            <span className="font-label-notation text-outline w-6">
                              #{p.seed ?? idx + 1}
                            </span>
                            <div>
                              <span className="font-semibold text-on-surface">{p.displayName}</span>
                              <span className="font-label-notation text-outline ml-2">
                                @{p.username}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-clock-display text-secondary font-bold">
                              {p.blitzRating} Blitz
                            </span>
                            {isHost &&
                              (detail.status === 'registering' || detail.status === 'upcoming') && (
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() => handleRemoveParticipant(detail.id, p.userId)}
                                  className="px-2 py-0.5 rounded bg-error-container/30 text-error text-[10px] font-label-notation border border-error/30 hover:bg-error-container/50"
                                >
                                  Remove
                                </button>
                              )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Bracket / Pairings Tab */}
              {detailTab === 'bracket' && (
                <div>
                  {rounds.length === 0 ? (
                    <div className="p-6 text-center text-xs font-label-notation text-outline bg-surface-deep/50 rounded-xl border border-dashed border-border-subtle">
                      Bracket and pairings will be generated once the host starts the tournament (minimum 2 players).
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {rounds.map(([roundNum, matches]) => (
                        <div key={roundNum} className="space-y-2">
                          <h3 className="font-label-notation text-xs font-bold uppercase tracking-wider text-primary">
                            Round {roundNum}
                          </h3>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {matches.map((m) => (
                              <div
                                key={m.id}
                                className="p-3 rounded-xl bg-surface-elevated border border-border-subtle space-y-2"
                              >
                                <div className="flex items-center justify-between text-[10px] font-label-notation text-outline">
                                  <span>Match #{m.matchNumber}</span>
                                  <span className="uppercase">{m.status}</span>
                                </div>
                                <div className="flex items-center justify-between text-xs font-semibold">
                                  <span className={m.winnerUserId && m.winnerUserId === m.whiteUserId ? 'text-secondary' : 'text-on-surface'}>
                                    {m.whiteName || 'TBD'}
                                  </span>
                                  <span className="font-label-notation text-outline text-[10px]">vs</span>
                                  <span className={m.winnerUserId && m.winnerUserId === m.blackUserId ? 'text-secondary' : 'text-on-surface'}>
                                    {m.blackName || (m.status === 'bye' ? 'BYE' : 'TBD')}
                                  </span>
                                </div>
                                {m.result && (
                                  <div className="text-[11px] font-label-notation text-gold-light font-bold">
                                    Result: {m.result}
                                  </div>
                                )}
                                {isHost &&
                                  detail.status === 'live' &&
                                  m.status === 'pending' &&
                                  m.whiteUserId &&
                                  m.blackUserId && (
                                    <div className="flex items-center gap-1.5 pt-1 border-t border-border-subtle/60">
                                      <button
                                        type="button"
                                        disabled={actionBusy}
                                        onClick={() => handleRecordResult(detail.id, m.id, '1-0')}
                                        className="flex-1 py-1 rounded bg-surface-card hover:bg-secondary/20 text-secondary text-[10px] font-label-notation font-bold border border-border-subtle"
                                      >
                                        White 1-0
                                      </button>
                                      {detail.format !== 'single_elimination' && (
                                        <button
                                          type="button"
                                          disabled={actionBusy}
                                          onClick={() => handleRecordResult(detail.id, m.id, '1/2-1/2')}
                                          className="flex-1 py-1 rounded bg-surface-card hover:bg-surface-bright text-on-surface-variant text-[10px] font-label-notation font-bold border border-border-subtle"
                                        >
                                          Draw ½-½
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        disabled={actionBusy}
                                        onClick={() => handleRecordResult(detail.id, m.id, '0-1')}
                                        className="flex-1 py-1 rounded bg-surface-card hover:bg-primary/20 text-primary text-[10px] font-label-notation font-bold border border-border-subtle"
                                      >
                                        Black 0-1
                                      </button>
                                    </div>
                                  )}
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Standings Tab */}
              {detailTab === 'standings' && (
                <div>
                  {detail.standings.length === 0 ? (
                    <div className="p-6 text-center text-xs font-label-notation text-outline bg-surface-deep/50 rounded-xl border border-dashed border-border-subtle">
                      Standings will populate once players register.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-border-subtle">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-surface-elevated/80 font-label-notation text-outline uppercase">
                          <tr>
                            <th className="py-2.5 px-3">Rank</th>
                            <th className="py-2.5 px-3">Player</th>
                            <th className="py-2.5 px-3 text-right">Pts</th>
                            <th className="py-2.5 px-3 text-right">W</th>
                            <th className="py-2.5 px-3 text-right">D</th>
                            <th className="py-2.5 px-3 text-right">L</th>
                            <th className="py-2.5 px-3 text-right">GP</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-subtle/50">
                          {detail.standings.map((s) => (
                            <tr key={s.userId} className="hover:bg-surface-elevated/40">
                              <td className="py-2.5 px-3 font-label-notation font-bold text-primary">
                                #{s.rank}
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-on-surface">
                                {s.displayName}{' '}
                                <span className="font-label-notation text-outline font-normal">
                                  @{s.username}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right font-clock-display font-bold text-gold-light">
                                {s.points}
                              </td>
                              <td className="py-2.5 px-3 text-right text-secondary font-label-notation">
                                {s.wins}
                              </td>
                              <td className="py-2.5 px-3 text-right text-outline font-label-notation">
                                {s.draws}
                              </td>
                              <td className="py-2.5 px-3 text-right text-error font-label-notation">
                                {s.losses}
                              </td>
                              <td className="py-2.5 px-3 text-right text-on-surface-variant font-label-notation">
                                {s.gamesPlayed}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Tournament Grid */}
      {!selectedId && (
        <>
          {isLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-48 rounded-2xl bg-surface-card border border-border-subtle animate-pulse"
                />
              ))}
            </div>
          ) : tournaments.length === 0 ? (
            <div className="p-10 rounded-2xl bg-surface-card border border-dashed border-border-subtle text-center space-y-3">
              <span className="material-symbols-outlined text-[40px] text-outline">emoji_events</span>
              <div>
                <h3 className="font-title-md text-base font-bold text-on-surface">
                  No tournaments found
                </h3>
                <p className="font-body-sm text-xs text-outline mt-1">
                  {statusFilter === 'all'
                    ? 'Be the first to create a real tournament in the database.'
                    : `No tournaments currently in "${statusFilter}" status.`}
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenCreate}
                className="px-4 py-2 rounded-xl bg-secondary-container hover:bg-secondary text-surface-deep text-xs font-title-md font-bold transition-all"
              >
                Create Tournament
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
              {tournaments.map((t) => (
                <div
                  key={t.id}
                  className="p-space-md rounded-2xl bg-surface-card border border-border-subtle hover:border-outline transition-all shadow-xl flex flex-col justify-between space-y-4"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-label-notation font-bold uppercase tracking-wider ${statusBadgeClass(
                          t.status
                        )}`}
                      >
                        {t.status}
                      </span>
                      <span className="font-label-notation text-[11px] text-outline">
                        Starts {formatDate(t.startsAt)}
                      </span>
                    </div>

                    <h3 className="font-title-md text-lg font-bold text-on-surface mt-2">
                      {t.title}
                    </h3>
                    <p className="font-body-sm text-xs text-on-surface-variant mt-0.5">
                      {formatLabel(t.format)} • {t.timeControl} • by @{t.creatorUsername}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-border-subtle/50 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] uppercase font-label-notation text-outline block">
                        Prize Pool
                      </span>
                      <span className="font-clock-display text-base font-bold text-gold-light">
                        {t.prizePool || 'Friendly'}
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="text-[10px] uppercase font-label-notation text-outline block">
                        Participants
                      </span>
                      <span className="font-label-notation text-xs font-bold text-on-surface">
                        {t.participantCount}/{t.maxParticipants} Registered
                      </span>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(t.id);
                        setDetailTab('overview');
                        setActionError(null);
                        setActionSuccess(null);
                      }}
                      className="flex-1 py-2.5 rounded-xl bg-surface-elevated hover:bg-surface-bright text-on-surface font-title-md text-xs font-bold transition-all border border-border-subtle"
                    >
                      View Details
                    </button>
                    {t.isRegistered ? (
                      <span className="px-3 py-2.5 rounded-xl bg-secondary-container/20 text-secondary text-xs font-label-notation font-bold border border-secondary/30 flex items-center">
                        Joined
                      </span>
                    ) : t.isRegistrationOpen ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (!user) {
                            openAuthModal('login');
                            return;
                          }
                          skipDetailFetchIdRef.current = t.id;
                          setSelectedId(t.id);
                          setDetailTab('overview');
                          handleRegister(t.id);
                        }}
                        className="px-4 py-2.5 rounded-xl bg-secondary-container hover:bg-secondary text-surface-deep text-xs font-title-md font-bold transition-all"
                      >
                        Register
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Create Tournament Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setShowCreateModal(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-surface-card border border-border-subtle shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-space-lg py-space-md bg-surface-elevated/60 border-b border-border-subtle flex items-center justify-between">
              <h2 className="font-headline-lg text-xl font-bold text-primary">
                Create New Tournament
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1.5 rounded-lg text-outline hover:text-on-surface"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <form onSubmit={handleCreate} className="p-space-lg space-y-space-sm">
              {createError && (
                <div className="p-3 rounded-lg bg-error-container/30 border border-error/40 text-error text-xs font-label-notation">
                  {createError}
                </div>
              )}

              <div>
                <label className="block font-label-notation text-[11px] uppercase text-outline mb-1">
                  Title *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Weekend Blitz Cup"
                  className="w-full px-3 py-2 rounded-lg bg-surface-deep text-on-surface border border-border-subtle text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div>
                <label className="block font-label-notation text-[11px] uppercase text-outline mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Format details and rules..."
                  className="w-full px-3 py-2 rounded-lg bg-surface-deep text-on-surface border border-border-subtle text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-sm">
                <div>
                  <label className="block font-label-notation text-[11px] uppercase text-outline mb-1">
                    Format *
                  </label>
                  <select
                    value={formFormat}
                    onChange={(e) => setFormFormat(e.target.value as TournamentFormat)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-deep text-on-surface border border-border-subtle text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="single_elimination">Single Elimination</option>
                    <option value="round_robin">Round Robin</option>
                    <option value="swiss">Swiss</option>
                    <option value="arena">Arena</option>
                  </select>
                </div>

                <div>
                  <label className="block font-label-notation text-[11px] uppercase text-outline mb-1">
                    Time Control *
                  </label>
                  <input
                    type="text"
                    required
                    value={formTimeControl}
                    onChange={(e) => setFormTimeControl(e.target.value)}
                    placeholder="5+3 Blitz"
                    className="w-full px-3 py-2 rounded-lg bg-surface-deep text-on-surface border border-border-subtle text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-sm">
                <div>
                  <label className="block font-label-notation text-[11px] uppercase text-outline mb-1">
                    Max Participants *
                  </label>
                  <input
                    type="number"
                    required
                    min={2}
                    max={512}
                    value={formMaxParticipants}
                    onChange={(e) => setFormMaxParticipants(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-surface-deep text-on-surface border border-border-subtle text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="block font-label-notation text-[11px] uppercase text-outline mb-1">
                    Prize Pool (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={formPrizePool}
                    onChange={(e) => setFormPrizePool(e.target.value)}
                    placeholder="e.g. Trophy / Friendly"
                    className="w-full px-3 py-2 rounded-lg bg-surface-deep text-on-surface border border-border-subtle text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-sm">
                <div>
                  <label className="block font-label-notation text-[11px] uppercase text-outline mb-1">
                    Registration Deadline *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={formDeadline}
                    onChange={(e) => setFormDeadline(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-deep text-on-surface border border-border-subtle text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="block font-label-notation text-[11px] uppercase text-outline mb-1">
                    Start Time *
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={formStartsAt}
                    onChange={(e) => setFormStartsAt(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-deep text-on-surface border border-border-subtle text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl bg-surface-elevated text-outline text-xs font-label-notation"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createBusy}
                  className="px-5 py-2 rounded-xl bg-secondary-container hover:bg-secondary text-surface-deep text-xs font-title-md font-bold transition-all disabled:opacity-50"
                >
                  {createBusy ? 'Creating...' : 'Create Tournament'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
