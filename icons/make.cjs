// node icons/make.cjs   מייצר את כל ה-PNG מ-icon.svg. צריך Playwright
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch(), p = await b.newPage(), svg = fs.readFileSync(path.join(__dirname, 'icon.svg'), 'utf8').replace(/<metadata>[\s\S]*?<\/metadata>/, '');
  const shot = async (z, tf, file) => { await p.setViewportSize({ width: z, height: z }); await p.setContent(`<style>*{margin:0}body{background:#16171d;overflow:hidden}body>svg{display:block;width:100vw;height:100vh;transform-origin:0 0;transform:${tf}}</style>` + svg); return p.screenshot(file ? { path: path.join(__dirname, file) } : {}); };
  // מה רחוק מהמרכז: העיגול הקטן ביותר שמכיל את הציור
  const reach = png => p.evaluate(async u => { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, 512, 512).data, pts = [], bg = [d[0], d[1], d[2]];
    for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) { const o = (y * 512 + x) * 4; if (Math.abs(d[o] - bg[0]) + Math.abs(d[o + 1] - bg[1]) + Math.abs(d[o + 2] - bg[2]) > 24) pts.push([x + .5, y + .5]); }
    let best = [1e9]; for (let cy = 200; cy <= 312; cy++) { let m = 0; for (const [x, y] of pts) m = Math.max(m, Math.hypot(x - 256, y - cy)); if (m < best[0]) best = [m, cy]; } return { r: best[0], cy: best[1], r0: Math.max(...pts.map(q => Math.hypot(q[0] - 256, q[1] - 256)).reduce((a, v) => (a[0] = Math.max(a[0], v), a), [0])) }; }, 'data:image/png;base64,' + png.toString('base64'));
  for (const z of [180, 192, 512]) await shot(z, 'none', `icon-${z}.png`);
  const a = await reach(await shot(512, 'none')), k = 200 / a.r; // העיגול הבטוח: רדיוס 40%, כלומר 204.8 מתוך 512
  const m = await reach(await shot(512, `translate(${256 * (1 - k)}px,${256 - a.cy * k}px) scale(${k})`, 'icon-mask-512.png'));
  console.log('mask: scale', k.toFixed(3), 'רדיוס', m.r0.toFixed(1), 'מתוך 204.8'); if (m.r0 > 204.8) process.exit(1);
  if (process.argv[2]) { await p.setViewportSize({ width: 1180, height: 600 }); const im = n => 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, n)).toString('base64');
    await p.setContent(`<body style="margin:0;background:#8a8d98;display:flex;gap:40px;align-items:center;justify-content:center;height:100vh"><img width=512 src="${im('icon-512.png')}"><img width=64 src="${im('icon-512.png')}"><img width=300 style="border-radius:50%" src="${im('icon-mask-512.png')}">`); await p.screenshot({ path: process.argv[2] }); }
  await b.close();
})();
