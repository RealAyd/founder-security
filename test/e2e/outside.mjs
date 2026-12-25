import { createServer } from 'node:http';
import { answer, pretendInternet, toResponse } from '../internet.ts';

/**
 * Serves the pretend internet to the app under test, so nothing in the browser tests ever touches a real website.
 * The whole address being asked for arrives as the path. A test adds a record of its own by posting to /add, and
 * changes a website that only it uses by posting to /set. Nothing in place of a page or a record takes it away.
 */
export function pretendOutside(port) {
  const internet = pretendInternet();
  const server = createServer(async (req, res) => {
    const pieces = [];
    for await (const piece of req) pieces.push(piece);
    const body = Buffer.concat(pieces).toString();
    if (req.url === '/add') {
      const { name, value } = JSON.parse(body);
      (internet.names[name] ??= []).push(value);
      return res.end();
    }
    if (req.url === '/set') {
      const changes = JSON.parse(body);
      for (const kind of ['names', 'pages', 'had', 'profiles']) for (const [at, value] of Object.entries(changes[kind] ?? {})) { if (value) internet[kind][at] = value; else delete internet[kind][at]; }
      return res.end();
    }
    const reply = toResponse(answer(internet, { url: new URL(decodeURIComponent(req.url.slice(1))), method: req.method, headers: new Headers(req.headers), body }, []), req.method);
    res.writeHead(reply.status, { ...Object.fromEntries(reply.headers), ...(reply.headers.has('set-cookie') ? { 'set-cookie': reply.headers.getSetCookie() } : {}) });
    return res.end(Buffer.from(await reply.arrayBuffer()));
  });
  return server.listen(port, '127.0.0.1');
}
