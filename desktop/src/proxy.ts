import http from 'http';

export interface ProxyOptions {
  host?: string;
  port: number;
  apiPort: number;
  webPort: number;
}

export function startProxy(options: ProxyOptions): Promise<http.Server> {
  const host = options.host ?? '127.0.0.1';
  const { port, apiPort, webPort } = options;

  const server = http.createServer((req, res) => {
    const url = req.url ?? '/';
    const isApi = url === '/api' || url.startsWith('/api/') || url === '/health' || url.startsWith('/health?');
    const targetPort = isApi ? apiPort : webPort;

    const headers = {
      ...req.headers,
      host: `127.0.0.1:${targetPort}`,
      'x-forwarded-host': `127.0.0.1:${port}`,
      'x-forwarded-proto': 'http',
      'x-forwarded-port': String(port),
      'x-real-ip': req.socket.remoteAddress ?? '127.0.0.1',
    };

    const upstream = http.request(
      {
        host: '127.0.0.1',
        port: targetPort,
        method: req.method,
        path: url,
        headers,
      },
      (upstreamRes) => {
        const responseHeaders = { ...upstreamRes.headers };

        // Rewrite internal redirects so they stay on the public loopback origin.
        const location = responseHeaders.location;
        if (typeof location === 'string') {
          responseHeaders.location = location
            .replace(`http://127.0.0.1:${webPort}`, `http://127.0.0.1:${port}`)
            .replace(`http://localhost:${webPort}`, `http://127.0.0.1:${port}`)
            .replace(`http://127.0.0.1:${apiPort}`, `http://127.0.0.1:${port}`);
        }

        res.writeHead(upstreamRes.statusCode ?? 502, responseHeaders);
        upstreamRes.pipe(res);
      },
    );

    upstream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
      }
      res.end('cpak service is not available yet');
    });

    req.pipe(upstream);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve(server));
  });
}
