const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const wwwDir = path.join(rootDir, 'www');

// Files/folders to ignore when copying into www/
const IGNORE = new Set([
  'node_modules',
  'dist',
  'www',
  'android',
  'scripts',
  '.git',
  '.github',
  'main.js',
  'preload.js',
  'package.json',
  'package-lock.json',
  'capacitor.config.json'
]);

function copyRecursive(src, dest) {
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (src === rootDir && IGNORE.has(entry)) continue;
      copyRecursive(path.join(src, entry), path.join(dest, entry));
    }
  } else {
    fs.copyFileSync(src, dest);
  }
}

// Wipe old www/ and rebuild fresh
if (fs.existsSync(wwwDir)) {
  fs.rmSync(wwwDir, { recursive: true, force: true });
}
fs.mkdirSync(wwwDir, { recursive: true });

for (const entry of fs.readdirSync(rootDir)) {
  if (IGNORE.has(entry)) continue;
  copyRecursive(path.join(rootDir, entry), path.join(wwwDir, entry));
}

// Ensure hub.html is also accessible as index.html inside www/
const hubPath = path.join(wwwDir, 'hub.html');
const indexPath = path.join(wwwDir, 'index.html');
if (fs.existsSync(hubPath) && !fs.existsSync(indexPath)) {
  fs.copyFileSync(hubPath, indexPath);
}

console.log('✓ Exported web files to www/');
