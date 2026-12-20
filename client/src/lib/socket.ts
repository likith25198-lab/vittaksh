import { io, type Socket } from 'socket.io-client';

export function createMarketSocket(token?: string | null): Socket {
  return io(window.location.origin, {
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 8000,
    auth: token ? { token } : undefined,
  });
}
