// node tests/run.cjs          כל החלקים, במקביל (נגינה לבד, כדי שמדידת ההשהיה תהיה אמינה)
// node tests/run.cjs forty    חלק אחד. צריך Playwright ו-ffmpeg. קבצי הבדיקה נוצרים בקוד ב-tests/.tmp
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), { execFileSync, spawnSync, spawn } = require('child_process');
const ROOT = path.join(__dirname, '..'), PARTS = ['loud', 'formats', 'forty', 'mini', 'edit', 'backup', 'phone', 'play'], PART = process.argv[2], TMP = path.join(__dirname, '.tmp', PART || ''), SHOTS = process.env.SHOTS || path.join(__dirname, '.tmp', 'shots');
if (PART && !PARTS.includes(PART)) throw new Error('חלקים: ' + PARTS.join(' '));
fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true }); fs.mkdirSync(SHOTS, { recursive: true });
const VERSION = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').match(/VERSION = '(.+?)'/)[1];
let fails = 0; const ok = (c, m, x = '') => { console.log((c ? '✓ ' : '✗ ') + m + (x !== '' ? '  [' + x + ']' : '')); if (!c) fails++; };
const f = n => path.join(TMP, n), ff = (...a) => execFileSync('ffmpeg', ['-y', '-v', 'error', ...a]), src = e => ['-f', 'lavfi', '-i', e];
const sleep = t => new Promise(r => setTimeout(r, t));
const measure = file => { const o = spawnSync('ffmpeg', ['-nostats', '-i', file, '-af', 'ebur128=peak=true:framelog=verbose', '-v', 'verbose', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1e8 }).stderr;
  return { M: Math.max(...[...o.matchAll(/ M:\s*(-?[\d.]+)/g)].map(m => +m[1])), TP: +(o.match(/Peak:\s*(-?[\d.]+) dBFS/) || [])[1] }; };

