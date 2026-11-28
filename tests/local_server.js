// Serves the app on this computer for browser tests: the real page, the real screens, and the real backend/Code.gs
// running against the in-memory stand-in sheet of made-up people.   node tests/local_server.js [port]
// /__mail returns the emails "sent" so a test can read the sign-in code. That address exists only here.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { run, freshBook } = require('./standin.js');

function make() {
  const bundle = fs.readFileSync(path.join(__dirname, '..', 'out', 'bundle.json'), 'utf8');
  const book = freshBook(bundle);
  const g = run(book);
  const page = fs.readFileSync(path.join(__dirname, '..', 'page', 'index.html'), 'utf8').replace('PUT_THE_WEB_APP_URL_HERE', '/exec');
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
    if (url.pathname === '/exec' && req.method === 'GET') return send(200, 'application/json', JSON.stringify(g.get(Object.fromEntries(url.searchParams))));
    if (url.pathname === '/exec' && req.method === 'POST') {
      let body = '';
      req.on('data', c => { body += c; });
      req.on('end', () => send(200, 'application/json', JSON.stringify(g.post(body))));
      return;
    }
    if (url.pathname === '/__mail') return send(200, 'application/json', JSON.stringify(book.mail));
    if (url.pathname === '/' || url.pathname === '/index.html') return send(200, 'text/html; charset=utf-8', page);
    send(404, 'text/plain', 'not found');
  });
  return { server, book, g };
}
module.exports = { make };
if (require.main === module) {
  const port = +process.argv[2] || 8765;
  make().server.listen(port, '127.0.0.1', () => console.log('Serving at Trinity (made-up people) on http://127.0.0.1:' + port));
}
