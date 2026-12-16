/* 家具（机・椅子など）の検出 — 図面の線から「形の集まり」を切り出して特徴を出す。
 * 器具の読み取り（js/legacy.js、衛生器具が対象）とは別に、線の集まりを端点の近さでつなぎ、
 * 外形・曲線の割合・閉じ具合・内側の線の本数を数える。判定（何であるか）は js/symdict.js が行い、
 * ここでは幾何の特徴だけを返す。壁のように図面全体につながる線は巨大な集まりになるので、
 * 大きさで候補から外れる。交点で交わるだけの線（机の上に乗る椅子など）はつながったと見ない
 * （端点同士の近さだけでつなぐ）ので、重なっていても別々の形として残る。 */

const TOL = 0.045;   /* 端点同士を「つながっている」と見る距離（m） */
const CELL = 0.05;   /* 空間グリッドの一辺（m） */
const SHORT_SEG = 0.08; /* これより短い線は「曲線の近似」と見る長さ（m）。円弧はエンジンが短い線の連なりで渡してくる */

const q3 = v => Math.round(v * 1000) / 1000;
const segLen = s => Math.hypot(s[2] - s[0], s[3] - s[1]);
const TOILET_ROW_MIN = 3; /* 便器・小便器の列と見る中心の数。3個以上で落とす：2個の列（小便器列の帯など）は
 * 無分類で表示に出ないため残し、机と誤認したブース列（便器3個）だけを消す。2にすると2個の列も消える。 */
const SPLIT_LEN = 1.0; /* これ以上の長さの線を外して分け直す時の境目（m）。机・椅子が長い線で壁や他の家具と
 * つながって1つの塊になった時、その長い線を外すと元の形が分かれる（kaku_generation の split と同じ考え）。
 * ただし外した後で有効なかたまりが1つもできなければ、元の塊をそのまま使う。
 * 分け直しは400本超の塊だけにする（2026-12-07測定：小さい塊にも掛けると、
 * ベンチ机の自分の長い辺（6.05mなど）が外れて机が消える。向き付き外形も同日測定で
 * 回転椅子を洗面器・流しに化けさせたため入れていない。記録 work/chairfix/CHAIR_DESK_FIX_2026-12-07.md）。 */

/* かたまりの線のうち、ドアの部品（開く円弧の上・吊り元から半径方向に出る扉の板）に乗る長さの割合
 * （kaku_generation からの取り込み・2026-12-02） */
function doorPartShare(segs, dr) {
  const r = +dr.r || 0.8, hx = dr.c[0], hy = dr.c[1];
  let all = 0, on = 0;
  for (const s of segs) {
    const L = Math.hypot(s[2] - s[0], s[3] - s[1]); all += L;
    const d0 = Math.hypot(s[0] - hx, s[1] - hy), d1 = Math.hypot(s[2] - hx, s[3] - hy);
    if (Math.abs(d0 - r) < 0.05 && Math.abs(d1 - r) < 0.05) { on += L; continue; }        // 円弧の上
    const cr = Math.abs((s[2] - s[0]) * (hy - s[1]) - (s[3] - s[1]) * (hx - s[0])) / (L || 1);   // 吊り元から線までの距離
    if (cr < 0.05 && Math.max(d0, d1) < r + 0.05) on += L;                                  // 吊り元を通る扉の板
  }
  return all > 0 ? on / all : 0;
}

/* segs: [[x1,y1,x2,y2], ...]（m）。fixtures: [{ b:[x0,y0,x1,y1] }]、doors: [{ c:[x,y], r }]。
 * 戻り値: [{ b, short, long, arcShare, closed, dividers, n, coreTiny, cornerArc, medRel }]
 * （short/long は mm、b は m。coreTiny は中央の微小線の本数＝水栓の小円の材料、sw.62。
 * cornerArc/medRel は大きさに依らない形の特徴、sw.70 の材料：
 * cornerArc＝外形の四隅（25%×25%）にある短い線の長さ割合（角の丸みの材料）、
 * medRel＝線の長さの中央値÷外形の長辺（線の粗さの材料）） */
