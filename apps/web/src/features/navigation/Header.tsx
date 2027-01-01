import React, { useState, useEffect } from 'react';
import { useGameStore } from '../game/gameStore';
import { usePresenceStore } from '../online/presenceStore';
import { useAuthStore } from '../auth/authStore';

export interface HeaderProps {
  onOpenMobileMenu: () => void;
  onNewGame: () => void;
}

export const Header: React.FC<HeaderProps> = ({ onOpenMobileMenu, onNewGame }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const { restartGame } = useGameStore();
  const { onlineCount, isConnected, isConnecting, error: presenceError, init } = usePresenceStore();
  const { user, openAuthModal, logout } = useAuthStore();

  useEffect(() => {
    init();
  }, [init]);

  const handleCreateGame = () => {
    restartGame();
    onNewGame();
  };

  const initials = user
    ? user.displayName
        .split(' ')
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : '?';

  return (
    <header className="fixed top-0 left-0 lg:left-72 right-0 h-16 bg-surface-deep/90 backdrop-blur-xl z-40 px-space-md lg:px-space-lg flex items-center justify-between border-b border-border-subtle">
      {/* Left: Mobile hamburger + Playing now + Search */}
      <div className="flex items-center gap-space-sm lg:gap-space-lg flex-1 max-w-xl">
        {/* Mobile Hamburger */}
        <button
          onClick={onOpenMobileMenu}
          className="p-2 rounded-lg bg-surface-card text-on-surface-variant hover:text-on-surface lg:hidden border border-border-subtle"
          title="Open Menu"
          type="button"
        >
          <span className="material-symbols-outlined text-[20px]">menu</span>
        </button>

        {/* Live Active Player Counter */}
        <div
          className="hidden sm:flex items-center gap-2 px-space-sm py-1 rounded bg-surface-card border border-border-subtle flex-shrink-0"
          data-testid="online-counter"
          title={presenceError || (isConnected ? 'Live WebSocket presence' : 'Connecting to live server')}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              isConnected && onlineCount !== null
                ? 'bg-secondary animate-ping'
                : isConnecting
                ? 'bg-primary animate-pulse'
                : 'bg-error/70'
            }`}
          />
          <span className="font-label-notation text-xs text-on-surface-variant">
            {isConnected && onlineCount !== null ? (
              <>
                <strong className="text-on-surface font-semibold">
                  {onlineCount.toLocaleString()}
                </strong>{' '}
                {onlineCount === 1 ? 'Online' : 'Online'}
              </>
            ) : isConnecting ? (
              <span className="text-outline">Connecting...</span>
            ) : (
              <span className="text-error/90">
                {presenceError ? 'Server offline' : 'Online count unavailable'}
              </span>
            )}
          </span>
        </div>

        {/* Global Search Bar */}
        <div className="relative flex-1 max-w-md">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-outline text-[18px]">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search players, openings (e.g. Sicilian Defense)..."
            className="w-full pl-9 pr-4 py-1.5 rounded-lg bg-surface-card text-on-surface placeholder:text-outline font-body-sm text-xs sm:text-sm focus:outline-none focus:ring-1 focus:ring-primary/50 border border-border-subtle"
          />
        </div>
      </div>

      {/* Right: Quick actions & profile */}
      <div className="flex items-center gap-space-sm sm:gap-space-md">
        <button
          onClick={handleCreateGame}
          className="px-3 sm:px-space-md py-1.5 rounded bg-secondary-container hover:bg-secondary text-surface-deep font-title-md text-xs sm:text-sm font-semibold flex items-center gap-1.5 sm:gap-2 shadow-lg transition-all active:scale-95"
          type="button"
        >
          <span className="material-symbols-outlined text-[18px]">add</span>
          <span className="hidden sm:inline">Create Game</span>
          <span className="sm:hidden">New</span>
        </button>

        <div className="h-5 w-px bg-surface-container-high hidden sm:block" />

        {user ? (
          <div className="flex items-center gap-2 pl-space-xs">
            <div className="w-8 h-8 rounded-full bg-surface-elevated ring-1 ring-primary/40 flex items-center justify-center font-display font-bold text-xs text-primary">
              {initials}
            </div>
            <div className="hidden xl:flex flex-col text-left">
              <span className="font-body-md text-xs font-semibold text-on-surface leading-tight">
                {user.displayName}
              </span>
              <span className="font-label-notation text-[10px] text-gold-light uppercase">
                {user.title ? `${user.title} • ` : ''}
                {user.blitzRating} Blitz
              </span>
            </div>
            <button
              type="button"
              onClick={logout}
              className="p-1.5 rounded-lg bg-surface-card text-outline hover:text-error border border-border-subtle transition-colors"
              title="Sign Out"
            >
              <span className="material-symbols-outlined text-[18px]">logout</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => openAuthModal('login')}
              className="px-3 py-1.5 rounded-lg bg-surface-card hover:bg-surface-elevated text-on-surface font-title-md text-xs font-semibold border border-border-subtle transition-colors"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => openAuthModal('register')}
              className="hidden sm:inline-flex px-3 py-1.5 rounded-lg bg-primary/15 hover:bg-primary/25 text-primary font-title-md text-xs font-semibold border border-primary/30 transition-colors"
            >
              Register
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
