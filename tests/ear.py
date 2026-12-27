"""בודק את מדידת העוצמה של האפליקציה מול מודל שמיעה בלתי תלוי (ISO 532-1, ספריית mosqito).
pip install mosqito matplotlib"""
import json, os, re, subprocess, sys, tempfile, warnings, glob
from multiprocessing import Pool
import numpy as np
from scipy.signal import lfilter, butter
warnings.filterwarnings('ignore')
fs = 48000; rng = np.random.default_rng(1); t = lambda d: np.arange(int(d * fs)) / fs; pi2 = 2 * np.pi
def noise(d):
    n = int(d * fs); X = np.fft.rfft(rng.standard_normal(n)); f = np.fft.rfftfreq(n, 1 / fs); X[1:] /= np.sqrt(f[1:]); X[(f < 80) | (f > 12000)] = 0
    x = np.fft.irfft(X, n); return x / np.abs(x).max()
saw = lambda f, x, H: sum(np.sin(pi2 * f * h * x) / h for h in range(1, H))
def voice(d): x = t(d); return saw(160 + 20 * np.sin(pi2 * 3 * x), x, 25) * (.15 + .85 * np.sin(pi2 * 2.2 * x) ** 2) / 2
S = {
    'קצר מאוד 60ms': np.sin(pi2 * 900 * t(.06)), 'קצר 250ms': saw(300, t(.25), 12) * np.exp(-t(.25) * 9), 'ארוך 10s': voice(10), 'דיבור': voice(2.5), 'חלש': voice(2.5) * .01, 'רעש': noise(2),
    'בס עם צלילים': (np.sin(pi2 * 60 * t(1.5)) + .5 * np.sin(pi2 * 120 * t(1.5)) + .3 * np.sin(pi2 * 240 * t(1.5))) * np.exp(-t(1.5) * 3), 'בס טהור': np.sin(pi2 * 55 * t(1.5)) * np.exp(-t(1.5) * 2),
    'מכה ואז זנב שקט': noise(2) * np.exp(-t(2) * 40) + .06 * voice(2), 'מכה ואז קול': noise(2) * np.exp(-t(2) * 40) + .5 * voice(2), 'זמזם': saw(116.5, t(.85), 18) + saw(123.5, t(.85), 18), 'צופר': sum(saw(f, t(1), 11) for f in (466, 554, 698)),
}
S = {k: (v / np.abs(v).max() * .5 if k != 'חלש' else v) for k, v in S.items()}
def lufs(x):  # השיטה של 0.1.0: BS.1770, חלון 400ms
    K = np.tan(np.pi * 1681.974450955533 / fs); Q = .7071752369554196; Vh = 10 ** (3.999843853973347 / 20); Vb = Vh ** .4996667741545416; a = 1 + K / Q + K * K
    x = lfilter([(Vh + Vb * K / Q + K * K) / a, 2 * (K * K - Vh) / a, (Vh - Vb * K / Q + K * K) / a], [1, 2 * (K * K - 1) / a, (1 - K / Q + K * K) / a], x)
    K = np.tan(np.pi * 38.13547087602444 / fs); Q = .5003270373238773; a = 1 + K / Q + K * K; x = lfilter([1, -2, 1], [1, 2 * (K * K - 1) / a, (1 - K / Q + K * K) / a], x)
    p = np.concatenate([[0], np.cumsum(x ** 2 * 2)]); w = min(len(p) - 1, int(.4 * fs)); return -.691 + 10 * np.log10(np.max(p[w:] - p[:-w]) / w)
CAL = 2e-5 * 10 ** (68 / 20) / 10 ** ((-18 + .691 - 3.01) / 20)  # היעד = בערך 68dB SPL בחדר
def phon(a):
    from mosqito.sq_metrics import loudness_zwtv
    N = np.sort(loudness_zwtv(np.concatenate([np.zeros(2400), a[1][:4 * fs] * CAL, np.zeros(9600)]), fs, field_type='diffuse')[0])[::-1]; return a[0], 40 + 10 * np.log2((N[0] + N[:50].mean()) / 2)
if __name__ == '__main__':
    html = open(glob.glob(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'soundboard-v*.html'))[0], encoding='utf8').read(); dsp = re.search(r'<script id="dsp">(.*?)</script>', html, re.S)[1].split("if(typeof document")[0]
    with tempfile.TemporaryDirectory() as d:
        for i, x in enumerate(S.values()): x.astype('<f4').tofile(f'{d}/{i}')
        open(d + '/r.js', 'w').write(dsp + ';const fs=require("fs"),o=[];for(let i=0;i<%d;i++){const b=fs.readFileSync(__dirname+"/"+i),x=new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)),r=DSP.process({chs:[x],rate:48000,start:0,end:x.length/48000,adj:0});fs.writeFileSync(__dirname+"/o"+i,Buffer.from(r.out[0].buffer));o.push(r.short)}console.log(JSON.stringify(o))' % len(S))
        short = json.loads(subprocess.check_output(['node', d + '/r.js'])); out = [np.fromfile(f'{d}/o{i}', '<f4').astype(float) for i in range(len(S))]
    jobs = [(('n', k), o) for k, o in zip(S, out)] + [(('o', k), x * 10 ** ((-18 - lufs(x)) / 20)) for k, x in S.items()]
    with Pool(2) as p: R = dict(p.imap_unordered(phon, jobs))
    ok = [k for k, s in zip(S, short) if s < 1]; med = {m: np.median([R[(m, k)] for k in S]) for m in 'on'}
    for k, s in zip(S, short): print(f"   {k}: לפני {R[('o', k)] - med['o']:+.1f}, אחרי {R[('n', k)] - med['n']:+.1f}" + (f'  (האפליקציה מדווחת: חלש ב-{s:.1f}dB)' if s >= 1 else ''))
    sp = lambda m: np.ptp([R[(m, k)] for k in ok]); print(f"   פער בין {len(ok)} שמגיעים ליעד: לפני {sp('o'):.1f}, אחרי {sp('n'):.1f} פון (10 פון = פי 2 לאוזן)")
    sys.exit(0 if len(ok) >= 9 and sp('n') < 6 and sp('n') < sp('o') / 1.5 else 1)
