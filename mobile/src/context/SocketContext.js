import { createContext, useContext, useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { AppState } from 'react-native';
import { io } from 'socket.io-client';
import Constants from 'expo-constants';
import { useAuth } from './AuthContext';
import { useDatabase } from './DatabaseContext';
import api from '../services/api';
import { register as registerSocketSync, unregister as unregisterSocketSync } from '../services/socketSyncHandler';
import { processQueue } from '../services/syncQueue';
import notificationService from '../services/notifications';

const SocketContext = createContext(null);

const SOCKET_URL = Constants.expoConfig?.extra?.socketUrl || 'http://localhost:3001';
const RECONNECT_DELAY = 1000;
const MAX_RECONNECT_ATTEMPTS = 5;

export function SocketProvider({ children }) {
  const { isAuthenticated, isOffline } = useAuth();
  const { isReady: dbReady } = useDatabase();
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState(null);
  const reconnectAttempts = useRef(0);
  const reconnectTimeout = useRef(null);
  const refreshingToken = useRef(false);

  useEffect(() => {
    // Don't connect if not authenticated, no token, or offline
    if (!isAuthenticated || !api.accessToken || isOffline) {
      return;
    }

    // Clear any pending reconnect
    if (reconnectTimeout.current) {
      clearTimeout(reconnectTimeout.current);
      reconnectTimeout.current = null;
    }

    const newSocket = io(SOCKET_URL, {
      auth: (cb) => {
        // Always get the latest token
        cb({ token: api.accessToken });
      },
      transports: ['websocket', 'polling'],
      reconnection: true,
      // Never give up. With a finite cap the manager stops for good after a
      // few failed attempts (~20s in a tunnel, or a server deploy) and nothing
      // restarted it: no live messages or badges until the app was killed.
      reconnectionAttempts: Infinity,
      reconnectionDelay: RECONNECT_DELAY,
      reconnectionDelayMax: 10000,
    });

    const scheduleReconnect = () => {
      if (reconnectTimeout.current) clearTimeout(reconnectTimeout.current);
      reconnectTimeout.current = setTimeout(() => {
        reconnectTimeout.current = null;
        if (!newSocket.connected) newSocket.connect();
      }, 5000);
    };

    newSocket.on('connect', () => {
      setConnected(true);
      setError(null);
      reconnectAttempts.current = 0;
    });

    newSocket.on('disconnect', (reason) => {
      setConnected(false);
      if (reason === 'io server disconnect') {
        // Server kicked us — likely stale token. Try refreshing and reconnecting.
        (async () => {
          if (refreshingToken.current || !api.refreshToken) return;
          refreshingToken.current = true;
          try {
            const refreshed = await api.refreshAccessToken();
            if (refreshed) {
              newSocket.connect(); // Reconnect with fresh token
            }
          } catch {} finally {
            refreshingToken.current = false;
          }
        })();
      }
    });

    // Listen for badge updates from server (when messages are marked as read)
    // iOS HIG: Badge should update immediately when unread count changes
    newSocket.on('badge:update', ({ count }) => {
      notificationService.setBadgeCount(count);
    });

    newSocket.on('connect_error', async (socketError) => {
      setConnected(false);
      reconnectAttempts.current++;

      if (socketError.message?.includes('Authentication') || socketError.message?.includes('token')) {
        if (refreshingToken.current) return;
        refreshingToken.current = true;
        try {
          const refreshed = await api.refreshAccessToken();
          if (refreshed) {
            reconnectAttempts.current = 0;
            // Must reconnect explicitly: when the server's auth middleware
            // rejects the handshake, socket.io-client destroys the socket
            // before emitting connect_error and does NOT auto-reconnect.
            if (!newSocket.connected) newSocket.connect();
          } else if (!api.refreshToken) {
            // Tokens were definitively cleared (server rejected refresh token)
            setError('Session expired');
          } else {
            // Refresh failed for a transient reason (network / 5xx) and the
            // tokens are intact — same dead-socket situation, so try again.
            scheduleReconnect();
          }
        } catch {
          scheduleReconnect();
        } finally {
          refreshingToken.current = false;
        }
      } else if (reconnectAttempts.current >= MAX_RECONNECT_ATTEMPTS) {
        setError('Connection failed after multiple attempts');
      }
    });

    // Belt and braces: coming back to the foreground with a socket that is
    // neither connected nor trying to be, kick it.
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !newSocket.connected && !newSocket.active) {
        newSocket.connect();
      }
    });

    setSocket(newSocket);

    return () => {
      if (reconnectTimeout.current) {
        clearTimeout(reconnectTimeout.current);
      }
      appStateSub.remove();
      newSocket.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [isAuthenticated, isOffline]);

  // Register socket → SQLite sync separately so dbReady changes don't tear down the socket
  useEffect(() => {
    if (socket && connected && dbReady) {
      registerSocketSync(socket);
      processQueue().catch(() => {});
      return () => unregisterSocketSync(socket);
    }
  }, [socket, connected, dbReady]);

  const joinChannel = useCallback((channelId) => {
    if (socket) socket.emit('channel:join', channelId);
  }, [socket]);

  const leaveChannel = useCallback((channelId) => {
    if (socket) socket.emit('channel:leave', channelId);
  }, [socket]);

  const startTyping = useCallback((channelId) => {
    if (socket) socket.emit('typing:start', channelId);
  }, [socket]);

  const stopTyping = useCallback((channelId) => {
    if (socket) socket.emit('typing:stop', channelId);
  }, [socket]);

  const joinWorkspace = useCallback((workspaceId) => {
    if (socket) socket.emit('workspace:join', workspaceId);
  }, [socket]);

  const clearError = useCallback(() => setError(null), []);

  const value = useMemo(() => ({
    socket,
    connected,
    error,
    joinChannel,
    leaveChannel,
    startTyping,
    stopTyping,
    joinWorkspace,
    clearError,
  }), [socket, connected, error, joinChannel, leaveChannel, startTyping, stopTyping, joinWorkspace, clearError]);

  return (
    <SocketContext.Provider value={value}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  const context = useContext(SocketContext);
  if (!context) {
    throw new Error('useSocket must be used within a SocketProvider');
  }
  return context;
}

export default SocketContext;
