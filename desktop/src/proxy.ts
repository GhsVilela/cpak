import fs from 'fs';
import http from 'http';
import path from 'path';

export interface ProxyOptions {
  host?: string;
  port: number;
  apiPort: number;
  webPort?: number;
  staticDir?: string;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

function serveStatic(staticDir: string, req: http.IncomingMessage, res: http.ServerResponse): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Method not allowed');
    return;
  }

  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }

  const relative = pathname.replace(/^\/+/, '');
  const safePath = path.normalize(relative).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(staticDir, safePath);

  if (!filePath.startsWith(staticDir)) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  if (pathname.endsWith('/')) {
    filePath = path.join(filePath, 'index.html');
  } else if (!path.extname(filePath)) {
    const directoryIndex = path.join(filePath, 'index.html');
    const htmlFile = `${filePath}.html`;
    if (fs.existsSync(directoryIndex)) {
      filePath = directoryIndex;
    } else if (fs.existsSync(htmlFile)) {
      filePath = htmlFile;
    }
  }

  fs.stat(filePath, (error, stat) => {
    if (error || !stat.isFile()) {
      const notFound = path.join(staticDir, '404.html');
      if (fs.existsSync(notFound)) {
        fs.readFile(notFound, (readError, body) => {
          if (readError) {
            res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
            res.end('Not found');
            return;
          }
          res.writeHead(404, { 'content-type': MIME_TYPES['.html'] });
          res.end(req.method === 'HEAD' ? undefined : body);
        });
      } else {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not found');
      }
      return;
    }

    const contentType = MIME_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
    const isImmutable = pathname.startsWith('/_next/static/');
    res.writeHead(200, {
      'content-type': contentType,
      'content-length': stat.size,
      'cache-control': isImmutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      }
      res.end('Failed to read file');
    });
    stream.pipe(res);
  });
}

export function startProxy(options: ProxyOptions): Promise<http.Server> {
  const host = options.host ?? '127.0.0.1';
  const { port, apiPort, webPort, staticDir } = options;

  if (!staticDir && !webPort) {
    throw new Error('startProxy requires either a static directory or a frontend port');
  }

  const server = http.createServer((req, res) => {
    const url = req.url ?? '/';
    const isApi = url === '/api' || url.startsWith('/api/') || url === '/health' || url.startsWith('/health?');

    if (!isApi && staticDir) {
      serveStatic(staticDir, req, res);
      return;
    }

    const targetPort = isApi ? apiPort : webPort!;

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
            .replace(`http://127.0.0.1:${targetPort}`, `http://127.0.0.1:${port}`)
            .replace(`http://localhost:${targetPort}`, `http://127.0.0.1:${port}`)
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
