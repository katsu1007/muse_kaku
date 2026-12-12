/* 線の説明の割合（カバレッジ）— 図面の線のうち「見積に説明が付いた」物の
 * 長さの割合を報告だけする純粋関数。DOMに触らない。区画・器具・部屋・面積・
 * 見積の数字には一切使わない（表示専用の覚え書き）。
 *
 * 「説明が付いた」のv1定義（優先順に1本ずつ数える。重複計上しない）：
 *   0. 寸法線らしい線：どちらにも入れず、別枠でメートルを出す。
 *   1. 区画の面の辺：区画（faces）の輪郭の辺に載る線。面の辺は壁でもあるので
 *      「壁」はここに含める（壁だけを別に分けない）。
 *   2. 器具：器具の箱の中・辺に載る線。
 *   3. 開口・ドア：開口の走り・ドアの円弧／扉の板に載る線。
 * 家具の線は「見積の説明」には数えず、別枠で出す。
 *
 * 許容差（選んだ理由）：
 *   FACE_TOL / OPEN_TOL = 0.01m（1cm。設計書の目安どおり）。
 *     legacy.js は座標を1mmに丸めて渡し、区画の輪郭の辺は壁の線そのもの
 *     なので、丸め誤差を吸収できれば十分。壁の厚みはふつう100mm以上ある
 *     ので、1cmなら隣の平行線（二重線のもう1本）を誤って拾わない。
 *   FIX_TOL = 0.01m（同上。器具の箱は読み取りが付けた外形で、輪郭の線は
 *     箱の辺かその内側にあるため、中点が箱＋1cmに入る物だけを数える）。
 *   ARC_TOL = 0.05m（ドア円弧：エンジンは円弧を短い線の連なりで渡す。
 *     端点は半径 r の円の上にあるはずだが、近似の刻みで少しずれるため、
 *     半径との差 5cm までを許す。5cm はドア半径（0.45〜1.25m）に比べて小さい）。
 *   PARALLEL_DEG = 5°（辺に載る判定の平行条件。1cm の許容差と組み合わせると、
 *     5°を超えて交わる線は端点が辺から外れるので、実質はもっと厳しい）。
 *   DIM_TEXT_DIST = 0.25m（JWW の寸法値テキストと寸法線の距離。文字は寸法線の
 *     上・そばに置かれるが、文字の起点は文字の端なので、文字高さ分（実寸で
 *     10〜20cm 程度）の余裕を見た。未検証のヒューリスティック）。
 *   DXF の寸法線：定義点の間隔に平行で、間隔から 0.005〜1.0m 離れ、寸法文字が
 *     線の中点から 0.8m 以内にある線。寸法線は測る物の辺から少し離して描く
 *     のが通例のため、辺そのもの（ずれ 0）は入れない。下限 5mm は丸め誤差と
 *     辺そのものを避けるため、上限 1.0m は寸法線の引き出しの目安。
 *
 * 寸法線らしい線の判定（未検証。確かさは最終報告の未決事項に残す）：
 *   DXF：dims（extractDxfDims）の定義点 p1・p2 の幾何から上の条件で判定する。
 *     ただし読み取りエンジンは DIMENSION を線にも文字にもしない（KE_parseDXF
 *     に DIMENSION の扱いが無いことを old/index.html で確認）ため、DXF では
 *     寸法線そのものが線プールに入っておらず、dimLikeLen はほぼ 0 になる見込み。
 *     また dims の座標は回転前のファイル座標（mm）で、線プールは回転後の座標
 *     （m）のため、回転のある図面では定義点の幾何がずれる（注記に残す）。
 *   JWW：dims が無いので、形＋寸法値テキストで判定する。寸法値らしい文字
 *     （数字だけ・2桁以上・50〜30000）が線の中点そば（0.25m以内）にあり、
 *     文字の射影が線の範囲に入る線を寸法線らしいとする。部屋番号などの
 *     数字の文字を拾う可能性があり、確かさは未検証。
 *
 * 色：RG.segs には s[5] に色がある（js/kaku-engine.html の gkey 周りで確認）
 *   が、legacy.js の allSegs 取り出しは座標4つだけで色を落としているため、
 *   このモジュールの入力（allSegs プール）には色が無い。byColor は null＋注記。
 * レイヤー：plan.segs にはレイヤーが無いため、allSegs と並びのレイヤー配列
 *   （legacy.js が取る out.allSegLayers）を入力 layers として使う。
 *   layers が無ければ byLayer は null＋注記。
 *
 * 入力（どれも無くてよい）:
 *   { segs // allSegsプール（間引き前の全線）。無ければ plan.segs。[[x1,y1,x2,y2],...]（m）
 *     layers // segsと並びのレイヤー名配列。無ければ null
 *     faces // plan.faces [{poly:[[x,y],...]}]
 *     zones // computeZonesの結果（v1では使わない。面の辺で数える。将来用に受け取るだけ）
 *     fixtures // 昇格込みの全器具 [{b:[x0,y0,x1,y1]}]
 *     furn // 家具クラスタ [{b:[x0,y0,x1,y1]}]
 *     doors // [{c:[x,y], m:[x,y]|null, r}]、open // {区画i:[{a,b}]} または [{a,b}]
 *     texts // つなぎ済み文字 [{t,x,y}]、dims // extractDxfDimsの結果、dimCheck、analysis }
 * 出力:
 *   { totalLen, totalSegs, explainedLen, explainedPct, explainedPctTotal,
 *     byCat: { face, fixture, opening }, byCatSegs: { face, fixture, opening },
 *     denomLen, dimLikeLen, dimLikeSegs, furnLen, furnSegs,
 *     unexplainedLen, unexplainedPct, unexplainedPctTotal, unexplainedSegs,
 *     byLayer: [{layer, len, segs}] | null, byColor: null, notes: [] }
 *   explainedPct = explainedLen / (totalLen - dimLikeLen)（主）。
 *   explainedPctTotal = explainedLen / totalLen（併記）。
 */

