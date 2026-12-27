/** Serves dist/ with the headers in vercel.json and compression, as the host would. */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { brotliCompressSync, constants } from 'node:zlib';

const root = join(import.meta.dirname, '..');
const dist = join(root, 'dist');
const port = Number(process.argv[2] ?? 4220);
const { headers } = JSON.parse(readFileSync(join(root, '../vercel.json'), 'utf8')) as {
  headers: { source: string; headers: { key: string; value: string }[] }[];
};
const rules = headers.map((rule) => ({ ...rule, match: new RegExp(`^${rule.source}$`) }));
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};
const compressed = new Map<string, Buffer>();

createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url!, 'http://x').pathname));
  const named = join(dist, path);
  const file = named.startsWith(dist) && existsSync(named) && statSync(named).isDirectory() ? join(named, 'index.html') : named;
  if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) {
    response.writeHead(404).end('Not found');
    return;
  }
  response.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream');
  response.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  for (const rule of [...rules].reverse()) {
    if (rule.match.test(path)) for (const { key, value } of rule.headers) response.setHeader(key, value);
  }
  const { size, mtimeMs } = statSync(file);
  const etag = `"${size}-${mtimeMs}"`;
  response.setHeader('ETag', etag);
  response.setHeader('Vary', 'Accept-Encoding');
  if (request.headers['if-none-match'] === etag) {
    response.writeHead(304).end();
    return;
  }
  if (/\.(html|js|json|svg)$/.test(file) && /\bbr\b/.test(String(request.headers['accept-encoding']))) {
    const key = file + etag;
    if (!compressed.has(key)) {
      compressed.set(key, brotliCompressSync(readFileSync(file), { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }));
    }
    response.setHeader('Content-Encoding', 'br');
    response.end(compressed.get(key));
    return;
  }
  response.setHeader('Content-Length', size);
  createReadStream(file).pipe(response);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
