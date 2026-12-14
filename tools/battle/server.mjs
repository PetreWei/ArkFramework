import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { begin, catalog } from './engine.mjs';

const page = readFileSync(new URL('index.html', import.meta.url));
const key = '/' + randomUUID();
let battle,
  origin,
  timer,
  busy = false;
function touch() {
  clearTimeout(timer);
  timer = setTimeout(() => server.close(), 10 * 60_000);
}
const server = http.createServer(async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; connect-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'",
  );
  if (req.url !== key || 'http://' + req.headers.host !== origin) return res.writeHead(404).end();
  if (req.method === 'GET') {
    touch();
    return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page);
  }
  if (
    req.method !== 'POST' ||
    req.headers.origin !== origin ||
    req.headers['content-type'] !== 'application/json'
  )
    return res.writeHead(403).end();
  if (busy) return res.writeHead(409).end();
  busy = true;
  try {
    let body = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 8192) throw Error('请求过长');
    }
    touch();
    const msg = JSON.parse(body);
    let out;
    if (msg.type === 'catalog') out = catalog;
    else if (msg.type === 'begin') {
      battle = await begin(msg.id, msg.team);
      out = battle.initial;
    } else if (msg.type === 'step' && battle) out = battle.advance(msg.frames, msg.action);
    else throw Error('请先选择关卡');
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(out));
  } catch (err) {
    res.writeHead(400, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: err.message }));
  } finally {
    busy = false;
  }
});
server.listen(0, '127.0.0.1', () => {
  origin = 'http://127.0.0.1:' + server.address().port;
  const url = origin + key;
  touch();
  console.log(url);
  if (!process.argv.includes('--no-open'))
    execFile(join(process.env.SystemRoot, 'System32', 'rundll32.exe'), ['url.dll,FileProtocolHandler', url]);
});