export function detectFurniture(segs, fixtures = [], doors = [], opts = {}) {
  /* opts.dimSegs：寸法線の番号の集まり（js/dimline.js、segs の番号）。
   * 寸法線は集まりの橋にしない。机の角から寸法線が出ていると、机が壁の巨大な
   * 集まりに飲み込まれて候補から落ちるため（大天1Fで実測）。
   * ただし寸法線を線ごと除くと、長辺が寸法線と重なって描かれたカウンター
   * （江南 986×6490、長辺2本が「6,490」「6,350」の寸法線）が壊れて候補から
   * 消え、候補の中の寸法線が数えていた dividers も減って机 hit が落ちた
   * （日本モウルド 930×2648、2026-12-16 実測）。そこで寸法線は線として残し、
   * 集まり分けでだけ橋にしない。両端が同じ集まりに触れる寸法線（家具の辺）と、
   * 家具サイズに収まる範囲で2つの集まりをつなぐ寸法線（カウンターの長辺）だけ、
   * 後からその集まりの線として取り込む。壁の巨大な集まりとはつながない。
   * 線プール自体は変えない（ここで扱うのは家具の集まり分けの中だけ） */
  const dimSegs = (opts && opts.dimSegs) || null;
  const S = [], isDim = [];
  (segs || []).forEach((s, i) => {
    if (s && s.length >= 4 && (Math.abs(s[2] - s[0]) > 1e-9 || Math.abs(s[3] - s[1]) > 1e-9)) {
      S.push(s); isDim.push(!!(dimSegs && dimSegs.has(i)));
    }
  });
  const n = S.length;
  if (!n) return [];

  /* 端点の近さで線をつなぐ（union-find）。寸法線は橋にしない */
  const par = new Int32Array(n);
  for (let i = 0; i < n; i++) par[i] = i;
  const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  const ends = []; /* {x, y, seg, pair} pair=別の線の端点と近かった印 */
  const grid = new Map();
  const cellOf = (x, y) => Math.floor(x / CELL) + ':' + Math.floor(y / CELL);
  S.forEach((s, i) => {
    [[s[0], s[1]], [s[2], s[3]]].forEach(([x, y]) => {
      const e = { x, y, seg: i, pair: false };
      const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
      for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const arr = grid.get(gx + ':' + gy); if (!arr) continue;
        for (const o of arr) {
          const dx = o.x - x, dy = o.y - y;
          if (dx * dx + dy * dy <= TOL * TOL) { if (!isDim[i] && !isDim[o.seg]) union(i, o.seg); e.pair = true; o.pair = true; }
        }
      }
      const k = cellOf(x, y);
      let arr = grid.get(k); if (!arr) { arr = []; grid.set(k, arr); }
      arr.push(e); ends.push(e);
    });
  });

  /* 寸法線の取り込み：両端が同じ集まりに触れる物はその集まりの辺として、
   * 2つの集まりをつなぐ物は、合わせた外形が家具候補の大きさ
   * （短辺2.0m以下・長辺7.2m以下・400本以下）に収まる時だけ橋として取り込む。
   * 片端だけ触れる物（机の角から出る寸法線）と、壁の巨大な集まりにつながる物は
   * 取り込まない。取り込んだ寸法線の端点も次の寸法線の触れ先になるので、
   * 変化が無くなるまで繰り返す */
  if (dimSegs && dimSegs.size) {
    const stat = new Map(); /* root -> {n, b} */
    const statOf = r => {
      let c = stat.get(r);
      if (!c) { c = { n: 0, b: [Infinity, Infinity, -Infinity, -Infinity] }; stat.set(r, c); }
      return c;
    };
    for (let i = 0; i < n; i++) {
      if (isDim[i]) continue;
      const c = statOf(find(i)), s = S[i];
      c.n++; c.b[0] = Math.min(c.b[0], s[0], s[2]); c.b[1] = Math.min(c.b[1], s[1], s[3]);
      c.b[2] = Math.max(c.b[2], s[0], s[2]); c.b[3] = Math.max(c.b[3], s[1], s[3]);
    }
    const merged = new Set(); /* 集まりに取り込んだ寸法線（S の番号） */
    const rootsAt = (x, y) => {
      const roots = new Set();
      const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
      for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const arr = grid.get(gx + ':' + gy); if (!arr) continue;
        for (const o of arr) {
          if (isDim[o.seg] && !merged.has(o.seg)) continue;
          const dx = o.x - x, dy = o.y - y;
          if (dx * dx + dy * dy <= TOL * TOL) roots.add(find(o.seg));
        }
      }
      return roots;
    };
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 0; i < n; i++) {
        if (!isDim[i] || merged.has(i)) continue;
        const s = S[i];
        const r0 = rootsAt(s[0], s[1]), r1 = rootsAt(s[2], s[3]);
        const roots = [...new Set([...r0, ...r1])];
        if (!roots.length || roots.length > 2) continue;
        if (roots.length === 1 && !(r0.has(roots[0]) && r1.has(roots[0]))) continue; /* 片端だけ */
        if (roots.length === 2) {
          const a = statOf(roots[0]), b = statOf(roots[1]);
          const x0 = Math.min(a.b[0], b.b[0], s[0], s[2]), x1 = Math.max(a.b[2], b.b[2], s[0], s[2]);
          const y0 = Math.min(a.b[1], b.b[1], s[1], s[3]), y1 = Math.max(a.b[3], b.b[3], s[1], s[3]);
          const w = x1 - x0, h = y1 - y0;
          if (a.n + b.n + 1 > 400 || Math.min(w, h) > 2.0 || Math.max(w, h) > 7.2) continue;
          /* つなぐ寸法線が家具の長辺そのもの（外形の長辺に近い長さ）の時だけ。
           * 小さいティックが隣り合う机2台の角に触れて1つにまとめるのを防ぐ
           * （大天 700×1100×2 が 700×2250 になった実測、2026-12-16） */
          if (segLen(s) < Math.max(w, h) * 0.75) continue;
        }
        /* 取り込む：寸法線と、つなぐ集まりを1つにする */
        const olds = roots.map(r => stat.get(r)).filter(Boolean);
        union(i, roots[0]);
        if (roots.length === 2) union(roots[0], roots[1]);
        merged.add(i); changed = true;
        const c = { n: 1, b: [Math.min(s[0], s[2]), Math.min(s[1], s[3]), Math.max(s[0], s[2]), Math.max(s[1], s[3])] };
        for (const o of olds) {
          c.n += o.n;
          c.b[0] = Math.min(c.b[0], o.b[0]); c.b[1] = Math.min(c.b[1], o.b[1]);
          c.b[2] = Math.max(c.b[2], o.b[2]); c.b[3] = Math.max(c.b[3], o.b[3]);
        }
        for (const r of roots) stat.delete(r);
        stat.set(find(i), c);
      }
    }
  }

  /* つながった集まりごとに特徴を出す。取り込まれなかった寸法線は単独の集まり
   * （1本）として残り、候補の本数条件で落ちる */
  const comp = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); let a = comp.get(r); if (!a) { a = []; comp.set(r, a); } a.push(i); }
  const pairOf = new Map(); /* seg -> [つながった端点数, 端点総数] */
  ends.forEach(e => { const a = pairOf.get(e.seg) || [0, 0]; a[1]++; if (e.pair) a[0]++; pairOf.set(e.seg, a); });

  /* 1m 以上の線を外して分け直す（split）。机・椅子が壁・テーブルなどの長い線で
   * 他の物とつながって1つの大きな塊になった時、その長い線を外すと元の形が分かれる。
   * 外した後の線を同じ端点の近さでつなぎ直し、3〜400本のかたまりだけを返す。
   * 有効なかたまりが1つもできなければ null（呼び出し元は元の塊を使う）。 */
  const splitComp = (idxs) => {
    const rest = idxs.filter(i => segLen(S[i]) < SPLIT_LEN);
    if (rest.length < 3) return null;
    const par2 = new Map(rest.map(i => [i, i]));
    const find2 = a => { while (par2.get(a) !== a) { par2.set(a, par2.get(par2.get(a))); a = par2.get(a); } return a; };
    const grid2 = new Map();
    const cell2 = (x, y) => Math.floor(x / CELL) + ':' + Math.floor(y / CELL);
    for (const i of rest) {
      const s = S[i];
      for (const [x, y] of [[s[0], s[1]], [s[2], s[3]]]) {
        const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
        for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
          const arr = grid2.get(gx + ':' + gy); if (!arr) continue;
          for (const o of arr) {
            const dx = o.x - x, dy = o.y - y;
            if (dx * dx + dy * dy <= TOL * TOL) { const a = find2(i), b = find2(o.seg); if (a !== b) par2.set(a, b); }
          }
        }
        const k = cell2(x, y);
        (grid2.get(k) || grid2.set(k, []).get(k)).push({ x, y, seg: i });
      }
    }
    const m2 = new Map();
    for (const i of rest) { const r = find2(i); (m2.get(r) || m2.set(r, []).get(r)).push(i); }
    const parts = [...m2.values()].filter(a => a.length >= 3 && a.length <= 400);
    return parts.length ? parts : null;
  };

  const cands = [], doorCands = [];
  for (const idxs of comp.values()) {
    if (idxs.length < 3) continue;
    /* 400本超の塊だけ、長い線を外して分け直す。元の塊はキャップで落ちるので、
     * 分けた結果が無駄になることはない（小さい塊に掛けると机の自分の長い辺が
     * 外れて机が消える。2026-12-07測定）。分け直しても何もできなければ従来どおり落とす。 */
    let parts = null;
    if (idxs.length > 400 && idxs.some(i => segLen(S[i]) >= SPLIT_LEN)) parts = splitComp(idxs);
    const use = (parts && parts.length) ? parts : (idxs.length <= 400 ? [idxs] : []);
    /* 分け直しで出た候補には split の印を付ける。元の塊の一部でしかないため、
     * 衛生器具の確定には使わない（symdict の classifyCluster が類似に落とす）。 */
    const fromSplit = !!(parts && parts.length);
    for (const idxs of use) {
    if (idxs.length < 3 || idxs.length > 400) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, len = 0, shortLen = 0, paired = 0, endTotal = 0;
    const segLens = [];
    for (const i of idxs) {
      const s = S[i];
      x0 = Math.min(x0, s[0], s[2]); x1 = Math.max(x1, s[0], s[2]);
      y0 = Math.min(y0, s[1], s[3]); y1 = Math.max(y1, s[1], s[3]);
      const L = Math.hypot(s[2] - s[0], s[3] - s[1]);
      len += L; if (L < SHORT_SEG) shortLen += L;
      segLens.push(L);
      const pr = pairOf.get(i); paired += pr[0]; endTotal += pr[1];
    }
    /* 角の丸み（cornerArc）：四隅の 25%×25% に中点がある短い線の長さ割合。
     * 小便器は壁側が直線・前縁だけが弧で四隅に短い線がほぼ無い（実測 12 件で平均 0.024・最大 0.084）のに、
     * 事務椅子は四隅とも丸く 0.26 前後になる（実測 225 件）。大きさに依らない形の特徴。
     * 線の粗さ（medRel）：中央値が長辺の半分を超える形は「数本の長い直線だけ」で、
     * 曲線を多数の短い線で近似する衛生器具の記号ではあり得ない（実測：小便器 0.008 前後、
     * 誤認された通り芯印などは 0.8〜1.0）。実測の記録は work/symdict/FEATURE_HUNT_2026-11-29.md */
    let cornerLen = 0;
    {
      const bw = x1 - x0, bh = y1 - y0;
      let k = 0;
      for (const i of idxs) {
        const s = S[i], L = segLens[k++];
        if (L >= SHORT_SEG || !(bw > 0) || !(bh > 0)) continue;
        const u = ((s[0] + s[2]) / 2 - x0) / bw, v = ((s[1] + s[3]) / 2 - y0) / bh;
        if ((u < 0.25 || u > 0.75) && (v < 0.25 || v > 0.75)) cornerLen += L;
      }
    }
    segLens.sort((a, b) => a - b);
    const medLen = segLens.length ? segLens[Math.floor(segLens.length / 2)] : 0;
    const w = x1 - x0, h = y1 - y0, short = Math.min(w, h), long = Math.max(w, h);
    if (short < 0.28 || short > 2.0 || long < 0.28 || long > 7.2) continue;
    const pairRatio = endTotal ? paired / endTotal : 0;
    if (pairRatio < 0.5) continue; /* 端点が半分もつながっていない形は、ばらけた線の集まりと見る */
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    /* 器具として拾われている物はそちらに任せる（二重に出さない） */
    let dup = false;
    for (const f of fixtures || []) {
      if (!f || !f.b) continue;
      const fx0 = Math.min(f.b[0], f.b[2]) - 0.06, fx1 = Math.max(f.b[0], f.b[2]) + 0.06;
      const fy0 = Math.min(f.b[1], f.b[3]) - 0.06, fy1 = Math.max(f.b[1], f.b[3]) + 0.06;
      if (cx >= fx0 && cx <= fx1 && cy >= fy0 && cy <= fy1) { dup = true; break; }
      const ix = Math.max(0, Math.min(x1, fx1 - 0.06) - Math.max(x0, fx0 + 0.06)), iy = Math.max(0, Math.min(y1, fy1 - 0.06) - Math.max(y0, fy0 + 0.06));
      const area = w * h, iou = (ix * iy) / (area + (fx1 - fx0) * (fy1 - fy0) - ix * iy || 1);
      if (iou > 0.35) { dup = true; break; }
    }
    /* 便器・小便器の列を包む集まりは家具ではない（試作2・絞り込み版）。
     * 三井屋 sample5：便器ブース3個分の線が1つの集まりになり、中心が便器の箱の
     * 隙間に落ちて上の重なり判定をすり抜け、ベンチデスク hit 0.984 になった。
     * 数えるのは種類が分かる便器・小便器（f.t が 'toilet'/'urinal'）の中心だけ。
     * 種類が分からない器具（t が無い・'other'・'unknown' 等）は数えない。
     * 洗面器（sink）・カウンター（counter/trough）・流し（slop）・浴槽（bath）も
     * 数えないので、洗面器が2つ載るカウンターのような家具候補は残る。 */
    let tuCount = 0;
    for (const f of fixtures || []) {
      if (!f || !f.b || (f.t !== 'toilet' && f.t !== 'urinal')) continue;
      const fcx = (Math.min(f.b[0], f.b[2]) + Math.max(f.b[0], f.b[2])) / 2;
      const fcy = (Math.min(f.b[1], f.b[3]) + Math.max(f.b[1], f.b[3])) / 2;
      if (fcx >= x0 && fcx <= x1 && fcy >= y0 && fcy <= y1) tuCount++;
    }
    if (tuCount >= TOILET_ROW_MIN) dup = true;
    if (dup) continue;
    /* ドア（扉の線＋開く円弧）の近くは椅子などと間違えやすいので出さない。ただし、ブースの便器・SK も必ずドアのそばに
       あるので、ドアのそばでも、かたまりの線がドアの部品（開く円弧の上・吊り元から出る扉の板）でできていない物は残す
       （大天の図面で、ブースの洋便器・掃除流しを落としていた。kaku_generation からの取り込み・2026-12-02） */
    let doorNear = false, doorSide = false;
    for (const dr of doors || []) {
      if (!dr || !dr.c) continue;
      const r = (+dr.r || 0.8) + 0.2;
      const near = Math.hypot(cx - dr.c[0], cy - dr.c[1]) < r || (dr.m && Math.hypot(cx - dr.m[0], cy - dr.m[1]) < r * 0.7);
      if (!near) continue;
      if (doorPartShare(idxs.map(i => S[i]), dr) >= 0.2) { doorNear = true; break; }
      doorSide = true;
    }
    if (doorNear) continue;
    /* ドアのそば（ドアの部品ではない）のかたまりは、前は出していなかった。今までの候補（並び・数・倍率の推定・一覧）を
       変えないよう、別の入れ物に分けて、いちばん後ろに「door」の印を付けて足す（器具への昇格だけが使う） */
    const into = doorSide ? doorCands : cands;
    into.push({
      b: [q3(x0), q3(y0), q3(x1), q3(y1)],
      short: Math.round(short * 1000), long: Math.round(long * 1000),
      arcShare: len > 0 ? Math.round(Math.min(1, shortLen / len) * 100) / 100 : 0,
      closed: pairRatio >= 0.75,
      pairRatio: Math.round(pairRatio * 100) / 100,
      dividers: 0, inner: 0, cross: false, n: idxs.length, members: new Set(idxs),
      cornerArc: len > 0 ? Math.round((cornerLen / len) * 1000) / 1000 : 0,
      medRel: long > 0 ? Math.round((medLen / long) * 1000) / 1000 : 0,
      ...(fromSplit ? { split: true } : {})
    });
    if (doorSide && doorCands.length >= 200) doorCands.pop();
    } /* 分け直したかたまり・元の塊の処理ここまで */
    if (cands.length >= 800) break;
  }

  /* 排水口の印（kaku_generation からの取り込み・2026-12-02）：中心から 1.5〜6cm の輪に乗る微小線（長さ 1.5cm 未満）の
   * 中点の数。流し台・SK は排水口の小さい円が中心に描かれ、細かい線が何十本も集まる。机の上の椅子には無い
   * （材料は js/furndetect.js の withDrain。大天の SK 候補で30本、机まわりの椅子は0本を実測） */
  const drainOf = (cands2) => {
    const cell = 0.2, grid = new Map();
    for (let i = 0; i < n; i++) {
      const s = S[i];
      if (Math.hypot(s[2] - s[0], s[3] - s[1]) >= 0.015) continue;
      const mx = (s[0] + s[2]) / 2, my = (s[1] + s[3]) / 2, k = Math.floor(mx / cell) + ':' + Math.floor(my / cell);
      (grid.get(k) || grid.set(k, []).get(k)).push([mx, my]);
    }
    for (const c of cands2) {
      const cx = (c.b[0] + c.b[2]) / 2, cy = (c.b[1] + c.b[3]) / 2;
      let cnt = 0;
      for (let gx = Math.floor((cx - 0.07) / cell); gx <= Math.floor((cx + 0.07) / cell); gx++)
        for (let gy = Math.floor((cy - 0.07) / cell); gy <= Math.floor((cy + 0.07) / cell); gy++) {
          const arr = grid.get(gx + ':' + gy); if (!arr) continue;
          for (const [mx, my] of arr) { const d = Math.hypot(mx - cx, my - cy); if (d >= 0.015 && d <= 0.06) cnt++; }
        }
      if (cnt >= 8) c.drain = cnt;
    }
  };
  const withDrain = (c) => { drainOf([c]); return c; };

  /* 内側の線（分割線・中心の十字など）を数える。候補の外形の中にすっぽり入る線だけを見る */
  const finish = (cands) => {
  if (cands.length) {
    const inset = 0.02;
    for (let i = 0; i < n; i++) {
      const s = S[i];
      const mx = (s[0] + s[2]) / 2, my = (s[1] + s[3]) / 2;
      for (const c of cands) {
        if (mx < c.b[0] || mx > c.b[2] || my < c.b[1] || my > c.b[3]) continue;
        const inside = s[0] > c.b[0] + inset && s[0] < c.b[2] - inset && s[2] > c.b[0] + inset && s[2] < c.b[2] - inset &&
                       s[1] > c.b[1] + inset && s[1] < c.b[3] - inset && s[3] > c.b[1] + inset && s[3] < c.b[3] - inset;
        if (!inside) continue;
        /* 中心を通る十字（通り芯の丸印など）は家具ではない印。輪郭につながっている場合もあるので、集まりの中の線も見る */
        const ccx = (c.b[0] + c.b[2]) / 2, ccy = (c.b[1] + c.b[3]) / 2;
        const horiz = Math.abs(s[3] - s[1]) < 0.02 && Math.abs(my - ccy) < 0.05 && Math.abs(s[2] - s[0]) > (c.b[2] - c.b[0]) * 0.7;
        const vert = Math.abs(s[2] - s[0]) < 0.02 && Math.abs(mx - ccx) < 0.05 && Math.abs(s[3] - s[1]) > (c.b[3] - c.b[1]) * 0.7;
        if (horiz) c.crossH = true;
        if (vert) c.crossV = true;
        if (c.members.has(i)) { c.inner++; continue; }
        c.dividers++;
      }
    }
    for (const c of cands) {
      c.cross = !!(c.crossH && c.crossV);
      delete c.crossH; delete c.crossV;
      c.dividers = Math.min(99, c.dividers);
      /* 水栓の小円の材料（sw.62）：集まり自身の線のうち、短辺の2%以下の微小線で、
       * 外形の中央 50%×50% に中点がある物の本数。壁掛け洗面器の水栓は Ø55mm 級の
       * 小円が多数の微小線で描かれ、ボウルの中央に来る（三井屋の洗面器3件で79本、
       * 同寸法帯の小便器・椅子は全件0本。~/workspace/kaku/work/correctness/
       * MITSUYA_BASIN_RESULTS.md）。判定は symdict 側（classifyCluster の水栓分岐）。 */
      const tinyMax = (c.short / 1000) * 0.02;
      const ccx = (c.b[0] + c.b[2]) / 2, ccy = (c.b[1] + c.b[3]) / 2;
      const hw = (c.b[2] - c.b[0]) * 0.25, hh = (c.b[3] - c.b[1]) * 0.25;
      let ct = 0;
      for (const i of c.members) {
        const s = S[i];
        if (Math.hypot(s[2] - s[0], s[3] - s[1]) > tinyMax) continue;
        const mx = (s[0] + s[2]) / 2, my = (s[1] + s[3]) / 2;
        if (Math.abs(mx - ccx) <= hw && Math.abs(my - ccy) <= hh) ct++;
      }
      c.coreTiny = ct;
      delete c.members;
    }
  }
  /* 円だけの形（通り芯の丸印・丸い記号）は、内側に自分の線が無い・中心に十字がある場合は家具と見ない */
  return cands.filter(c => !(c.arcShare >= 0.85 && c.inner === 0) && !(c.cross && c.arcShare >= 0.6)).slice(0, 500)
    .map(c => ({ b: c.b, short: c.short, long: c.long, arcShare: c.arcShare, closed: c.closed, dividers: c.dividers, n: c.n, coreTiny: c.coreTiny || 0, cornerArc: c.cornerArc || 0, medRel: c.medRel || 0, ...(c.split ? { split: true } : {}) }));
  };

  /* ドアのそばの物は後ろに door の印を付けて足す。排水口の印（drain）もここで付ける */
  return [
    ...finish(cands).map(withDrain),
    ...finish(doorCands).map(c => withDrain({ ...c, door: true })),
  ];
}

/* ドアのそばの候補（door の印）を除いた、いつもの候補だけを返す。倍率の推定や一覧など、
 * 前と同じ答えが要る場所はこれを使う（kaku_generation からの取り込み・2026-12-02） */
export function baseFurn(list) {
  return (list || []).filter(c => !(c && c.door));
}
