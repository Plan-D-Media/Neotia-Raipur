// Static server for the approved design files, so Playwright can screenshot them
// next to the built pages. Read-only; serves only from the design folder.
const http = require('http'); const fs = require('fs'); const path = require('path');
// Default root: the approved design files, which live in the git-ignored import/ folder.
const ROOT = path.resolve(process.argv[2] || path.join(__dirname, '..', '..', '..', 'import', 'redesign'));
const PORT = Number(process.argv[3] || 3200);
const TYPES = { '.html':'text/html; charset=utf-8', '.js':'text/javascript', '.css':'text/css',
  '.webp':'image/webp', '.png':'image/png', '.jpg':'image/jpeg', '.avif':'image/avif', '.svg':'image/svg+xml' };
http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]);
  const file = path.resolve(path.join(ROOT, rel));
  if (!file.startsWith(ROOT)) { res.writeHead(403).end('no'); return; }
  fs.stat(file, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
}).listen(PORT, () => console.log('design server on ' + PORT + ' root ' + ROOT));
