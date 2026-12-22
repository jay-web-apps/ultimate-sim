// Stamp a new version before each deploy: node tools/stamp.mjs
// Writes src/version.js (what the running page thinks it is) and version.json
// (what the server says is latest, plus every file a refresh must re-download).
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const walk = (d) => readdirSync(join(root, d)).flatMap((n) => (statSync(join(root, d, n)).isDirectory() ? walk(`${d}/${n}`) : [`${d}/${n}`]));
const version = new Date().toISOString().slice(0, 16).replace('T', ' ') + 'Z';
const files = ['./', 'index.html', 'game.html', 'break.html', 'set.html', 'play.html', ...walk('css'), ...walk('src')];
writeFileSync(join(root, 'src/version.js'), `export const VERSION = '${version}';\n`);
writeFileSync(join(root, 'version.json'), JSON.stringify({ version, files }, null, 2) + '\n');
console.log('stamped', version, `(${files.length} files)`);