const FACE_TOL = 0.01;    /* 面の辺・開口の走りに載ると見る許容差（m） */
const FIX_TOL = 0.01;     /* 器具・家具の箱に入ると見る余裕（m） */
const OPEN_TOL = 0.01;    /* 開口の走りに載ると見る許容差（m） */
const ARC_TOL = 0.05;     /* ドア円弧の半径との差の許容（m） */
const ARC_MAX_LEN = 0.6;  /* 円弧の近似線と見る長さの上限（m）。エンジンの円弧の刻みは
 * 10°程度で、半径1.25mでも弦は約0.22m。30°の粗い近似（弦0.52m）でも
 * 拾えるよう 0.6m まで許す。両端点が円の上にある条件が主で、長さは補助 */
const PAR_SIN = 0.0872;   /* sin(5°)。平行と見る条件 */
const DIM_TEXT_DIST = 0.25; /* JWW：寸法値テキストと寸法線の距離の上限（m） */
const DIM_MIN_LEN = 0.3;  /* 寸法線らしいと見る線の長さの下限（m） */
const DIM_OFFSET_MIN = 0.005; /* DXF：寸法線と定義点間隔の距離の下限（m） */
const DIM_OFFSET_MAX = 1.0;   /* DXF：寸法線と定義点間隔の距離の上限（m） */
const DIM_TEXT_NEAR = 0.8;    /* DXF：寸法文字と線の中点の距離の上限（m） */

const r3 = v => Math.round(v * 1000) / 1000;
const r4 = v => Math.round(v * 10000) / 10000;
const fin = v => Number.isFinite(v) ? v : NaN;
const cross = (ax, ay, bx, by) => ax * by - ay * bx;
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

/* 一様グリッドの索引。bbox で入れて bbox で引く（候補の絞り込みだけ。判定は別） */
function makeGrid(cell) {
  const map = new Map();
  const key = (cx, cy) => cx + ':' + cy;
  return {
    add(x0, y0, x1, y1, item) {
      const ax = Math.floor(Math.min(x0, x1) / cell), bx = Math.floor(Math.max(x0, x1) / cell);
      const ay = Math.floor(Math.min(y0, y1) / cell), by = Math.floor(Math.max(y0, y1) / cell);
      for (let cx = ax; cx <= bx; cx++) for (let cy = ay; cy <= by; cy++) {
        const k = key(cx, cy);
        let arr = map.get(k);
        if (!arr) { arr = []; map.set(k, arr); }
        arr.push(item);
      }
    },
    query(x0, y0, x1, y1) {
      const out = new Set();
      const ax = Math.floor(Math.min(x0, x1) / cell), bx = Math.floor(Math.max(x0, x1) / cell);
      const ay = Math.floor(Math.min(y0, y1) / cell), by = Math.floor(Math.max(y0, y1) / cell);
      for (let cx = ax; cx <= bx; cx++) for (let cy = ay; cy <= by; cy++) {
        const arr = map.get(key(cx, cy));
        if (arr) for (const it of arr) out.add(it);
      }
      return [...out];
    },
  };
}

