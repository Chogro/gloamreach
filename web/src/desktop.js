// Desktop apps. Installed from Claude, the game gets its own window and icon. The standalone
// Windows app (window.glDesktop, from its preload script) shows its version, offers a restart once
// an update has downloaded, and can quit. In a plain browser none of this shows.
import { drawIcon } from './icon.js';

const $ = id => document.getElementById(id);

export async function initDesktop(onQuit) {
  if (window.glDesktop) { standalone(window.glDesktop, onQuit); return; }
  try {
    for (let i = 0; i < 20 && !(window.claude && window.claude.use); i++) await new Promise(r => setTimeout(r, 200));
    if (!(window.claude && window.claude.use)) return;
    const d = await window.claude.use('desktop'); if (!d) return;
    if (d.window || d.fs) {
      // running as the installed app
      try { d.app.dock.setIcon(drawIcon()).catch(() => { }); } catch (e) { }
      const want = { width: 1280, height: 800, minWidth: 960, minHeight: 600, backgroundColor: '#050403' }, key = JSON.stringify(want);
      let done = true;
      try { done = localStorage.getItem('gloamreach.window') === key; if (!done) localStorage.setItem('gloamreach.window', key); } catch (e) { }
      if (!done && d.window) d.window.setOptions(want).catch(() => { });
      return;
    }
    if (!d.install) return;
    const box = $('appBox'), b = $('btnApp'), msg = $('appMsg');
    const offer = st => {
      box.hidden = !(st === 'available' || st === 'installed'); b.hidden = false;
      if (st === 'available') { b.textContent = 'Install as app'; b.dataset.m = 'request'; msg.textContent = 'Gives Gloamreach its own window and icon on this computer. It updates itself whenever a new version comes out.'; }
      else if (st === 'installed') { msg.textContent = 'Gloamreach is installed on this computer.'; if (d.install.open) { b.textContent = 'Open the app'; b.dataset.m = 'open'; } else b.hidden = true; }
    };
    b.addEventListener('click', () => {
      const m = b.dataset.m; if (!m || !d.install[m]) return;
      d.install[m]().then(r => {
        if (r === 'installed') offer('installed');
        else if (r === 'failed' || r === 'unavailable') msg.textContent = "That did not work. You can also install it from this page's menu in the Claude desktop app.";
      }).catch(() => { });
    });
    offer(await d.install.state());
  } catch (e) { }
}

function standalone(D, onQuit) {
  const box = $('appBox'), b = $('btnApp'), msg = $('appMsg'), q = $('btnQuit');
  b.hidden = true; b.addEventListener('click', () => { if (onQuit) onQuit(); D.restart(); });
  if (q && D.quit) { q.hidden = false; q.addEventListener('click', () => { if (onQuit) onQuit(); D.quit(); }); }
  try { D.getVersion().then(v => { if (!b.hidden) return; box.hidden = false; msg.textContent = `Version ${v}. New versions download on their own.`; }).catch(() => { }); } catch (e) { }
  try {
    D.onUpdate(s => {
      if (!s) return; box.hidden = false;
      if (s.type === 'ready') { b.hidden = false; b.textContent = 'Restart to update'; msg.textContent = `Version ${s.version} is ready. It installs when you restart or close the game.`; }
      else if (s.type === 'available' && b.hidden) msg.textContent = `Downloading version ${s.version}.`;
    });
  } catch (e) { }
}
