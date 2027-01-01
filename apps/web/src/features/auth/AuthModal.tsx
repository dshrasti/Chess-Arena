import React, { useState } from 'react';
import { useAuthStore } from './authStore';

export const AuthModal: React.FC = () => {
  const {
    isAuthModalOpen,
    authMode,
    isLoading,
    error,
    closeAuthModal,
    openAuthModal,
    login,
    register,
    clearError,
  } = useAuthStore();

  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [country, setCountry] = useState('');

  if (!isAuthModalOpen) return null;

  const isLogin = authMode === 'login';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (isLogin) {
        await login(identifier, password);
      } else {
        await register({
          username,
          email,
          password,
          displayName: displayName.trim() || undefined,
          country: country.trim() || undefined,
        });
      }
      setPassword('');
    } catch {
      // Error displayed from store
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={closeAuthModal}
    >
      <div
        className="w-full max-w-md rounded-2xl bg-surface-card border border-border-subtle shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-space-lg py-space-md bg-surface-elevated/60 border-b border-border-subtle flex items-center justify-between">
          <div>
            <h2 className="font-headline-lg text-xl font-bold text-primary">
              {isLogin ? 'Sign In to Chess Arena' : 'Create Player Account'}
            </h2>
            <p className="font-body-sm text-xs text-outline mt-0.5">
              {isLogin
                ? 'Track real stats, join tournaments, and save games.'
                : 'Your account is stored in the Chess Arena database.'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            className="p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container-high transition-colors"
            title="Close"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-space-lg space-y-space-md">
          {error && (
            <div className="p-3 rounded-lg bg-error-container/30 border border-error/40 text-error text-xs font-label-notation flex items-start gap-2">
              <span className="material-symbols-outlined text-[16px] flex-shrink-0 mt-0.5">error</span>
              <span>{error}</span>
            </div>
          )}

          {isLogin ? (
            <div>
              <label className="block font-label-notation text-[11px] uppercase tracking-wider text-outline mb-1">
                Username or Email
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  clearError();
                }}
                placeholder="grandmaster or you@example.com"
                className="w-full px-3 py-2 rounded-lg bg-surface-deep text-on-surface border border-border-subtle text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-space-sm">
                <div>
                  <label className="block font-label-notation text-[11px] uppercase tracking-wider text-outline mb-1">
                    Username *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={32}
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      clearError();
                    }}
                    placeholder="kasparov_fan"
                    className="w-full px-3 py-2 rounded-lg bg-surface-deep text-on-surface border border-border-subtle text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
                <div>
                  <label className="block font-label-notation text-[11px] uppercase tracking-wider text-outline mb-1">
                    Country (ISO)
                  </label>
                  <input
                    type="text"
                    maxLength={3}
                    value={country}
                    onChange={(e) => setCountry(e.target.value.toUpperCase())}
                    placeholder="IND"
                    className="w-full px-3 py-2 rounded-lg bg-surface-deep text-on-surface border border-border-subtle text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div>
                <label className="block font-label-notation text-[11px] uppercase tracking-wider text-outline mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  maxLength={64}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Optional display name"
                  className="w-full px-3 py-2 rounded-lg bg-surface-deep text-on-surface border border-border-subtle text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div>
                <label className="block font-label-notation text-[11px] uppercase tracking-wider text-outline mb-1">
                  Email *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearError();
                  }}
                  placeholder="player@example.com"
                  className="w-full px-3 py-2 rounded-lg bg-surface-deep text-on-surface border border-border-subtle text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </>
          )}

          <div>
            <label className="block font-label-notation text-[11px] uppercase tracking-wider text-outline mb-1">
              Password *
            </label>
            <input
              type="password"
              required
              minLength={isLogin ? 1 : 6}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                clearError();
              }}
              placeholder={isLogin ? 'Enter password' : 'Minimum 6 characters'}
              className="w-full px-3 py-2 rounded-lg bg-surface-deep text-on-surface border border-border-subtle text-sm focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-2.5 rounded-xl bg-secondary-container hover:bg-secondary text-surface-deep font-title-md text-sm font-bold transition-all shadow-lg disabled:opacity-50"
          >
            {isLoading
              ? isLogin
                ? 'Signing In...'
                : 'Creating Account...'
              : isLogin
              ? 'Sign In'
              : 'Create Account'}
          </button>

          <div className="text-center pt-1 text-xs text-outline">
            {isLogin ? (
              <>
                New to Chess Arena?{' '}
                <button
                  type="button"
                  onClick={() => openAuthModal('register')}
                  className="text-primary hover:text-gold-light font-semibold underline"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  className="text-primary hover:text-gold-light font-semibold underline"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
