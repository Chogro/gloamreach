// Copies the game from ../Gloamreach into web/, the folder the desktop app ships.
// The game files are shared with the claude.ai version. That version loads Three.js from a CDN;
// the app ships its own copy instead (the "three" package, same version), so it also plays offline.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const game = path.join(root, '..', 'Gloamreach');
const web = path.join(root, 'web');
const threeDir = path.join(root, 'node_modules', 'three');
const threeVersion = JSON.parse(fs.readFileSync(path.join(threeDir, 'package.json'), 'utf8')).version;

fs.rmSync(web, { recursive: true, force: true });
fs.mkdirSync(path.join(web, 'src'), { recursive: true });

// index.html: point the import map at the bundled Three.js
let html = fs.readFileSync(path.join(game, 'index.html'), 'utf8');
const cdn = `https://cdn.jsdelivr.net/npm/three@${threeVersion}/`;
if (!html.includes(cdn + 'build/three.module.js') || !html.includes(cdn + 'examples/jsm/')) {
  throw new Error(`index.html does not load three@${threeVersion} from jsdelivr. Match the "three" version in package.json to the game's import map.`);
}
html = html.split(cdn).join('./vendor/three/');
fs.writeFileSync(path.join(web, 'index.html'), html);

// the game's modules
const src = path.join(game, 'src');
const modules = fs.readdirSync(src).filter((f) => f.endsWith('.js'));
for (const f of modules) fs.copyFileSync(path.join(src, f), path.join(web, 'src', f));

// Three.js core, plus every addon the game imports and whatever those import in turn
const vendor = path.join(web, 'vendor', 'three');
const copy = (rel) => {
  const to = path.join(vendor, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(threeDir, rel), to);
};
copy('build/three.module.js');
copy('LICENSE');
const queue = [];
for (const f of modules) {
  const text = fs.readFileSync(path.join(src, f), 'utf8');
  for (const m of text.matchAll(/from\s+['"]three\/addons\/([^'"]+)['"]/g)) queue.push('examples/jsm/' + m[1]);
}
const seen = new Set();
while (queue.length) {
  const rel = path.posix.normalize(queue.pop());
  if (seen.has(rel)) continue;
  seen.add(rel);
  copy(rel);
  const text = fs.readFileSync(path.join(threeDir, rel), 'utf8');
  for (const m of text.matchAll(/(?:from|import)\s*['"](\.{1,2}\/[^'"]+)['"]/g)) queue.push(path.posix.join(path.posix.dirname(rel), m[1]));
}

const icon = path.join(root, 'build', 'icon.png');
if (fs.existsSync(icon)) fs.copyFileSync(icon, path.join(web, 'icon.png'));
console.log(`Game copied into web/: ${modules.length} modules, Three.js ${threeVersion} with ${seen.size} addon files.`);
