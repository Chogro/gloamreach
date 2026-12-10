// Run with Electron (npm run icon): draws the game's own emblem, the same drawing the claude.ai
// version uses (../Gloamreach/src/icon.js), and saves it as build/icon.png for the installer and window.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', '..', 'Gloamreach', 'src', 'icon.js'), 'utf8')
  .replace(/^export\s+/m, '');
if (!src.includes('function drawIcon(')) throw new Error('drawIcon() not found in icon.js');

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false });
  await w.loadURL('data:text/html,<!DOCTYPE html><title>icon</title>');
  const url = await w.webContents.executeJavaScript(`${src};drawIcon(512)`);
  const out = path.join(__dirname, '..', 'build', 'icon.png');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
  console.log('Saved', out);
  app.quit();
});
