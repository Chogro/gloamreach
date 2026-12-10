// npm run release -- [patch|minor|major|none] ["What changed"]
// Raises the version (patch by default), builds the installer, saves the source to GitHub and
// publishes a GitHub release. Every installed copy of Gloamreach finds that release on its own,
// downloads it in the background and installs it the next time the game restarts.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
// npm is a .cmd script on Windows and needs a shell; git and gh run directly, so their
// arguments (notes, commit messages) keep their spaces intact.
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', shell: cmd === 'npm' && process.platform === 'win32' });
// The GitHub CLI installer adds gh to PATH only for windows opened after it, so fall back to its install folder.
const GH_DIR = 'C:\\Program Files\\GitHub CLI\\gh.exe';
const gh = process.platform === 'win32' && fs.existsSync(GH_DIR) ? GH_DIR : 'gh';
const pkgPath = path.join(root, 'package.json');
const readPkg = () => JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

const bump = process.argv[2] || 'patch';
const notes = process.argv[3] || 'New version of Gloamreach.';
const { owner, repo } = readPkg().build.publish[0];
if (!owner || owner === 'GITHUB_USER') throw new Error('Set build.publish[0].owner in package.json to your GitHub user name first.');

if (bump !== 'none') run('npm', ['version', bump, '--no-git-tag-version']);
const v = readPkg().version;
run('npm', ['run', 'dist']);

const exe = `dist/Gloamreach-Setup-${v}.exe`;
for (const f of [exe, `${exe}.blockmap`, 'dist/latest.yml']) {
  if (!fs.existsSync(path.join(root, f))) throw new Error(`Missing build output: ${f}`);
}
run('git', ['add', '-A']);
try { run('git', ['commit', '-m', `Gloamreach ${v}`, '-m', 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>']); } catch (e) { /* nothing new to commit */ }
run('git', ['push']);
run(gh, ['release', 'create', `v${v}`, exe, `${exe}.blockmap`, 'dist/latest.yml',
  '--repo', `${owner}/${repo}`, '--title', `Gloamreach ${v}`, '--notes', notes]);
console.log(`Released Gloamreach ${v}. Installed copies will update on their own.`);