function fixtures() {
  ff(...src('sine=f=440:d=2'), '-af', 'volume=-34dB', f('חלש.wav'));
  ff(...src("aevalsrc='clip(3*sin(2*PI*180*t)+1.5*sin(2*PI*1270*t),-1,1)':d=2:s=44100"), f('חזק.wav'));
  ff(...src("aevalsrc='0.6*sin(2*PI*900*t)*exp(-t*18)':d=0.12:s=44100"), f('קצר מאוד.wav'));
  ff(...src("aevalsrc='0.25*sin(2*PI*330*t)*(0.4+0.6*sin(2*PI*0.1*t)*sin(2*PI*0.1*t))+0.05*(random(0)-0.5)':d=75:s=48000"), '-ac', '2', f('ארוך.wav'));
  ff(...src("aevalsrc='0.9*sin(2*PI*70*t)*exp(-mod(t,0.5)*30)+0.9*(random(0)-0.5)*exp(-mod(t,0.5)*120)':d=2:s=44100"), f('תופים.wav'));
  ff(...src("aevalsrc='0.95*(random(0)*2-1)*exp(-mod(t,0.4)*900)':d=1.6:s=44100"), f('נקישות.wav'));
  const tone = src("aevalsrc='if(lt(t,0.5),0,0.5*sin(2*PI*500*t))':d=2:s=44100"), vid = src('testsrc=s=320x240:r=25:d=2');
  ff(...tone, f('tone_mp3-file.mp3')); ff(...tone, '-c:a', 'aac', f('tone.m4a')); ff(...tone, '-ac', '2', f('tone.wav'));
  ff(...vid, ...tone, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ac', '2', f('clip.mp4'));
  ff(...vid, ...tone, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', f('clip.mov'));
  ff(...vid, ...tone, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', f('pcm.mov'));
  ff(...tone, '-c:a', 'libopus', f('tone.webm')); ff(...tone, f('tone.flac'));
  ff(...vid, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', f('mute.mp4')); ff(...src('anullsrc=d=1'), f('silent.wav'));
  fs.writeFileSync(f('broken.mp3'), Buffer.from(Array.from({ length: 5000 }, (_, i) => i * 37 & 127))); fs.writeFileSync(f('empty.wav'), '');
  const m = fs.readFileSync(f('clip.mp4')); fs.writeFileSync(f('cut.mp4'), m.subarray(0, m.length >> 1));
}
function forty() {
  const names = ['פאפאפאפו', 'וואו', 'צחוק מרושע של מדען', 'Sad Violin', 'מה זה היה הדבר הזה עכשיו', 'Bruh', 'רגע לפני שממשיכים בשיר', 'אין מצב', 'Supercalifragilistic', 'טעות קטנה'];
  fs.mkdirSync(f('forty')); for (let i = 0; i < 36; i++) ff(...src(`sine=f=${200 + i * 30}:d=${1 + i % 4}`), f(`forty/${names[i % 10]} ${i + 1}.mp3`));
}
const mime = { html: 'text/html', js: 'text/javascript', webmanifest: 'application/manifest+json', png: 'image/png', svg: 'image/svg+xml' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]).replace(/^\/Soundboard\//, ''); p = path.join(ROOT, p || 'index.html'); fs.readFile(p, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': mime[path.extname(p).slice(1)] || 'text/plain' }); r.end(d); }); });

const one = part => new Promise(done => { const x = part === 'mini' && process.platform === 'linux' && !process.env.DISPLAY; // החלון הצף נגיש לבדיקה רק בדפדפן עם חלון
  const c = spawn(x ? 'xvfb-run' : process.execPath, [...(x ? ['-a', process.execPath] : []), __filename, part], { env: { ...process.env, SHOTS } }); let o = ''; const t = setTimeout(() => { o += '\n✗ נעצר אחרי 90 שניות\n'; c.kill(); }, 90000); c.stdout.on('data', d => o += d); c.stderr.on('data', d => o += d); c.on('exit', code => { clearTimeout(t); console.log(`\n===== ${part} =====\n${o.trim()}`); done(code === 0); }); });
if (!PART) (async () => {
  const q = PARTS.slice(0, -1), bad = []; await Promise.all([0, 1, 2].map(async () => { let x; while (x = q.shift()) if (!await one(x)) bad.push(x); }));
  if (!await one('play')) bad.push('play'); console.log(bad.length ? `\nנכשלו: ${bad.join(', ')}` : '\nהכול עבר'); process.exit(bad.length ? 1 : 0);
})(); else (async () => {
  const is = (...n) => n.includes(PART);
  fixtures(); await new Promise(r => srv.listen(0, r)); const URL0 = `http://localhost:${srv.address().port}/Soundboard/`;
  const browser = await chromium.launch({ channel: 'chromium', headless: PART !== 'mini', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const errs = [], watch = p => { p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text())); return p; };
  const mk = async o => { const c = await browser.newContext({ permissions: ['microphone'], locale: 'he-IL', ...o }); const p = watch(await c.newPage()); p.setDefaultTimeout(15000); await p.goto(URL0); await p.waitForSelector('body[data-ready]'); return p; };
  const shot = (p, n) => p.screenshot({ path: path.join(SHOTS, n + '.png') });
  const add = async (p, names) => { // תוכן ולא נתיב: כרומיום בסביבה בלי UTF-8 לא פותח נתיב בעברית
    await p.setInputFiles('#pick', names.map(n => ({ name: path.basename(n), mimeType: '', buffer: fs.readFileSync(f(n)) }))); await p.waitForFunction(() => dlgKind && dlgKind !== 'busy', null, { timeout: 40000 }); };
  const close = p => p.evaluate(() => closeDlg());
  const layoutOk = p => p.evaluate(() => { const o = []; if (document.documentElement.scrollWidth > innerWidth) o.push('scrollX');
    for (const n of document.querySelectorAll('.pad .n')) if (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 2) o.push('clip:' + n.textContent);
    for (const b of document.querySelectorAll('.top button,.foot button,.pad')) { const r = b.getBoundingClientRect(); if (r.width && (r.height < 44 || r.width < 44)) o.push('small:' + (b.id || b.className) + Math.round(r.width) + 'x' + Math.round(r.height)); if (r.width && (r.left < -1 || r.right > innerWidth + 1)) o.push('off:' + b.id); } return o.join(','); });

  console.log('\n— התחלה');
  let p = await mk({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  ok(p.url().endsWith(`soundboard-v${VERSION}.html`), 'index מוביל לקובץ הגרסה');
  ok(await p.evaluate(v => VERSION === v && document.title.endsWith(v) && document.querySelector('#ver').textContent === v, VERSION), 'גרסה אחידה');
  ok(await p.evaluate(() => sounds.length === 4 && buffers.size === 4), '4 סאונדים להתחלה');
  if (is('loud')) await shot(p, 'board-1440-start');
  const nth = i => p.locator('.pad').nth(i), cdp = await p.context().newCDPSession(p), key = async (code, k, rep) => { await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: k, text: k.length === 1 ? k : undefined, autoRepeat: !!rep }); };
  const up = (code, k) => cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: k });
  const spy = pg => pg.evaluate(() => { window.L = []; const st = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...a) { L.push(performance.now() - (window.event?.timeStamp ?? NaN)); return st.apply(this, a); }; });
  let q, bad;

  if (is('loud')) {
  console.log('\n— עוצמה (נמדד ב-ffmpeg, לא בקוד של האפליקציה)');
  const loudNames = ['חלש.wav', 'חזק.wav', 'קצר מאוד.wav', 'ארוך.wav', 'תופים.wav', 'נקישות.wav'];
  await add(p, loudNames); await shot(p, 'summary'); await close(p);
  const res = [];
  for (const s of await p.evaluate(() => sounds.map(s => ({ id: s.id, name: s.name, short: s.short, gain: s.gain })))) {
    const b64 = await p.evaluate(id => { const b = buffers.get(id), c = chans(b), u = new Uint8Array(wav(c.length > 1 ? c : [c[0], c[0]], b.sampleRate)); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t); }, s.id);
    const o = f('out.wav'); fs.writeFileSync(o, Buffer.from(b64, 'base64')); const dur = await p.evaluate(id => buffers.get(id).duration, s.id);
    let file = o; if (dur < .4) { file = f('loop.wav'); ff('-stream_loop', '30', '-i', o, file); } // קצר מ-400ms: לולאה, כדי שהממוצע יהיה על כולו
    const m = measure(file); res.push({ ...s, ...m }); console.log(`   ${s.name}: ${m.M} LUFS, ${m.TP} dBTP, הגבר ${s.gain.toFixed(1)}`);
  }
  const main = res.filter(r => r.short < .5), Ms = main.map(r => r.M), need = ['חלש', 'חזק', 'קצר מאוד', 'ארוך'];
  ok(need.every(n => main.some(r => r.name === n)) && Math.max(...Ms) - Math.min(...Ms) <= 1, 'חלש, חזק, קצר מאוד, ארוך וסאונדי ההתחלה: הפרש עד 1dB', (Math.max(...Ms) - Math.min(...Ms)).toFixed(2));
  ok(res.every(r => r.TP <= -1), 'true peak עד 1dB-', Math.max(...res.map(r => r.TP)));
  const lim = res.filter(r => r.short >= .5); ok(lim.length === 2 && lim.every(r => Math.abs(-16 - r.M - r.short) < .7), 'שיאים קיצוניים: האפליקציה מדווחת נכון כמה חסר', lim.map(r => `${r.name} ${r.short.toFixed(1)}dB`).join(', '));
  // עיוות: סינוס נקי שהוגבר חייב להישאר סינוס
  ok(await p.evaluate(() => { const b = buffers.get(sounds.find(s => s.name === 'חלש').id), c = b.getChannelData(0), n = 48000, w = 2 * Math.PI * 440 / b.sampleRate; let a = 0, d = 0, e = 0; for (let i = 2400; i < 2400 + n; i++) { a += c[i] * Math.sin(w * i); d += c[i] * Math.cos(w * i); e += c[i] * c[i]; } const s = 2 * (a * a + d * d) / n; return Math.sqrt(Math.max(0, e - s) / e) < .01; }), 'בלי עיוות בסאונד חלש שהוגבר');
  ok(await p.evaluate(async () => { const s = sounds[0], raw = await decode((await dbFile(s.id)).data); const L = []; for (const adj of [-6, 0]) L.push((await render(raw, { ...s, adj })).outLoud); return Math.abs(L[1] - L[0] - 6) < .5; }), 'תיקון ידני 6dB- עובד');

  }
  if (is('formats')) {
  console.log('\n— פורמטים');
  const before = await p.evaluate(() => sounds.length), good = ['tone_mp3-file.mp3', 'tone.m4a', 'tone.wav', 'clip.mp4', 'clip.mov', 'pcm.mov', 'tone.webm', 'tone.flac'], badF = ['broken.mp3', 'cut.mp4', 'mute.mp4', 'silent.wav', 'empty.wav'];
  await add(p, [...good, ...badF]); await shot(p, 'summary-fail');
  const added = await p.evaluate(async b => Promise.all(sounds.slice(b).map(async s => ({ n: s.name, start: s.start, dur: s.dur, type: (await dbFile(s.id)).type, src: (await dbFile(s.id)).src, size: (await dbFile(s.id)).data.byteLength, key: s.key }))), before);
  for (const g of good) { const a = added.find(x => x.src === g); ok(a && a.start > .44 && a.start < .56, g + ' נקלט, השקט נחתך', a ? `${a.type} ${a.size}b start ${a.start.toFixed(3)}` : 'לא נקלט'); }
  ok(added.length === good.length, 'קבצים פגומים לא נכנסו'); console.log((await p.$$eval('.rows li.f', l => l.map(x => '   ' + x.innerText.replace('\n', ' → ')))).join('\n'));
  ok(await p.$$eval('.rows li.f', l => l.length) === badF.length, 'כל כישלון מופיע בסיכום');
  ok(added.find(x => x.src === 'tone_mp3-file.mp3').n === 'tone mp3 file', 'שם לפי הקובץ'); await close(p);
  const dt = await p.evaluateHandle(async () => { const d = new DataTransfer(), S = 8000; for (const n of ['גרירה א.wav', 'גרירה ב.wav']) d.items.add(new File([wav([Float32Array.from({ length: S }, (_, i) => Math.sin(i / 5) * .3)], S)], n)); return d; });
  await p.dispatchEvent('body', 'dragenter', { dataTransfer: dt }); ok(await p.isVisible('#drop'), 'מסך גרירה מופיע'); await shot(p, 'drop'); await p.dispatchEvent('body', 'drop', { dataTransfer: dt }); await p.waitForFunction(() => dlgKind === 'sum'); await close(p);
  ok(await p.evaluate(() => sounds.slice(-2).map(s => s.name).join() === 'גרירה א,גרירה ב'), 'גרירת כמה קבצים יחד');

  }
  if (is('play')) {
  console.log('\n— נגינה');
  await add(p, ['חלש.wav', 'חזק.wav']); await close(p); await spy(p);
  await nth(0).click(); await sleep(60);
  ok(await nth(0).evaluate(e => e.classList.contains('on')), 'פד מתנגן מודגש'); await shot(p, 'playing');
  for (let i = 0; i < 10; i++) await nth(i % 5).click();
  const lat = await p.evaluate(() => ({ max: Math.max(...L), base: ac.baseLatency * 1000, n: L.length })); ok(lat.max < 30 && lat.n === 11, 'מלחיצה לתחילת נגינה', `מקסימום ${lat.max.toFixed(1)}ms, באפר ${lat.base.toFixed(1)}ms`);
  ok(await p.evaluate(() => voices.length === 1), 'סאונד חדש עוצר את הקודם');
  await p.evaluate(() => { stopAll(); sounds[0].stack = true; }); for (let i = 0; i < 25; i++) await nth(0).click({ delay: 0 });
  ok(await p.evaluate(() => voices.length > 5 && voices.length <= 16), 'רצף נערם', await p.evaluate(() => voices.length)); await nth(1).click(); ok(await p.evaluate(() => voices.length === 1), 'פד אחר עוצר את הרצף');
  await p.evaluate(() => { sounds[0].stack = false; stopAll(); });
  // קליק: מקליטים את היציאה בזמן הפעלות חוזרות של סינוס ומחפשים קפיצה בין דגימות
  const jump = await p.evaluate(async () => { await ac.audioWorklet.addModule(URL.createObjectURL(new Blob(['registerProcessor("r",class extends AudioWorkletProcessor{process(i){if(i[0][0])this.port.postMessage(i[0][0].slice());return true}})'], { type: 'text/javascript' })));
    const w = new AudioWorkletNode(ac, 'r'), got = []; w.port.onmessage = e => got.push(e.data); master.connect(w); w.connect(ac.destination); const id = sounds.find(s => s.name === 'חלש').id;
    for (let i = 0; i < 12; i++) { play(id); await new Promise(r => setTimeout(r, 73)); } stopAll(); await new Promise(r => setTimeout(r, 200)); master.disconnect(w);
    let m = 0, pk = 0, last = 0; for (const b of got) for (const v of b) { m = Math.max(m, Math.abs(v - last)); pk = Math.max(pk, Math.abs(v)); last = v; } const clean = 2 * Math.PI * 440 / ac.sampleRate; return { m, pk, clean: clean * pk }; });
  ok(jump.pk > .05 && jump.m < jump.clean * 2, 'אין קליק בעצירה ובהפעלה מחדש', `קפיצה ${jump.m.toFixed(4)} לעומת ${jump.clean.toFixed(4)} בסינוס רצוף`);

  console.log('\n— מקלדת עברית');
  const target = await p.evaluate(() => { stopAll(); const s = sounds.find(s => s.name === 'חזק'); s.key = 'KeyE'; sounds.forEach(x => x !== s && x.key === 'KeyE' && (x.key = '')); L.length = 0; return s.id; });
  await key('KeyE', 'ק'); ok(await p.evaluate(id => voices.length === 1 && voices[0].id === id, target), 'ק (KeyE) מפעיל');
  for (let i = 0; i < 5; i++) await key('KeyE', 'ק', true); ok(await p.evaluate(() => L.length === 1), 'מקש מוחזק לא חוזר'); await up('KeyE', 'ק');
  await key('Space', ' '); await up('Space', ' '); ok(await p.evaluate(() => !voices.length), 'רווח עוצר'); await key('KeyE', 'ק'); await up('KeyE', 'ק'); await key('Escape', 'Escape'); await up('Escape', 'Escape'); ok(await p.evaluate(() => !voices.length), 'Esc עוצר');
  await nth(2).click(); await key('Space', ' '); await up('Space', ' '); await sleep(30); ok(await p.evaluate(() => !voices.length), 'רווח עוצר גם כשפד בפוקוס');

  }
  if (is('edit')) {
  await add(p, ['חזק.wav', 'clip.mp4']); await close(p); ok(await p.isVisible('#toast'), 'תזכורת גיבוי אחרי שינוי'); await shot(p, 'toast'); await spy(p); const target = await p.evaluate(() => { const s = sounds.find(s => s.name === 'חזק'); sounds.find(s => s.key === 'KeyE'); s.key = 'KeyE'; return s.id; });
  console.log('\n— עריכה');
  await p.click('#editBtn'); await sleep(50); await shot(p, 'edit-mode'); const n0 = await p.evaluate(() => L.length);
  const clip = await p.evaluate(() => sounds.findIndex(s => s.name === 'clip')); await nth(clip).click(); await p.waitForFunction(() => dlgKind === 'edit' && ed.res); await sleep(100); await shot(p, 'editor-1440');
  ok(await p.evaluate(() => L.length) === n0, 'במצב עריכה לחיצה לא מנגנת');
  await p.click('#sil'); ok(await p.evaluate(() => ed.m.start === 0), 'החזרת השקט'); await p.click('#sil'); ok(await p.evaluate(() => ed.m.start > .4), 'חיתוך השקט שוב');
  const h = await p.locator('.h.e').boundingBox(); await p.mouse.move(h.x + 8, h.y + 70); await p.mouse.down(); await p.mouse.move(h.x - 80, h.y + 70, { steps: 5 }); await p.mouse.up();
  const end = await p.evaluate(() => ed.m.end); ok(end < 1.7 && end > 1, 'ידית סוף חותכת', end.toFixed(2)); await p.click('#pv'); await sleep(100); ok(await p.evaluate(() => !!ed.playing), 'האזנה'); await shot(p, 'editor-play');
  await p.fill('#nm', 'שם חדש e1'); await p.focus('#nm'); await key('KeyE', 'ק'); await up('KeyE', 'ק'); ok((await p.inputValue('#nm')).length === 10 && await p.evaluate(() => voices.every(v => v.id === '#edit')), 'הקלדה בשדה לא מפעילה סאונד');
  await p.click('[data-a=color][data-v="5"]'); await p.click('[data-a=icon][data-v=rocket]'); await p.click('[data-a=stack]'); await p.selectOption('#ky', 'KeyE');
  const oldKey = await p.evaluate(() => ed.m && sounds.find(s => s.id === ed.m.id).key); await p.click('[data-a=save]'); await p.waitForFunction(() => !dlgKind);
  ok(await p.evaluate(([i, k, t]) => { const s = sounds[i]; return s.color === 5 && s.icon === 'rocket' && s.stack && s.key === 'KeyE' && byId(t).key === k && Math.abs(buffers.get(s.id).duration - (s.end - s.start)) < .01; }, [clip, oldKey, target]), 'שמירה, והחלפת מקש תפוס');
  const order = await p.evaluate(() => sounds.map(s => s.id)); const A = await nth(0).boundingBox(), B = await nth(3).boundingBox();
  await p.mouse.move(A.x + 40, A.y + 40); await p.mouse.down(); await p.mouse.move(B.x + B.width / 2, B.y + B.height / 2, { steps: 12 }); await shot(p, 'dragging'); await p.mouse.up();
  ok(await p.evaluate(o => sounds[3].id === o[0] && sounds[0].id === o[1], order), 'גרירה משנה סדר במצב עריכה');
  await p.click('#editBtn'); ok(await p.evaluate(() => $('#toast').hidden && $('#setBtn').classList.contains('dot')), 'התזכורת לא חוזרת, רק נקודה'); const C = await nth(0).boundingBox(); const o2 = await p.evaluate(() => sounds.map(s => s.id).join());
  await p.mouse.move(C.x + 40, C.y + 40); await p.mouse.down(); await p.mouse.move(B.x, B.y, { steps: 8 }); await p.mouse.up(); ok(await p.evaluate(() => sounds.map(s => s.id).join()) === o2, 'גרירה לא עובדת בזמן שיעור');
  await p.click('#editBtn'); await nth(1).click(); await p.waitForFunction(() => ed?.res); await p.click('[data-a=del]'); await shot(p, 'delete'); await p.click('[data-a=delNo]'); await p.click('[data-a=del]'); const cnt = await p.evaluate(() => sounds.length); await p.click('[data-a=delGo]'); await p.waitForFunction(() => !dlgKind); ok(await p.evaluate(() => sounds.length) === cnt - 1, 'מחיקה עם אישור'); await p.click('#editBtn');

  console.log('\n— הקלטה');
  await p.click('#add'); await shot(p, 'add'); await p.click('[data-a=rec]'); await p.click('[data-a=go]'); await sleep(1700); await shot(p, 'rec'); await p.click('[data-a=go]'); await p.waitForFunction(() => dlgKind === 'edit' && ed.res);
  ok(await p.evaluate(async () => { const s = sounds.at(-1); return s.name.startsWith('הקלטה') && s.dur > 1 && (await dbFile(s.id)).type === 'audio/wav'; }), 'הקלטה נשמרת'); await close(p);
  await p.click('#add'); await p.click('[data-a=rec]'); await p.click('[data-a=go]'); await sleep(400); const c1 = await p.evaluate(() => sounds.length); await p.click('.x'); await sleep(300); ok(await p.evaluate(() => sounds.length) === c1, 'ביטול הקלטה לא שומר');

  }
  if (is('backup')) {
  await add(p, ['חלש.wav', 'clip.mp4', 'tone.m4a', 'pcm.mov']); await close(p); await p.evaluate(async () => { sounds[4].stack = true; sounds[4].adj = -2; sounds[5].start += .2; sounds[5].end -= .3; await dbMeta(sounds); });
  console.log('\n— גיבוי ושחזור');
  const snap = pg => pg.evaluate(async () => JSON.stringify(await Promise.all(sounds.map(async s => { const x = await dbFile(s.id), h = await crypto.subtle.digest('SHA-256', x.data); const { id, order, ...m } = s; return [m, x.type, x.src, [...new Uint8Array(h)].join()]; }))));
  await p.evaluate(() => setVol(70)); await p.click('#setBtn'); await shot(p, 'settings'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-a=bk]')]); const bk = f('b.soundboard'); await dl.saveAs(bk);
  ok(dl.suggestedFilename().endsWith('.soundboard'), 'קובץ גיבוי אחד', dl.suggestedFilename() + ' ' + (fs.statSync(bk).size / 1e6).toFixed(1) + 'MB'); await close(p); const S1 = await snap(p);
  q = await mk({ viewport: { width: 1024, height: 768 } });
  await q.setInputFiles('#pickBk', bk); await q.waitForSelector('[data-a=rep]'); await shot(q, 'import'); await q.click('[data-a=rep]'); await shot(q, 'import-confirm'); ok(await q.evaluate(() => sounds.length) === 4, 'החלפה מחכה לאישור'); await q.click('[data-a=go]'); await q.waitForFunction(() => !dlgKind);
  ok(await snap(q) === S1 && await q.evaluate(() => store.get('vol') === '70'), 'שחזור מלא זהה, כולל הקבצים'); await q.reload(); await q.waitForSelector('body[data-ready]'); ok(await snap(q) === S1 && await q.evaluate(() => buffers.size === sounds.length), 'נשמר אחרי טעינה מחדש');
  const k = await q.evaluate(() => sounds.length); await q.setInputFiles('#pickBk', bk); await q.click('[data-a=add]'); await q.waitForFunction(() => !dlgKind); ok(await q.evaluate(k => sounds.length === 2 * k && new Set(sounds.map(s => s.key).filter(Boolean)).size === sounds.filter(s => s.key).length, k), 'הוספה לקיים, בלי מקשים כפולים');
  fs.writeFileSync(f('bad.soundboard'), fs.readFileSync(bk).subarray(0, 50000)); await q.setInputFiles('#pickBk', f('bad.soundboard')); await q.waitForSelector('dialog .msg'); ok((await q.innerText('dialog')).includes('לא קובץ גיבוי תקין') && await q.evaluate(k => sounds.length === 2 * k, k), 'גיבוי קטוע נדחה בלי לפגוע בלוח'); await close(q);
  await q.context().close();

  }
  if (is('forty')) {
  console.log('\n— 40 סאונדים');
  q = await mk({ viewport: { width: 1440, height: 900 } }); forty();
  const t0 = Date.now(); await add(q, fs.readdirSync(f('forty')).map(x => 'forty/' + x)); console.log('   הוספת 36:', Date.now() - t0, 'ms'); await close(q);
  ok(await q.evaluate(() => sounds.length === 40 && new Set(sounds.map(s => s.key)).size === 37), '40 סאונדים, 36 מקשים ייחודיים'); bad = await layoutOk(q); ok(!bad, 'פריסה 1440', bad); await shot(q, 'board-1440-40');
  const t1 = await q.evaluate(async () => { const t = performance.now(); buffers.clear(); await loadAll(); return performance.now() - t; }); ok(await q.evaluate(() => buffers.size === 40), 'טעינת 40', Math.round(t1) + 'ms');
  await spy(q); for (let i = 0; i < 40; i++) await q.locator('.pad').nth(i).click(); const l2 = await q.evaluate(() => Math.max(...L)); ok(l2 < 60 && await q.evaluate(() => L.length === 40 && voices.length === 1), '40 לחיצות מהירות', l2.toFixed(1) + 'ms');
  await q.evaluate(() => stopAll()); const sizes = [[1024, 768], [820, 1180], [390, 844], [844, 390], [240, 700], [1440, 900]];
  for (const th of ['dark', 'light']) { await q.evaluate(t => setTheme(t), th); for (const [w, h] of sizes) { await q.setViewportSize({ width: w, height: h }); await sleep(80); bad = await layoutOk(q); ok(!bad, `פריסה ${w}×${h} ${th}`, bad); await shot(q, `s-${w}-${th}`); } }
  await q.evaluate(() => setTheme('dark')); await q.setViewportSize({ width: 240, height: 700 }); for (const [n, fn] of [['add', 'openAdd()'], ['set', 'openSet()'], ['edit', 'openEditor(sounds[5].id)']]) { await q.evaluate(fn); await sleep(300); bad = await q.evaluate(() => [...dlg.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return !e.matches('.h') && r.width && (r.right > innerWidth + 1 || r.left < -1); }).map(e => e.className || e.tagName).join()); ok(!bad, 'חלון ב-240: ' + n, bad); await shot(q, 'd240-' + n); await close(q); }
  await q.setViewportSize({ width: 1024, height: 768 }); await q.evaluate(() => openEditor(sounds[5].id)); await sleep(300); await shot(q, 'editor-1024'); ok(await q.evaluate(() => { const b = dlg.querySelector('.body'); return b.scrollHeight <= b.clientHeight + 1; }), 'עריכה ב-1024 בלי גלילה'); await close(q);

  }
  if (is('mini')) {
  console.log('\n— חלון קטן');
  q = await mk({ viewport: { width: 1440, height: 900 } }); forty(); await add(q, fs.readdirSync(f('forty')).map(x => 'forty/' + x)); await close(q); console.log('   Document PiP בדפדפן הבדיקה:', await q.evaluate(() => canPip));
  await q.bringToFront(); await sleep(300); await q.click('#miniBtn'); let m; for (let i = 0; i < 40 && !m; i++) { await sleep(100); m = q.context().pages().find(x => x !== q); } await sleep(300); ok(m, 'חלון קטן אמיתי נפתח');
  ok(await q.evaluate(() => !!miniWin && miniWin.document.querySelectorAll('.pad').length === 40), 'נפתח עם כל הסאונדים', await q.evaluate(() => miniWin && miniWin.innerWidth + '×' + miniWin.innerHeight));
  if (m) { await m.setViewportSize({ width: 240, height: 700 }); await sleep(100); await m.locator('.pad').nth(1).click(); await sleep(50); ok(await q.evaluate(() => voices.length === 1 && voices[0].id === sounds[1].id && miniWin.document.querySelectorAll('.pad.on').length === 1), 'לחיצה בחלון הקטן מנגנת'); await m.screenshot({ path: path.join(SHOTS, 'mini.png') }); await m.keyboard.press('Space'); ok(await q.evaluate(() => !voices.length), 'רווח בחלון הקטן עוצר'); }
  await q.click('#miniBtn'); await sleep(200); ok(await q.evaluate(() => !miniWin), 'נסגר בלחיצה שנייה');
  await q.evaluate(() => { window.open = () => null; Object.defineProperty(window, 'documentPictureInPicture', { value: { requestWindow: () => Promise.reject(new Error('x')) }, configurable: true }); }); await q.click('#miniBtn'); await sleep(50); ok(await q.isVisible('#toast'), 'חלון חסום: הודעה'); await q.context().close();

  }
  if (is('phone')) {
  console.log('\n— טלפון');
  forty(); q = await mk({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 }); ok(await q.isHidden('#miniBtn'), 'כפתור חלון קטן מוסתר בטלפון'); await shot(q, 'phone-4');
  await q.locator('.pad').nth(0).tap(); ok(await q.evaluate(() => voices.length === 1), 'נגיעה מנגנת'); await add(q, fs.readdirSync(f('forty')).slice(0, 26).map(x => 'forty/' + x)); await close(q); await sleep(100); await shot(q, 'phone-30'); bad = await layoutOk(q); ok(!bad, 'פריסה', bad);
  const c2 = await q.context().newCDPSession(q); await c2.send('Input.synthesizeScrollGesture', { x: 200, y: 600, yDistance: -300, speed: 1500 }); ok(await q.evaluate(() => board.scrollTop > 100 && !voices.length), 'גלילה לא מפעילה סאונד');
  await q.locator('.pad').nth(14).tap(); ok(await q.evaluate(() => voices.length === 1), 'נגיעה ברשימה נגללת'); await q.evaluate(() => { stopAll(); openEditor(sounds[2].id); }); await q.waitForFunction(() => ed?.res); await sleep(100); await shot(q, 'phone-editor'); await close(q); await q.context().close();

  }
  if (is('backup')) {
  console.log('\n— בלי אינטרנט');
  await p.evaluate(() => navigator.serviceWorker.ready); await sleep(500); const N = await p.evaluate(() => sounds.length); await p.context().setOffline(true); srv.close(); srv.closeAllConnections();
  await p.goto(URL0); await p.waitForSelector('body[data-ready]'); ok(await p.evaluate(n => sounds.length === n && buffers.size === n, N), 'נטען מהכתובת הראשית'); await p.locator('.pad').nth(0).click(); ok(await p.evaluate(() => voices.length === 1), 'מנגן בלי אינטרנט');
  }
  ok(!errs.length, 'אין שגיאות בקונסול', errs.join(' | '));
  await browser.close(); console.log(fails ? `\n${fails} נכשלו` : '\nהכול עבר'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
