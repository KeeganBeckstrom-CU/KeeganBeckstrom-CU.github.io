window.slabCrop = (() => {
function loadImg(src){ return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('decode')); if (/^https:/.test(src)) { i.crossOrigin = 'anonymous'; src += (src.includes('?') ? '&' : '?') + 'edit=1'; } i.src = src; }); }
/* Finds the card in a photo: the best 5:7 rectangle whose four sides all sit on an edge. Returns corners as [x, y] fractions, or null when unsure */
const PSA = [.925, .325];   /* the card's width, and how far its top edge is below the label's middle, in label widths */
async function find(src, slab, auto){
  const img = await loadImg(src), W0 = img.naturalWidth, H0 = img.naturalHeight, k = 240 / Math.max(W0, H0), W = Math.round(W0*k), H = Math.round(H0*k);
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H; const cx = cv.getContext("2d", {willReadFrequently: true}); cx.imageSmoothingQuality = "high"; cx.filter = "blur(1.1px)"; cx.drawImage(img, 0, 0, W, H);
  const D = cx.getImageData(0, 0, W, H).data, N = W*H, GX = new Float32Array(N), GY = new Float32Array(N);
  /* strongest colour change at each point, by direction */
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y*W + x; let gx = 0, gy = 0;
    for (let c = 0; c < 3; c++) { const p = j => D[j*4 + c], a = (p(i-W+1) + 2*p(i+1) + p(i+W+1) - p(i-W-1) - 2*p(i-1) - p(i+W-1))/8, b = (p(i+W-1) + 2*p(i+W) + p(i+W+1) - p(i-W-1) - 2*p(i-W) - p(i-W+1))/8; if (Math.abs(a) > Math.abs(gx)) gx = a; if (Math.abs(b) > Math.abs(gy)) gy = b; }
    GX[i] = gx; GY[i] = gy; }
  const cap = v => Math.min(v, 34)/34;
  /* how well the line from a to b follows one continuous edge: average strength times how much of it is covered */
  const side = (ax, ay, bx, by, n) => { const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1, nx = -dy/L, ny = dx/L; let s = 0, on = 0;
    for (let t = 0; t < n; t++) { const f = .05 + .9*(t + .5)/n, x = ax + dx*f, y = ay + dy*f, xi = x + .5 | 0, yi = y + .5 | 0; if (xi < 1 || yi < 1 || xi >= W - 1 || yi >= H - 1) continue; const i = yi*W + xi, v = cap(Math.abs(GX[i]*nx + GY[i]*ny)); s += v; if (v > .16) on++; }
    return s/n * .5 + on/n * .5; };
  const quad = (q, n) => { const e = [side(...q[0], ...q[1], n), side(...q[1], ...q[2], n), side(...q[2], ...q[3], n), side(...q[3], ...q[0], n)], lo = Math.min(...e); return .5*(e[0] + e[1] + e[2] + e[3])/4 + .5*lo; };
  const box = (x, y, h, r, asp) => { const w = h*asp, c = Math.cos(r), s = Math.sin(r); return [[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]].map(([a, b]) => [x + a*c - b*s, y + a*s + b*c]); };
  /* a graded card: look for the holder and the card window inside it together, then hand back the card */
  const inner = (x, y, h, r, asp) => { const H1 = h*.672, d = h*(.5 - .082) - H1/2; return box(x - d*Math.sin(r), y + d*Math.cos(r), H1, r, .708); };
  const big = (h, asp) => .16*Math.min(1, h*h*asp/(N*.7));
  const rate = (p, n) => slab ? .5*quad(box(...p), n) + .5*quad(inner(...p), n) + big(p[2], p[4]) : quad(box(...p), n) + big(p[2], p[4]);
  /* a PSA slab: its red label frame is easy to spot, and the card always sits in the same place under it */
  const label = () => {
    const R = new Uint8Array(N); for (let i = 0; i < N; i++) { const a = D[i*4], b = D[i*4+1], c = D[i*4+2], m = Math.max(b, c); if (a > 80 && a - m > 26 && a > m*1.22) R[i] = 1; }
    const near = new Uint8Array(N); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y*W + x; if (R[i] || R[i-1] || R[i+1] || R[i-W] || R[i+W]) near[i] = 1; }
    const hit = (x, y) => { const a = x + .5 | 0, b = y + .5 | 0; return a >= 0 && b >= 0 && a < W && b < H ? near[b*W + a] : 0; };
    const rate = (x, y, w, r) => { const h = w*.285, c = Math.cos(r), s = Math.sin(r), at = (a, b) => [x + a*c - b*s, y + a*s + b*c]; let e = [0, 0, 0, 0], inn = 0;
      for (let t = 0; t < 14; t++) { const f = (t + .5)/14 - .5; e[0] += hit(...at(f*w, -h/2)); e[1] += hit(...at(f*w, h/2)); if (t < 7) { const g = (t + .5)/7 - .5; e[2] += 2*hit(...at(-w/2, g*h)); e[3] += 2*hit(...at(w/2, g*h)); } inn += hit(...at(f*w*.86, 0)) + hit(...at(f*w*.86, -h*.22)); }
      return (e[0] + e[1] + e[2] + e[3])/56*.6 + Math.min(...e)/14*.4 - inn/28*.7 - Math.abs(r)*.9; };
    let b = [0]; for (let w = W*.28; w <= W*.99; w *= 1.035) for (let r = -.16; r <= .161; r += .032) for (let y = w*.12; y < H*.55; y += 2) for (let x = w*.49; x <= W - w*.49; x += 2) { const v = rate(x, y, w, r); if (v > b[0]) b = [v, x, y, w, r]; }
    if (b[0] < .5) return null;
    let d = [1.5, 1.5, 2, .015]; for (let it = 0; it < 5; it++) { for (let j = 0; j < 4; j++) for (const m of [-1, -.5, .5, 1]) { const z = b.slice(1); z[j] += d[j]*m; const v = rate(...z); if (v > b[0]) b = [v, ...z]; } d = d.map(v => v*.6); }
    return b;
  };
  /* strongest true border near a first guess: each side may move in or out, and the shape has to stay a card's (2.5 by 3.5) */
  const square = (x, y, w, h, r, lo, hi, tilt = [-.02, -.01, 0, .01, .02], known = false) => {
    let best = null; const c0 = [];
    for (const dr of tilt) { const q = r + dr, c = Math.cos(q), s = Math.sin(q), at = (a, b) => [x + a*c - b*s, y + a*s + b*c], O = []; for (let o = lo; o <= hi + 1e-6; o += .008) O.push(o*w);
      const line = [o => [at(-w/2 - o, -h*.47), at(-w/2 - o, h*.47)], o => [at(w/2 + o, -h*.47), at(w/2 + o, h*.47)], o => [at(-w*.47, -h/2 - o), at(w*.47, -h/2 - o)], o => [at(-w*.47, h/2 + o), at(w*.47, h/2 + o)]].map(f => O.map(o => { const l = f(o); return side(...l[0], ...l[1], 36); }));
      for (let a = 0; a < O.length; a++) for (let b = 0; b < O.length; b++) { const w1 = w + O[a] + O[b], lr = line[0][a] + line[1][b], ml = Math.min(line[0][a], line[1][b]); if (lr < .5) continue;
        for (let t = 0; t < O.length; t++) for (let u = 0; u < O.length; u++) { const h1 = h + O[t] + O[u], sh = Math.abs(w1/h1 - .714); if (sh > .035) continue;
          const v = .5*(lr + line[2][t] + line[3][u])/4 + .5*Math.min(ml, line[2][t], line[3][u]) - 3*Math.max(0, sh - .006) + (known ? -.9*(Math.abs(O[a]) + Math.abs(O[b]) + Math.abs(O[t]) + Math.abs(O[u]))/w : .35*(w1*h1/(w*h) - 1)); if (!best || v > best.v) best = {v, q, w1, h1, cx: (O[b] - O[a])/2, cy: (O[u] - O[t])/2, raw: .5*(lr + line[2][t] + line[3][u])/4 + .5*Math.min(ml, line[2][t], line[3][u])}; } } }
    if (!best) return null; const c = Math.cos(best.q), s = Math.sin(best.q), X = x + best.cx*c - best.cy*s, Y = y + best.cx*s + best.cy*c;
    return {q: [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a, b]) => { const u = a*best.w1/2, v = b*best.h1/2; return [X + u*c - v*s, Y + u*s + v*c]; }), s: best.raw};
  };
  const give = (q, score, how, grow = 0) => { const mx = (q[0][0] + q[2][0])/2, my = (q[0][1] + q[2][1])/2; q = q.map(([x, y]) => [mx + (x - mx)*(1 + grow), my + (y - my)*(1 + grow)]); let f = 0; q.forEach((p, i) => { if (p[0] + p[1] < q[f][0] + q[f][1]) f = i; }); q = [0, 1, 2, 3].map(i => q[(f + i) % 4]);
    return {q: q.map(([x, y]) => [Math.max(0, Math.min(1, x/W)), Math.max(0, Math.min(1, y/H))]), score, how}; };
  if (auto && H > W*.9) { const L = label(); if (L && L[0] > (slab ? .5 : .85)) { const [v, x, y, w, r] = L, cw = w*PSA[0], d = w*PSA[1] + cw/.714/2, g = [x - d*Math.sin(r), y + d*Math.cos(r)], b = square(g[0], g[1], cw, cw/.714, r, -.056, .056, [-.03, -.02, -.01, 0, .01, .02, .03], true);
    return b && b.s > .42 ? give(b.q, b.s, 'L') : give(box(g[0], g[1], cw/.714, r, .714), .5, 'l', .02); } }
  let top = [], bigs = [];
  const turn = slab && W <= H*1.1 ? [0] : [0, Math.PI/2];
  for (const base of turn) for (const asp of slab ? [.59, .62] : [.7, .73]) for (let h = H*.34; h <= Math.max(H, W)*.99; h *= 1.055) for (let r = -.21; r <= .211; r += .035) { const w = h*asp, sx = (base ? h : w)/2, sy = (base ? w : h)/2; if (sx*2 > W*1.02 || sy*2 > H*1.02) continue;
    const st = Math.max(3, h*.03); for (let y = sy*.97; y <= H - sy*.97 + .1; y += st) for (let x = sx*.97; x <= W - sx*.97 + .1; x += st) { const p = [x, y, h, r + base, asp], s = rate(p, 14); if (top.length < 40 || s > top[top.length-1][0]) { top.push([s, ...p]); top.sort((a, b) => b[0] - a[0]); if (top.length > 40) top.pop(); } if (auto && h*h*asp > N*.3) { bigs.push([s, ...p]); if (bigs.length > 400) { bigs.sort((a, b) => b[0] - a[0]); bigs.length = 25; } } } }
  if (!top.length) return null; let best = null;
  for (const t of top) { let p = t.slice(1), s = rate(p, 40), d = [3, 3, 5, .02, .012]; for (let it = 0; it < 6; it++) { for (let j = 0; j < 5; j++) for (const m of [-1, -.5, .5, 1]) { const z = p.slice(); z[j] += d[j]*m; const v = rate(z, 40); if (v > s) { s = v; p = z; } } d = d.map(v => v*.65); } if (!best || s > best.s) best = {s, p}; }
  if (auto) {
    const fit = p => { const q = (slab ? inner : box)(...p), w = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), h = Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]); return square((q[0][0] + q[2][0])/2, (q[0][1] + q[2][1])/2, w, h, Math.atan2(q[1][1] - q[0][1], q[1][0] - q[0][0]), -.03, .13); };
    let b = fit(best.p); const area = q => Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1])*Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1]);
    /* a part of a card (its picture, half of it) can look like a card: when a much bigger one fits around it nearly as well, that is the card */
    if (b && !slab && area(b.q) < N*.36) { const mx = (b.q[0][0] + b.q[2][0])/2, my = (b.q[0][1] + b.q[2][1])/2; bigs.sort((a, b) => b[0] - a[0]); let B = null;
      for (const t of bigs.slice(0, 25)) { const z = fit(t.slice(1)); if (!z || area(z.q) < area(b.q)*1.6) continue; const x0 = Math.min(...z.q.map(p => p[0])), x1 = Math.max(...z.q.map(p => p[0])), y0 = Math.min(...z.q.map(p => p[1])), y1 = Math.max(...z.q.map(p => p[1])); if (mx > x0 && mx < x1 && my > y0 && my < y1 && (!B || z.s > B.s)) B = z; }
      if (B && B.s > b.s - .24) b = {...B, big: 1}; }
    if (b) return give(b.q, b.s, b.big ? 'B' : 's', b.big ? .03 : b.s < .6 ? .02 : 0);
  }
  /* let each corner settle on its own, for photos taken at an angle */
  let q = (slab ? inner : box)(...best.p), s = quad(q, 48); for (const step of [3, 2, 1, .6]) for (let it = 0; it < 2; it++) for (let c = 0; c < 4; c++) for (const [a, b] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) { const z = q.map(v => v.slice()); z[c][0] += a*step; z[c][1] += b*step; const v = quad(z, 48); if (v > s + .002) { s = v; q = z; } }
  /* first corner is always the one nearest the photo's top left */
  let f = 0; q.forEach((p, i) => { if (p[0] + p[1] < q[f][0] + q[f][1]) f = i; }); q = [0, 1, 2, 3].map(i => q[(f + i) % 4]);
  return {q: q.map(([x, y]) => [Math.max(0, Math.min(1, x/W)), Math.max(0, Math.min(1, y/H))]), score: s};
}
return { find, auto: (src, slab) => find(src, slab, true) };
})();
