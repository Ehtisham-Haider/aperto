import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';

const root = path.resolve(import.meta.dirname);
const dist = path.join(root, 'dist');
const files = ['index.html', 'styles.css', 'app.js'];

for (const f of files) {
  if (!fs.existsSync(path.join(root, f))) throw new Error(`Missing desktop file: ${f}`);
}

if (process.argv.includes('--check')) {
  console.log('@aperto/desktop files validated.');
  process.exit(0);
}

fs.mkdirSync(dist, { recursive: true });
for (const f of files) fs.copyFileSync(path.join(root, f), path.join(dist, f));
console.log(`Built @aperto/desktop to ${dist} (${files.length} files)`);

if (process.argv.includes('--serve')) {
  const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript' };
  const server = http.createServer((req, res) => {
    const file = req.url === '/' ? 'index.html' : req.url.slice(1);
    const full = path.join(dist, file);
    if (!fs.existsSync(full)) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(full)] || 'text/plain' });
    fs.createReadStream(full).pipe(res);
  });
  server.listen(4174, () => console.log('Aperto Desktop UI running at http://localhost:4174'));
}
