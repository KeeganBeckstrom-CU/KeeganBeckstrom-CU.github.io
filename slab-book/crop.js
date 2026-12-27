window.slabCrop = (() => {
function loadImg(src){ return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('decode')); if (/^https:/.test(src)) { i.crossOrigin = 'anonymous'; src += (src.includes('?') ? '&' : '?') + 'edit=1'; } i.src = src; }); }
/* Finds the card in a photo: the best 5:7 rectangle whose four sides all sit on an edge. Returns corners as [x, y] fractions, or null when unsure */
async function find(src, slab){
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
  let top = [];
  const turn = slab && W <= H*1.1 ? [0] : [0, Math.PI/2];
  for (const base of turn) for (const asp of slab ? [.59, .62] : [.7, .73]) for (let h = H*.34; h <= Math.max(H, W)*.99; h *= 1.055) for (let r = -.21; r <= .211; r += .035) { const w = h*asp, sx = (base ? h : w)/2, sy = (base ? w : h)/2; if (sx*2 > W*1.02 || sy*2 > H*1.02) continue;
    const st = Math.max(3, h*.03); for (let y = sy*.97; y <= H - sy*.97 + .1; y += st) for (let x = sx*.97; x <= W - sx*.97 + .1; x += st) { const p = [x, y, h, r + base, asp], s = rate(p, 14); if (top.length < 40 || s > top[top.length-1][0]) { top.push([s, ...p]); top.sort((a, b) => b[0] - a[0]); if (top.length > 40) top.pop(); } } }
  if (!top.length) return null; let best = null;
  for (const t of top) { let p = t.slice(1), s = rate(p, 40), d = [3, 3, 5, .02, .012]; for (let it = 0; it < 6; it++) { for (let j = 0; j < 5; j++) for (const m of [-1, -.5, .5, 1]) { const z = p.slice(); z[j] += d[j]*m; const v = rate(z, 40); if (v > s) { s = v; p = z; } } d = d.map(v => v*.65); } if (!best || s > best.s) best = {s, p}; }
  /* let each corner settle on its own, for photos taken at an angle */
  let q = (slab ? inner : box)(...best.p), s = quad(q, 48); for (const step of [3, 2, 1, .6]) for (let it = 0; it < 2; it++) for (let c = 0; c < 4; c++) for (const [a, b] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) { const z = q.map(v => v.slice()); z[c][0] += a*step; z[c][1] += b*step; const v = quad(z, 48); if (v > s + .002) { s = v; q = z; } }
  /* first corner is always the one nearest the photo's top left */
  let f = 0; q.forEach((p, i) => { if (p[0] + p[1] < q[f][0] + q[f][1]) f = i; }); q = [0, 1, 2, 3].map(i => q[(f + i) % 4]);
  return {q: q.map(([x, y]) => [Math.max(0, Math.min(1, x/W)), Math.max(0, Math.min(1, y/H))]), score: s};
}
return { find };
})();
