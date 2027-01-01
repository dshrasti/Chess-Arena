import { create } from 'zustand';

export interface PresenceState {
  onlineCount: number | null;
  isConnected: boolean;
  isConnecting: boolean;
  error: string | null;
  sessionId: string;
  userId: string | null;
  statsVersion: number;
  tournamentVersion: number;
  init: () => void;
  disconnect: () => void;
  setUserId: (id: string | null) => void;
}

const STORAGE_SESSION_KEY = 'chess_arena_session_id';

function getOrCreateSessionId(): string {
  if (typeof window === 'undefined') return 'server_session';
  try {
    let id = localStorage.getItem(STORAGE_SESSION_KEY);
    if (!id || id.trim() === '') {
      id = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `guest_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      localStorage.setItem(STORAGE_SESSION_KEY, id);
    }
    return id;
  } catch {
    return `session_${Date.now()}`;
  }
}

function getWsBaseUrl(): string {
  if (typeof window === 'undefined') return 'ws://127.0.0.1:3001/ws';
  const custom = (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_WS_URL;
  if (custom) {
    if (custom.startsWith('/')) {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${protocol}//${window.location.host}${custom}`;
    }
    return custom;
  }

  // Default to same-origin /ws so Vite dev proxy (and reverse proxies) work cleanly
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

let socket: WebSocket | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempts = 0;
let isExplicitlyClosed = false;

export const usePresenceStore = create<PresenceState>((set, get) => ({
  onlineCount: null,
  isConnected: false,
  isConnecting: false,
  error: null,
  sessionId: getOrCreateSessionId(),
  userId: null,
  statsVersion: 0,
  tournamentVersion: 0,

  init: () => {
    if (typeof window === 'undefined') return;
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    isExplicitlyClosed = false;
    const { sessionId, userId } = get();

    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    set({ isConnecting: true, error: null });

    const baseUrl = getWsBaseUrl();
    let wsUrl: URL;
    try {
      wsUrl = new URL(baseUrl);
    } catch {
      set({ isConnected: false, isConnecting: false, error: 'Invalid WebSocket URL configuration' });
      return;
    }

    wsUrl.searchParams.set('sessionId', sessionId);
    if (userId) {
      wsUrl.searchParams.set('userId', userId);
    }

    try {
      socket = new WebSocket(wsUrl.toString());

      socket.onopen = () => {
        reconnectAttempts = 0;
        set({ isConnected: true, isConnecting: false, error: null });

        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping', timestamp: Date.now() }));
          }
        }, 25000);
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'presence.update' && typeof data.count === 'number') {
            set({ onlineCount: data.count });
          } else if (data.type === 'stats.update') {
            set((s) => ({ statsVersion: s.statsVersion + 1 }));
          } else if (data.type === 'tournament.update') {
            set((s) => ({ tournamentVersion: s.tournamentVersion + 1 }));
          }
        } catch {
          // Ignore invalid JSON payloads
        }
      };

      socket.onclose = () => {
        set((s) => ({
          isConnected: false,
          isConnecting: false,
          onlineCount: null,
          error: s.error || 'Live server disconnected',
        }));
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }

        if (!isExplicitlyClosed) {
          reconnectAttempts++;
          const delay = Math.min(1000 * Math.pow(1.5, reconnectAttempts), 10000) + Math.random() * 500;
          reconnectTimer = setTimeout(() => {
            get().init();
          }, delay);
        }
      };

      socket.onerror = () => {
        set({
          isConnected: false,
          isConnecting: false,
          onlineCount: null,
          error: 'Could not connect to live server',
        });
      };
    } catch (err: any) {
      set({
        isConnected: false,
        isConnecting: false,
        onlineCount: null,
        error: err?.message || 'WebSocket connection failed',
      });
    }
  },

  disconnect: () => {
    isExplicitlyClosed = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    if (socket) {
      socket.close();
      socket = null;
    }
    set({ isConnected: false, isConnecting: false, onlineCount: null });
  },

  setUserId: (newUserId) => {
    set({ userId: newUserId });
    if (socket && socket.readyState === WebSocket.OPEN) {
      const { sessionId } = get();
      socket.send(
        JSON.stringify({
          type: 'presence.join',
          sessionId,
          userId: newUserId || undefined,
        })
      );
    }
  },
}));

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    usePresenceStore.getState().init();
  });
  window.addEventListener('offline', () => {
    usePresenceStore.getState().disconnect();
  });
}
