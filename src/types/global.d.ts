import { Server as SocketIOServer } from 'socket.io';

declare global {
  var io: SocketIOServer | undefined;
  /** Clave que genera server.js para sus llamadas internas (tasa del BCV). */
  var internalToken: string | undefined;
}

export {};