const validPt = p => Array.isArray(p) && p.length >= 2 && Number.isFinite(+p[0]) && Number.isFinite(+p[1]);
const normBox = b => {
  if (!Array.isArray(b) || b.length < 4) return null;
  const v = b.slice(0, 4).map(Number);
  if (v.some(x => !Number.isFinite(x))) return null;
  return [Math.min(v[0], v[2]), Math.min(v[1], v[3]), Math.max(v[0], v[2]), Math.max(v[1], v[3])];
};
/* 点が箱（余裕 tol 付き）の中か */
const inBox = (x, y, b, tol) => x >= b[0] - tol && x <= b[2] + tol && y >= b[1] - tol && y <= b[3] + tol;
/* 線が辺（ax,ay)-(bx,by) に載るか：平行・両端点が辺の直線から許容差以内・射影が重なる */
function onEdge(x1, y1, x2, y2, ux, uy, L, e, tol) {
  if (Math.abs(cross(ux, uy, e.ux, e.uy)) > PAR_SIN) return false;
  if (Math.abs(cross(e.ux, e.uy, x1 - e.ax, y1 - e.ay)) > tol) return false;
  if (Math.abs(cross(e.ux, e.uy, x2 - e.ax, y2 - e.ay)) > tol) return false;
  const t1 = (x1 - e.ax) * e.ux + (y1 - e.ay) * e.uy;
  const t2 = (x2 - e.ax) * e.ux + (y2 - e.ay) * e.uy;
  const ov = Math.min(Math.max(t1, t2), e.len) - Math.max(Math.min(t1, t2), 0);
  return ov > 1e-9;
}
/* 点から線分への距離と、線分上への射影の割合（0〜1） */
function ptSeg(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / L2));
  return { d: Math.hypot(x - (x1 + dx * t), y - (y1 + dy * t)), t };
}

