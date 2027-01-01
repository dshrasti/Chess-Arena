import { create } from 'zustand';
import type { AuthSessionResponse, PublicUser } from '@chess-arena/shared';
import { apiRequest, getStoredToken, setStoredToken } from '../../lib/api';
import { usePresenceStore } from '../online/presenceStore';

export interface AuthState {
  user: PublicUser | null;
  token: string | null;
  isInitialized: boolean;
  isLoading: boolean;
  error: string | null;
  isAuthModalOpen: boolean;
  authMode: 'login' | 'register';

  init: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<void>;
  register: (input: {
    username: string;
    email: string;
    password: string;
    displayName?: string;
    country?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  openAuthModal: (mode?: 'login' | 'register') => void;
  closeAuthModal: () => void;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: getStoredToken(),
  isInitialized: false,
  isLoading: false,
  error: null,
  isAuthModalOpen: false,
  authMode: 'login',

  init: async () => {
    if (get().isInitialized) return;
    const token = getStoredToken();
    if (!token) {
      set({ isInitialized: true, user: null, token: null });
      return;
    }

    set({ isLoading: true });
    try {
      const data = await apiRequest<{ user: PublicUser }>('/api/auth/me', { token });
      usePresenceStore.getState().setUserId(data.user.id);
      set({ user: data.user, token, isLoading: false, isInitialized: true, error: null });
    } catch (err: any) {
      // Only clear token on auth rejection (401); keep it if backend is temporarily offline
      if (err?.statusCode === 401) {
        setStoredToken(null);
        usePresenceStore.getState().setUserId(null);
        set({ user: null, token: null, isLoading: false, isInitialized: true });
      } else {
        set({ isLoading: false, isInitialized: true });
      }
    }
  },

  login: async (identifier, password) => {
    set({ isLoading: true, error: null });
    try {
      const data = await apiRequest<AuthSessionResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
        token: null,
      });
      setStoredToken(data.token);
      usePresenceStore.getState().setUserId(data.user.id);
      set({
        user: data.user,
        token: data.token,
        isLoading: false,
        isAuthModalOpen: false,
        error: null,
      });
    } catch (err: any) {
      set({ isLoading: false, error: err?.message || 'Sign in failed' });
      throw err;
    }
  },

  register: async (input) => {
    set({ isLoading: true, error: null });
    try {
      const data = await apiRequest<AuthSessionResponse>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(input),
        token: null,
      });
      setStoredToken(data.token);
      usePresenceStore.getState().setUserId(data.user.id);
      set({
        user: data.user,
        token: data.token,
        isLoading: false,
        isAuthModalOpen: false,
        error: null,
      });
    } catch (err: any) {
      set({ isLoading: false, error: err?.message || 'Registration failed' });
      throw err;
    }
  },

  logout: async () => {
    const token = get().token;
    if (token) {
      try {
        await apiRequest('/api/auth/logout', { method: 'POST', token });
      } catch {
        // Proceed with local sign-out even if server unreachable
      }
    }
    setStoredToken(null);
    usePresenceStore.getState().setUserId(null);
    set({ user: null, token: null, error: null });
  },

  refreshUser: async () => {
    const token = get().token;
    if (!token) return;
    try {
      const data = await apiRequest<{ user: PublicUser }>('/api/auth/me', { token });
      set({ user: data.user });
    } catch {
      // Ignore silent refresh error
    }
  },

  openAuthModal: (mode = 'login') => {
    set({ isAuthModalOpen: true, authMode: mode, error: null });
  },

  closeAuthModal: () => {
    set({ isAuthModalOpen: false, error: null });
  },

  clearError: () => set({ error: null }),
}));
