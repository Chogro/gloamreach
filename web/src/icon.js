// The game's emblem: a sword before a lantern glow. Drawn on a canvas so the claude.ai app, the
// Windows app and its installer all share one picture (the desktop project's make-icon script runs this).
export function drawIcon(size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), k = size / 512;
  g.scale(k, k);
  const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  // backdrop
  rr(16, 16, 480, 480, 104);
  let gr = g.createRadialGradient(256, 210, 20, 256, 256, 330);
  gr.addColorStop(0, '#3a2c1c'); gr.addColorStop(0.45, '#17130f'); gr.addColorStop(1, '#070605');
  g.fillStyle = gr; g.fill();
  g.lineWidth = 10; g.strokeStyle = '#b8894a'; g.stroke();
  rr(34, 34, 444, 444, 88); g.lineWidth = 3; g.strokeStyle = 'rgba(232,190,120,.35)'; g.stroke();
  // lantern glow
  gr = g.createRadialGradient(256, 190, 4, 256, 190, 190);
  gr.addColorStop(0, 'rgba(255,214,140,.95)'); gr.addColorStop(0.18, 'rgba(255,150,50,.7)'); gr.addColorStop(0.5, 'rgba(200,80,20,.22)'); gr.addColorStop(1, 'rgba(120,40,10,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(256, 190, 190, 0, Math.PI * 2); g.fill();
  // mountains
  g.fillStyle = '#0c0b0a';
  g.beginPath(); g.moveTo(40, 380); g.lineTo(130, 290); g.lineTo(175, 325); g.lineTo(250, 250); g.lineTo(330, 320); g.lineTo(380, 285); g.lineTo(472, 375); g.lineTo(472, 470); g.lineTo(40, 470); g.closePath(); g.fill();
  // blade
  gr = g.createLinearGradient(230, 0, 282, 0);
  gr.addColorStop(0, '#8d97a3'); gr.addColorStop(0.5, '#f4f7fb'); gr.addColorStop(0.52, '#b9c2cc'); gr.addColorStop(1, '#5d6670');
  g.fillStyle = gr;
  g.beginPath(); g.moveTo(256, 62); g.lineTo(282, 112); g.lineTo(278, 338); g.lineTo(234, 338); g.lineTo(230, 112); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 3; g.stroke();
  g.fillStyle = 'rgba(60,70,80,.55)'; g.fillRect(253, 120, 6, 200);
  // guard, grip, pommel
  gr = g.createLinearGradient(0, 330, 0, 362); gr.addColorStop(0, '#f2cf86'); gr.addColorStop(1, '#8a5a22');
  g.fillStyle = gr; rr(150, 334, 212, 28, 14); g.fill(); g.strokeStyle = 'rgba(0,0,0,.5)'; g.stroke();
  g.fillStyle = '#4a2c18'; rr(240, 362, 32, 70, 8); g.fill();
  g.strokeStyle = '#2a170c'; g.lineWidth = 4; for (let y = 372; y < 430; y += 14) { g.beginPath(); g.moveTo(240, y); g.lineTo(272, y + 8); g.stroke(); }
  gr = g.createRadialGradient(250, 440, 2, 256, 448, 26); gr.addColorStop(0, '#ffe7b0'); gr.addColorStop(0.5, '#d19a48'); gr.addColorStop(1, '#6e4416');
  g.fillStyle = gr; g.beginPath(); g.arc(256, 448, 24, 0, Math.PI * 2); g.fill();
  // ember on the guard
  gr = g.createRadialGradient(256, 348, 1, 256, 348, 16); gr.addColorStop(0, '#fff3c8'); gr.addColorStop(0.4, '#ff8a2a'); gr.addColorStop(1, 'rgba(255,90,20,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(256, 348, 16, 0, Math.PI * 2); g.fill();
  return c.toDataURL('image/png');
}
