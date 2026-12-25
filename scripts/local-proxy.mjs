// Ersatz für Caddy bei scripts/local-ci.sh: Port 8080 leitet /api, /.well-known/oauth-* und /collab (auch WebSocket)
// an die API (4000) und alles andere an die Web-App (3000) weiter.
import http from 'node:http';
import net from 'node:net';

const target = (url) => (/^\/(api|collab|\.well-known\/oauth-)/.test(url) ? 4000 : 3000);

const server = http.createServer((req, res) => {
  const upstream = http.request(
    {
      host: '127.0.0.1',
      port: target(req.url),
      path: req.url,
      method: req.method,
      headers: req.headers,
    },
    (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    },
  );
  upstream.on('error', () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
});

server.on('upgrade', (req, socket, head) => {
  const upstream = net.connect(target(req.url), '127.0.0.1', () => {
    const headers = Object.entries(req.headers)
      .map(([k, v]) => `${k}: ${v}`)
      .join('\r\n');
    upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n${headers}\r\n\r\n`);
    upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});

server.listen(8080, '127.0.0.1');
