// שירות MQTT זעיר מעל WebSocket לבדיקות: רק מה שהשלט צריך. שומר כל מה שעבר בו, כדי לבדוק שהכול מוצפן
const http = require('http'), { createHash } = require('crypto');
exports.broker = () => new Promise(done => {
  const cl = new Set(), log = []; let down = false, conns = 0;
  const srv = http.createServer((q, r) => r.writeHead(404).end());
  srv.on('upgrade', (q, s) => {
    if (down) return s.destroy(); conns++; const c = { s, topics: new Set(), raw: Buffer.alloc(0), mq: Buffer.alloc(0) };
    s.setNoDelay(true); s.on('error', () => {}); s.on('close', () => cl.delete(c)); cl.add(c);
    s.write('HTTP/1.1 101 x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Protocol: mqtt\r\nSec-WebSocket-Accept: ' + createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
    s.on('data', d => { c.raw = Buffer.concat([c.raw, d]); for (;;) { const b = c.raw; if (b.length < 6) return; let n = b[1] & 127, i = 2; if (n === 126) { n = b.readUInt16BE(2); i = 4; } else if (n === 127) { if (b.length < 14) return; n = Number(b.readBigUInt64BE(2)); i = 10; } if (b.length < i + 4 + n) return; const m = b.subarray(i, i + 4), p = Buffer.from(b.subarray(i + 4, i + 4 + n)); for (let k = 0; k < n; k++) p[k] ^= m[k & 3]; c.raw = b.subarray(i + 4 + n); if ((b[0] & 15) === 8) return s.end(); c.mq = Buffer.concat([c.mq, p]); mqtt(c); } });
  });
  const send = (c, p) => { p = Buffer.from(p); const h = p.length < 126 ? Buffer.from([0x82, p.length]) : Buffer.from([0x82, 126, p.length >> 8, p.length & 255]); c.s.write(Buffer.concat([h, p])); };
  function mqtt(c) { for (;;) { const b = c.mq; if (b.length < 2) return; let i = 1, n = 0, m = 1, x; do { if (i >= b.length) return; x = b[i++]; n += (x & 127) * m; m *= 128; } while (x & 128); if (b.length < i + n) return; const t = b[0] >> 4, p = b.subarray(i, i + n), whole = b.subarray(0, i + n); c.mq = b.subarray(i + n);
    if (t === 1) send(c, [0x20, 2, 0, 0]); else if (t === 12) send(c, [0xd0, 0]); else if (t === 8 || t === 10) { let k = 2, q = []; while (k < p.length) { const l = p.readUInt16BE(k), s = p.toString('utf8', k + 2, k + 2 + l); k += 2 + l + (t === 8 ? 1 : 0); t === 8 ? c.topics.add(s) : c.topics.delete(s); q.push(0); } send(c, t === 8 ? [0x90, 2 + q.length, p[0], p[1], ...q] : [0xb0, 2, p[0], p[1]]); }
    else if (t === 3) { const l = p.readUInt16BE(0), topic = p.toString('utf8', 2, 2 + l); log.push({ topic, data: Buffer.from(p.subarray(2 + l)) }); for (const o of cl) if (o.topics.has(topic)) send(o, whole); } } }
  srv.listen(0, () => done({ url: `ws://localhost:${srv.address().port}/mqtt`, log, clients: () => cl.size, conns: () => conns, set down(v) { down = v; if (v) for (const c of cl) c.s.destroy(); }, close: () => srv.close() }));
});
