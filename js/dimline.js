/* 寸法線の見分け（2026-12-16 実験の決めの組み込み）。
 * 目的は線プールから寸法線を外すことではなく、家具の接触判定でだけ無視すること。
 * 机の角から寸法線が出ていると、机の線の集まりが寸法線経由で壁の集まりと
 * つながってしまい、家具として外せなくなる（大天工業1Fで実測：机8台）。
 * 寸法線を面生成の線プールから外すと部屋面積が下がった（室内寸法線が面の分割に
 * 偶然役立っていた）ため、ここで返した線は「接触の橋にしない」使い方だけに限る。
 *
 * 決め（レイヤー・色は使わない。実測記録 work/dimline_2026-12-16/ と
 * work/dimline_general_2026-12-16/）：
 *  A. 寸法線本体：純数値テキスト（300mm以上）に対し、水平/垂直で長さが値(m)と
 *     一致（許容 max(0.03m, 値の2%)）、中点が文字から0.6m以内にある線のうち
 *     最も近い1本。アプリの文字には回転が無いため、実験の「向きが文字回転と合う」
 *     条件は入れていない（水平・垂直のどちらでも候補にする）。
 *  B. 同一直線上の重なり：Aと同一直線上（ずれ0.02m以内）で区間が0.05m超重なる
 *     水平/垂直線（合計寸法の重複線など）。
 *  C. ティック/端部スタブ：長さ0.45m以下で端点がA/Bの端点から0.05m以内にある線。
 *     0.1m超の物は寸法線に垂直な物だけ（同一直線上の長い線は棚の縁を巻き込む）。
 *
 * 前提と限界（一般化測定の実測）：
 *  ・座標が実寸mに正規化済みであること（アプリの plan.segs / texts は実寸m）。
 *  ・寸法チェーンが一本線で描かれた図面（ブラインドDXF型）は区間寸法を拾えない。
 *  ・寸法文字が無い図面では0件で、発火しない（誤判定もしない）。
 *  ・家具の中に書かれた寸法注記（値＝家具の辺）は誤って拾いうる（江南で3本の疑い）。
 *    接触判定で無視するだけなので、誤っても家具の辺1本が橋にならなくなるだけ。
 *
 * 引数：segs [[x1,y1,x2,y2], ...]（m）、texts [{t,x,y}, ...]（m）。
 * 戻り値：寸法線と判定した segs の番号の Set。 */

const NUM_RE = /^[\d,]+$/;
const normNum = t => String(t || '')
  .replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
  .replace(/[，、\s]/g, ',');

export function detectDimLines(segs = [], texts = []) {
  const dim = new Set();
  if (!segs.length || !texts.length) return dim;
  const nums = [];
  for (const t of texts) {
    if (!t || !Number.isFinite(t.x) || !Number.isFinite(t.y)) continue;
    const s = normNum(t.t).trim();
    if (!NUM_RE.test(s)) continue;
    const v = parseInt(s.replace(/,/g, ''), 10);
    if (!(v >= 300)) continue;
    nums.push({ v, x: t.x, y: t.y });
  }
  if (!nums.length) return dim;

  const len = s => Math.hypot(s[2] - s[0], s[3] - s[1]);
  const horiz = s => Math.abs(s[3] - s[1]) < 0.01;
  const vert = s => Math.abs(s[2] - s[0]) < 0.01;
  /* 水平/垂直の線だけが候補（寸法線本体・重なり）。長さで引けるよう並べておく */
  const hv = [];
  segs.forEach((s, i) => {
    if (!s || s.length < 4) return;
    if (!horiz(s) && !vert(s)) return;
    hv.push({ i, s, l: len(s), mx: (s[0] + s[2]) / 2, my: (s[1] + s[3]) / 2, h: horiz(s) });
  });
  if (!hv.length) return dim;
  const byLen = hv.slice().sort((a, b) => a.l - b.l);

  /* A. 寸法線本体 */
  for (const n of nums) {
    const want = n.v / 1000, tol = Math.max(0.03, want * 0.02);
    /* 長さが合う範囲だけ二分探索で絞る */
    let lo = 0, hi = byLen.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (byLen[m].l < want - tol) lo = m + 1; else hi = m; }
    let best = null, bestD = Infinity;
    for (let k = lo; k < byLen.length && byLen[k].l <= want + tol; k++) {
      const c = byLen[k];
      const d = Math.hypot(c.mx - n.x, c.my - n.y);
      if (d <= 0.6 && d < bestD) { best = c; bestD = d; }
    }
    if (best) dim.add(best.i);
  }
  if (!dim.size) return dim;

  /* B. 同一直線上の重なり */
  const base = [...dim].map(i => segs[i]);
  for (const c of hv) {
    if (dim.has(c.i)) continue;
    const s = c.s;
    for (const b of base) {
      if (c.h && horiz(b) && Math.abs(s[1] - b[1]) <= 0.02) {
        const ov = Math.min(Math.max(s[0], s[2]), Math.max(b[0], b[2]))
          - Math.max(Math.min(s[0], s[2]), Math.min(b[0], b[2]));
        if (ov > 0.05) { dim.add(c.i); break; }
      } else if (!c.h && vert(b) && Math.abs(s[0] - b[0]) <= 0.02) {
        const ov = Math.min(Math.max(s[1], s[3]), Math.max(b[1], b[3]))
          - Math.max(Math.min(s[1], s[3]), Math.min(b[1], b[3]));
        if (ov > 0.05) { dim.add(c.i); break; }
      }
    }
  }

  /* C. ティック/端部スタブ */
  const ends = [];
  for (const i of dim) {
    const s = segs[i], h = horiz(s);
    ends.push([s[0], s[1], h], [s[2], s[3], h]);
  }
  /* 端点の格子（0.05mの許容で引く） */
  const cell = new Map();
  const ck = (x, y) => Math.round(x / 0.05) + ',' + Math.round(y / 0.05);
  ends.forEach(e => {
    const k = ck(e[0], e[1]);
    if (!cell.has(k)) cell.set(k, []);
    cell.get(k).push(e);
  });
  segs.forEach((s, i) => {
    if (dim.has(i) || !s || s.length < 4) return;
    const l = len(s);
    if (!(l > 0) || l > 0.45) return;
    for (const [x, y] of [[s[0], s[1]], [s[2], s[3]]]) {
      const ax = Math.round(x / 0.05), ay = Math.round(y / 0.05);
      let hit = false;
      for (let gx = ax - 1; gx <= ax + 1 && !hit; gx++) for (let gy = ay - 1; gy <= ay + 1 && !hit; gy++) {
        for (const e of cell.get(gx + ',' + gy) || []) {
          if (Math.abs(x - e[0]) <= 0.05 && Math.abs(y - e[1]) <= 0.05
            && (l <= 0.1 || (e[2] && vert(s)) || (!e[2] && horiz(s)))) { hit = true; break; }
        }
      }
      if (hit) { dim.add(i); return; }
    }
  });
  return dim;
}
