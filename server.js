const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');
const { Server } = require('socket.io');
const { randomBytes } = require('crypto');

const dev = process.env.NODE_ENV !== 'production';
const hostname = process.env.NODE_ENV === 'production' ? '0.0.0.0' : 'localhost';
const port = parseInt(process.env.PORT || '3000', 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer((req, res) => {
    const parsedUrl = parse(req.url, true);
    handle(req, res, parsedUrl);
  });

  const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });

  io.on('connection', (socket) => {
    socket.on('join:kitchen', () => {
      socket.join('kitchen');
    });
    socket.on('join:clients', () => {
      socket.join('clients');
    });
    socket.on('join:waiter', () => {
      socket.join('waiter');
    });
  });

  global.io = io;

  server.listen(port, () => {
    console.log(`> Ready on http://${hostname}:${port}`);
    startRateSync();
  });
});

/**
 * Tasa del dólar: el servidor la toma sola del BCV al arrancar y cada 30 min
 * (la lógica está en src/lib/bcv.ts; aquí solo el reloj). Se llama por HTTP
 * interno con una clave de un solo uso que no sale de este proceso.
 */
function startRateSync() {
  global.internalToken = randomBytes(24).toString('hex');
  const tick = async () => {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/internal/bcv`, {
        method: 'POST',
        headers: { 'x-internal-token': global.internalToken },
        signal: AbortSignal.timeout(60000),
      });
      const r = await res.json().catch(() => null);
      if (r?.changed) console.log(`[tasa] actualizada: Bs ${r.rate} (${r.source})`);
      else if (r?.error) console.warn('[tasa]', r.error);
    } catch (e) {
      console.warn('[tasa] no se pudo sincronizar:', e.message);
    }
  };
  setTimeout(tick, 8000);
  setInterval(tick, 30 * 60 * 1000).unref();
}
