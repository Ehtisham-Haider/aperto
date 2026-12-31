import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname);
const dist = path.join(root, 'dist');
const files = [
  'manifest.json',
  'background.js',
  'content-youtube.js',
  'content-instagram.js',
  'content-sites.js',
  'popup.html',
  'popup.js',
  'options.html',
  'options.js',
];

for (const file of files) {
  const src = path.join(root, file);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing extension file: ${file}`);
  }
}

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
if (manifest.manifest_version !== 3) {
  throw new Error('Expected manifest_version 3');
}

if (!process.argv.includes('--check')) {
  fs.mkdirSync(dist, { recursive: true });
  for (const file of files) {
    fs.copyFileSync(path.join(root, file), path.join(dist, file));
  }
  console.log(`Built @aperto/extension to ${dist} (${files.length} files)`);
} else {
  console.log('@aperto/extension manifest & files validated.');
}