export function computeCoverage(input = {}) {
  const notes = [];
  const inp = (input && typeof input === 'object') ? input : {};
  const rawSegs = Array.isArray(inp.segs) ? inp.segs : [];
  const layers = Array.isArray(inp.layers) ? inp.layers : null;
  const faces = Array.isArray(inp.faces) ? inp.faces : [];
  const fixtures = Array.isArray(inp.fixtures) ? inp.fixtures : [];
  const furn = Array.isArray(inp.furn) ? inp.furn : [];
  const doors = Array.isArray(inp.doors) ? inp.doors : [];
  const texts = Array.isArray(inp.texts) ? inp.texts : [];
  const dims = Array.isArray(inp.dims) ? inp.dims : [];

  /* 線プール：有効な座標の物だけを数える（長さ 0 の線は長さにも件数にも入れない） */
  const segs = [];
  rawSegs.forEach((s, i) => {
    if (!Array.isArray(s) || s.length < 4) return;
    const v = s.slice(0, 4).map(Number);
    if (v.some(x => !Number.isFinite(x))) return;
    const L = Math.hypot(v[2] - v[0], v[3] - v[1]);
    if (!(L > 1e-9)) return;
    segs.push({ x1: v[0], y1: v[1], x2: v[2], y2: v[3], len: L, i });
  });
  const totalLen = segs.reduce((s, g) => s + g.len, 0);

  /* 1) 区画の面の辺の索引 */
  const faceGrid = makeGrid(0.5);
  let faceEdges = 0;
  for (const f of faces) {
    const poly = (f && Array.isArray(f.poly)) ? f.poly.filter(validPt) : [];
    if (poly.length < 2) continue;
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k], b = poly[(k + 1) % poly.length];
      const dx = +b[0] - +a[0], dy = +b[1] - +a[1];
      const len = Math.hypot(dx, dy);
      if (!(len > 1e-9)) continue;
      const e = { ax: +a[0], ay: +a[1], ux: dx / len, uy: dy / len, len };
      faceGrid.add(a[0], a[1], b[0], b[1], e);
      faceEdges++;
    }
  }

  /* 2) 器具・家具の箱の索引 */
  const boxGrid = (list, cell) => {
    const g = makeGrid(cell);
    for (const it of list) {
      const b = normBox(it && it.b);
      if (!b) continue;
      g.add(b[0], b[1], b[2], b[3], b);
    }
    return g;
  };
  const fixGrid = boxGrid(fixtures, 1.0);
  const furnGrid = boxGrid(furn, 1.0);

  /* 3) 開口の走り・ドアの扉の板の索引（ドアの円弧は別にドアの中心で見る） */
  const openGrid = makeGrid(1.0);
  const runs = [];
  const open = inp.open;
  const runLists = Array.isArray(open) ? [open]
    : (open && typeof open === 'object' ? Object.values(open) : []);
  for (const list of runLists) {
    if (!Array.isArray(list)) continue;
    for (const r of list) {
      if (!r || !validPt(r.a) || !validPt(r.b)) continue;
      const dx = +r.b[0] - +r.a[0], dy = +r.b[1] - +r.a[1];
      const len = Math.hypot(dx, dy);
      if (!(len > 1e-9)) continue;
      const e = { ax: +r.a[0], ay: +r.a[1], ux: dx / len, uy: dy / len, len };
      runs.push(e);
      openGrid.add(r.a[0], r.a[1], r.b[0], r.b[1], e);
    }
  }
  const doorGrid = makeGrid(1.0);
  const doorList = [];
  for (const d of doors) {
    if (!d || !validPt(d.c)) continue;
    const r = +d.r || 0.8;
    if (!(r > 0)) continue;
    const door = { cx: +d.c[0], cy: +d.c[1], r };
    doorList.push(door);
    doorGrid.add(door.cx - r, door.cy - r, door.cx + r, door.cy + r, door);
    if (validPt(d.m)) { /* 扉の板（吊り元→先端）は開口の走りと同じ扱い */
      const dx = +d.m[0] - door.cx, dy = +d.m[1] - door.cy;
      const len = Math.hypot(dx, dy);
      if (len > 1e-9) {
        const e = { ax: door.cx, ay: door.cy, ux: dx / len, uy: dy / len, len };
        runs.push(e);
        openGrid.add(door.cx, door.cy, +d.m[0], +d.m[1], e);
      }
    }
  }

  /* 4) 寸法線らしい線の材料 */
  /* DXF：定義点つきの直線・平行寸法だけを使う（角度・半径・直径・座標寸法は
   * 寸法線の形が違うので対象外）。p1・p2・文字位置は mm なので m に直す */
  const dxfDims = [];
  for (const d of dims) {
    if (!d || (d.type !== 'linear' && d.type !== 'aligned')) continue;
    const p1 = d.p1 && (Array.isArray(d.p1) ? [+d.p1[0], +d.p1[1]] : [+d.p1.x, +d.p1.y]);
    const p2 = d.p2 && (Array.isArray(d.p2) ? [+d.p2[0], +d.p2[1]] : [+d.p2.x, +d.p2.y]);
    if (!p1 || !p2 || p1.some(x => !Number.isFinite(x)) || p2.some(x => !Number.isFinite(x))) continue;
    const a = [p1[0] / 1000, p1[1] / 1000], b = [p2[0] / 1000, p2[1] / 1000];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const span = Math.hypot(dx, dy);
    if (!(span >= 0.05)) continue;
    const tx = Number.isFinite(+d.x) ? +d.x / 1000 : null;
    const ty = Number.isFinite(+d.y) ? +d.y / 1000 : null;
    dxfDims.push({ ax: a[0], ay: a[1], ux: dx / span, uy: dy / span, nx: -dy / span, ny: dx / span, span, tx, ty });
  }
  const dimGrid = makeGrid(1.0);
  for (const d of dxfDims) dimGrid.add(d.ax - DIM_OFFSET_MAX, d.ay - DIM_OFFSET_MAX, d.ax + d.ux * d.span + DIM_OFFSET_MAX, d.ay + d.uy * d.span + DIM_OFFSET_MAX, d);
  /* JWW：寸法値らしい文字（数字だけ・2桁以上・50〜30000）だけを索引に入れる。
   * DXF で定義点つきの寸法がある時は DXF の幾何を優先し、こちらは使わない */
  const useDxfDims = dxfDims.length > 0;
  const dimTextGrid = makeGrid(0.5);
  let dimTextCount = 0;
  if (!useDxfDims) {
    for (const t of texts) {
      if (!t || !Number.isFinite(+t.x) || !Number.isFinite(+t.y)) continue;
      const s = String(t.t ?? t.s ?? '').replace(/,/g, '').trim();
      if (!/^\d{2,}$/.test(s)) continue;
      const v = parseFloat(s);
      if (!(v >= 50 && v <= 30000)) continue;
      dimTextGrid.add(+t.x, +t.y, +t.x, +t.y, { x: +t.x, y: +t.y });
      dimTextCount++;
    }
  }
  if (dxfDims.length) notes.push('DXFの寸法線判定は定義点の幾何で試みたが、読み取りエンジンはDIMENSIONを線にしないため寸法線らしい線はほぼ0になる見込み。また定義点は回転前の座標のため、回転のある図面では判定がずれる可能性がある');
  if (!useDxfDims && dimTextCount) notes.push('JWWの寸法線判定は形＋寸法値テキストのヒューリスティック（未検証）。数字の文字を寸法値と見なすため、部屋番号などを拾う可能性がある');

  /* 5) 1本ずつ、優先順に数える */
  const sum = { face: 0, fixture: 0, opening: 0, dimLike: 0, furn: 0, unexplained: 0 };
  const cnt = { face: 0, fixture: 0, opening: 0, dimLike: 0, furn: 0, unexplained: 0 };
  const byLayerMap = new Map();
  let doorArcMatched = 0;
  for (const g of segs) {
    const { x1, y1, x2, y2, len: L } = g;
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const ux = (x2 - x1) / L, uy = (y2 - y1) / L;
    const tol = FACE_TOL;
    let cat = null;
    /* 0. 寸法線らしい線（どちらにも入れない） */
    if (useDxfDims) {
      for (const d of dimGrid.query(Math.min(x1, x2) - DIM_OFFSET_MAX, Math.min(y1, y2) - DIM_OFFSET_MAX, Math.max(x1, x2) + DIM_OFFSET_MAX, Math.max(y1, y2) + DIM_OFFSET_MAX)) {
        if (L < DIM_MIN_LEN) break;
        if (Math.abs(cross(ux, uy, d.ux, d.uy)) > PAR_SIN) continue;
        const off = Math.abs((mx - d.ax) * d.nx + (my - d.ay) * d.ny);
        if (off < DIM_OFFSET_MIN || off > DIM_OFFSET_MAX) continue;
        const t1 = (x1 - d.ax) * d.ux + (y1 - d.ay) * d.uy;
        const t2 = (x2 - d.ax) * d.ux + (y2 - d.ay) * d.uy;
        const ov = Math.min(Math.max(t1, t2), d.span) - Math.max(Math.min(t1, t2), 0);
        if (ov < 0.5 * L) continue;
        if (d.tx == null || d.ty == null || dist(d.tx, d.ty, mx, my) > DIM_TEXT_NEAR) continue;
        cat = 'dimLike';
        break;
      }
    } else if (dimTextCount) {
      if (L >= DIM_MIN_LEN) {
        for (const t of dimTextGrid.query(mx - DIM_TEXT_DIST, my - DIM_TEXT_DIST, mx + DIM_TEXT_DIST, my + DIM_TEXT_DIST)) {
          /* ptSeg は線分への距離（端を越えた文字は端までの距離になる）なので、
           * 距離 0.25m 以内なら線の範囲±0.1m 程度の文字も拾う */
          if (ptSeg(t.x, t.y, x1, y1, x2, y2).d <= DIM_TEXT_DIST) { cat = 'dimLike'; break; }
        }
      }
    }
    /* 1. 区画の面の辺 */
    if (!cat) {
      for (const e of faceGrid.query(Math.min(x1, x2) - tol, Math.min(y1, y2) - tol, Math.max(x1, x2) + tol, Math.max(y1, y2) + tol)) {
        if (onEdge(x1, y1, x2, y2, ux, uy, L, e, FACE_TOL)) { cat = 'face'; break; }
      }
    }
    /* 2. 器具の箱 */
    if (!cat) {
      for (const b of fixGrid.query(mx, my, mx, my)) {
        if (inBox(mx, my, b, FIX_TOL) || (inBox(x1, y1, b, FIX_TOL) && inBox(x2, y2, b, FIX_TOL))) { cat = 'fixture'; break; }
      }
    }
    /* 3. 開口・ドア（走り／扉の板／円弧） */
    if (!cat) {
      for (const e of openGrid.query(Math.min(x1, x2) - OPEN_TOL, Math.min(y1, y2) - OPEN_TOL, Math.max(x1, x2) + OPEN_TOL, Math.max(y1, y2) + OPEN_TOL)) {
        if (onEdge(x1, y1, x2, y2, ux, uy, L, e, OPEN_TOL)) { cat = 'opening'; break; }
      }
      if (!cat && L <= ARC_MAX_LEN) {
        for (const dr of doorGrid.query(Math.min(x1, x2) - 0.1, Math.min(y1, y2) - 0.1, Math.max(x1, x2) + 0.1, Math.max(y1, y2) + 0.1)) {
          if (Math.abs(dist(x1, y1, dr.cx, dr.cy) - dr.r) <= ARC_TOL && Math.abs(dist(x2, y2, dr.cx, dr.cy) - dr.r) <= ARC_TOL) { cat = 'opening'; doorArcMatched++; break; }
        }
      }
    }
    /* 家具の箱（見積の説明には数えない。別枠） */
    if (!cat) {
      for (const b of furnGrid.query(mx, my, mx, my)) {
        if (inBox(mx, my, b, FIX_TOL) || (inBox(x1, y1, b, FIX_TOL) && inBox(x2, y2, b, FIX_TOL))) { cat = 'furn'; break; }
      }
    }
    if (!cat) cat = 'unexplained';
    sum[cat] += L;
    cnt[cat]++;
    if (cat === 'unexplained' && layers) {
      const ly = layers[g.i] == null ? '' : String(layers[g.i]);
      const cur = byLayerMap.get(ly) || { layer: ly, len: 0, segs: 0 };
      cur.len += L;
      cur.segs++;
      byLayerMap.set(ly, cur);
    }
  }

  const explainedLen = sum.face + sum.fixture + sum.opening;
  const denomLen = totalLen - sum.dimLike;
  const explainedPct = denomLen > 0 ? explainedLen / denomLen : 0;
  const explainedPctTotal = totalLen > 0 ? explainedLen / totalLen : 0;
  const unexplainedPct = denomLen > 0 ? sum.unexplained / denomLen : 0;
  const unexplainedPctTotal = totalLen > 0 ? sum.unexplained / totalLen : 0;

  let byLayer = null;
  if (layers) {
    byLayer = [...byLayerMap.values()]
      .map(o => ({ layer: o.layer, len: r3(o.len), segs: o.segs }))
      .sort((a, b) => b.len - a.len || b.segs - a.segs);
  } else {
    notes.push('レイヤー情報が無いためレイヤー別は出せない（allSegLayers が取れなかった）');
  }
  notes.push('色は allSegs には含まれないため出せない（RG.segs には s[5] に色があるが、legacy.js の allSegs 取り出しは座標4つだけ）');
  if (doorList.length && !doorArcMatched) notes.push('ドアの円弧に載る線が見つからなかった（segs に円弧が無い可能性。plan.segs にはドアの線が含まれない）');
  if (Array.isArray(inp.zones) && inp.zones.length) notes.push('区画（zones）は v1 では使わず、面（faces）の辺で数えた。表・タイトル欄の区画の辺も面として数えている');
  if (!faceEdges) notes.push('区画の面が無いため、面の辺に載る線は 0');
  if (!segs.length) notes.push('線が無いため割合は 0');

  return {
    totalLen: r3(totalLen),
    totalSegs: segs.length,
    explainedLen: r3(explainedLen),
    explainedPct: r4(explainedPct),
    explainedPctTotal: r4(explainedPctTotal),
    byCat: { face: r3(sum.face), fixture: r3(sum.fixture), opening: r3(sum.opening) },
    byCatSegs: { face: cnt.face, fixture: cnt.fixture, opening: cnt.opening },
    denomLen: r3(denomLen),
    dimLikeLen: r3(sum.dimLike),
    dimLikeSegs: cnt.dimLike,
    furnLen: r3(sum.furn),
    furnSegs: cnt.furn,
    unexplainedLen: r3(sum.unexplained),
    unexplainedPct: r4(unexplainedPct),
    unexplainedPctTotal: r4(unexplainedPctTotal),
    unexplainedSegs: cnt.unexplained,
    byLayer,
    byColor: null,
    notes,
  };
}
