/* Magic Fill — 部屋の面積を塗りつぶしで測る答え合わせ（sw.106・pdf2takeoff発想の切り出し）。
 * pdf2takeoff の Magic Fill（flood fill＋ドアの隙間閉じ）の考え方を、KAKUの線と
 * 面に合う形で独自コードで書いたもの。pdf2takeoff のコードは読まない・コピーしない・
 * 実行しない・インストールしない（TRIAL_2026-12-12.md §11 の実測だけを比べの基準にする）。
 *
 * 測り方（ラスターの塗りつぶし）：
 *   1) シートごと（analysis.sheets。表・表題欄のシートは除く）に、図面の線を
 *      5cm の格子に描いて壁にする。シートが無い図面は図面全体を1枚のシートとする。
 *      壁は表示ONの線（plan.segs。間引き解消済み）だけを使う。表示OFFグループの
 *      線（allSegs）は使わない（別案の線が幻の壁になるため。coverage.js とは違う選択）。
 *   2) ドアの隙間を閉じる：長さ 0.3m 以上の線の端点どうしで、距離 1.0m 以内・
 *      ほぼ同じ向き（20°以内）・隙間が線の向きに沿っている物を橋でつなぐ。
 *      pdf2takeoff の doorwayRule（1.0m までの開口を閉じる）と同じ上限。
 *      端点と線の途中はつながない（途中で止まる間仕切りは本物の開口のため）。
 *      さらに、橋の両端はどちらも面の辺の近く（0.05m 以内）になければならない。
 *      ドアの隙間は壁の端で、壁の端は面の辺の上にあるため。家具の線どうしや
 *      寸法線の端点をつないで幻の壁を作らないための絞り込み（v1の目安）。
 *   3) 中の点：KAKUの面（plan.faces）の最深部。重心・外形の中心・面の中心のうち
 *      面の内側に確かに入る物を選び、どれも入らなければ格子で一番壁から遠い
 *      内側の点を探す。ラベルの挿入点は使わない（試用で線の上に載って失敗したため）。
 *      選んだ点のマスが線でふさがっていれば、0.5m まで周りを探してずらす。
 *      ずらせなければ「中の点の失敗」として数える（試用の失敗 (a) の数え直し）。
 *   4) 4方向の塗りつぶしでつながった領域を1つに数える（8方向でつながった壁は
 *      4方向の塗りつぶしを通さないので、斜めの壁の継ぎ目から漏れない）。
 *      領域ごとに面積と外形の箱を出す。
 *   5) 面と領域の比べは「領域ごと」にする：同じ領域に中の点が入る面は、その
 *      面の面積を足し合わせて領域の塗りつぶし面積と比べる（1部屋が複数の面に
 *      割れている図面で、面1つと部屋全体を比べる間違いをしないため）。
 *      同じ名前の面でも、シート・領域が違えば足し合わせない（試用の罠 (b)。
 *      金型作成室（奥）は KAKU が3つの区画を足して 171.19㎡になっていたが、
 *      塗りつぶしは1領域 65.68㎡だった）。
 *
 * 判定（v1の目安。塗りつぶしは第二の意見で、KAKUの面・部屋の面積を置き換えない）：
 *   - match：領域の面積が面の合計の 0.5〜2.0倍
 *   - small：0.5倍未満（中の点がブース・家具の小さいセルに入った。試用の
 *     会議室C 1.60㎡・WC 0.91㎡・女子トイレ 0.11㎡と同じ形）
 *   - leak：2.0倍超、または塗りつぶしの箱がシートの箱の 8割以上
 *     （壁が閉じていない所で床全体に漏れた。試用の男子トイレ・事務所
 *     505.95㎡と同じ形。箱も床全体と同一になる）
 *   面積 0.25㎡未満の面は測らない（微小な輪。polygonize.js と同じ下限）。
 *   シートの箱に入らない面は測らない（表・表題欄の中の面など）。
 *
 * 返すのは表示・報告だけの集計で、区画・器具・部屋・見積の数字には一切使わない。
 * 食い違いは要確認に出すだけで、勝手に直さない（自動補正はしない）。
 *
 * 測る面の範囲（呼ぶ側で決める）：面は「部屋と判定された物」だけを渡すこと。
 * 全部の面を渡すと、巨大な外側の面・表の中の面まで測って部屋の比べが汚れる
 * （sample3で1086㎡の面が混ざった）。roomIds（測る面の i の集合）を渡すと、
 * それ以外の面は測らず skippedNotRoom に数える。roomIds が無ければ全部測る
 * （モジュールの単体テスト用。アプリ・検証ダンプでは roomIds を渡すこと）。
 *
 * measureMagicFill({ segs, faces, sheets, roomIds })
 *   segs   図面の線 [[x1,y1,x2,y2],...]（m）。plan.segs を渡すこと
 *   faces  KAKUの面 [{ i, name, area, poly:[[x,y],...], cx, cy }]（m・㎡）
 *   sheets analysis.sheets [{ box:[x0,y0,x1,y1] (m), title, kind }]
 *   roomIds 測る面の i の集合（Array・Set）。無ければ全部測る
 *   戻り値 null … 測る面が無い・線が無い時
 *   戻り値 { cell, bridges, bridgesSmall, sheets:[{title,kind,box,faces,seeded,seedFail}],
 *             faces:[{i,name,sheet,faceArea,fillArea,ratio,status,seed,shifted}],
 *             regions:[{sheet,key,bbox,fillArea,faceArea,faceCount,names,ratio,status}],
 *             byName:[{name,sheet,fillArea,kakuArea,faces,ratio,status}],
 *             counts:{faces,seeded,seedFail,outsideSheet,skippedSmall,skippedNotRoom,regions,match,leak,small},
 *             notes:[] }
 *     bridgesSmall は橋のうち隙間 0.35m 未満の物（二重線の壁のふちをふさいだ物が多い）。
 *     faces の status は面1つの比べ（断片の面は leak になりやすい）。
 *     regions・byName の status が部屋としての比べ（こちらを主に見ること）。
 *     seedFail は中の点が決まらなかった面（線の上に載ってずらせなかった物を含む）。
 *     shifted は中の点が線に載っていてずらして測れた面（失敗ではない）。
 * magicFillFor(d)
 *   図面の覚え書きから塗りつぶしの答え合わせを用意する。読み込みの時に付けた
 *   d.magicFill があればそれを返し、無ければ null（作り直さない。古い保存の
 *   plan.segs は間引きされた線のことがあり、壁が欠けて漏れを誤るため。
 *   dimSheetsFor とは違い、ここでは作り直しをしない）。 */

const CELL_FINE = 0.05;   /* 格子の1マス（m）。5cm */
const CELL_COARSE = 0.1;  /* 大きいシートで格子が増えすぎた時の1マス（m） */
const CELL_BUDGET = 3000000; /* 1シートの格子の上限（マス数）。超えたら粗くする */
const BRIDGE_MAX = 1.0;   /* ドアの隙間として閉じる端点間の距離の上限（m） */
const BRIDGE_MIN_GAP = 0.01; /* すでに接している端点は橋が要らない */
const BRIDGE_MIN_LEN = 0.3;  /* 橋の対象にする線の長さの下限（m）。ドアの円弧の細分は除く */
const BRIDGE_COS = 0.9397; /* cos(20°)。ほぼ同じ向きと見る条件 */
const BRIDGE_ALONG = 0.5;  /* 隙間が線の向きに沿っている条件（sin成分の上限） */
const MIN_FACE_AREA = 0.25; /* 測る面の面積の下限（㎡）。微小な輪は測らない */
const MATCH_LO = 0.5;     /* 一致と見る比率の下限 */
const MATCH_HI = 2.0;     /* 一致と見る比率の上限（超えれば漏れ） */
const FLOOR_FRAC = 0.8;   /* 塗りつぶしの箱がシートの箱の何割以上なら床全体への漏れと見るか */
const SEED_EDGE = 0.01;   /* 中の点は面の辺からこれだけ離れていること（m） */
const SHIFT_R = 0.5;      /* 中の点が線に載っていた時にずらして探す半径（m） */
const EDGE_NEAR = 0.05;   /* 橋の端点は面の辺からこれだけ以内にあること（m） */
const EDGE_CELL = 1.0;    /* 面の辺の索引の1マス（m） */
const BRIDGE_SMALL = 0.35; /* 橋のうちこれ未満の隙間は「二重線の壁のふち」の類として数える（m） */

const r2 = v => Math.round(v * 100) / 100;
const r3 = v => Math.round(v * 1000) / 1000;

/* 多角形の面積（靴紐公式。符号付き） */
function shoe(P) {
  let s = 0;
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
}
/* 点が多角形の内側か（境界の上は外側） */
function pipPt(x, y, P) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
/* 点から多角形の辺までの最短距離（m）。境界の上なら 0 */
function distToEdges(x, y, P) {
  let best = Infinity;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2));
    best = Math.min(best, Math.hypot(x - (a[0] + dx * t), y - (a[1] + dy * t)));
  }
  return best;
}
/* 多角形の重心（面積が0なら頂点の平均） */
function centroidOf(P) {
  let s = 0, cx = 0, cy = 0;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length];
    const w = a[0] * b[1] - b[0] * a[1];
    s += w; cx += (a[0] + b[0]) * w; cy += (a[1] + b[1]) * w;
  }
  if (Math.abs(s) < 1e-12) {
    let x = 0, y = 0;
    P.forEach(q => { x += q[0]; y += q[1]; });
    return [x / P.length, y / P.length];
  }
  return [cx / (3 * s), cy / (3 * s)];
}

/* 面の「中の点」：辺から一番遠い内側の点。候補（重心・外形の中心・面の中心）の
 * うち内側に入る物をまず試し、どれも入らなければ格子で探す。見つからなければ null。
 * 戻り値 { x, y, edge }（edge は辺までの距離）。 */
function interiorPoint(P, cx, cy) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of P) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
  const cands = [centroidOf(P), [(x0 + x1) / 2, (y0 + y1) / 2]];
  if (Number.isFinite(cx) && Number.isFinite(cy)) cands.push([cx, cy]);
  let best = null;
  for (const [x, y] of cands) {
    if (!pipPt(x, y, P)) continue;
    const e = distToEdges(x, y, P);
    if (e <= SEED_EDGE) continue;
    if (!best || e > best.edge) best = { x, y, edge: e };
  }
  if (best) return best;
  /* 格子で探す（最大で 31×31 程度。細長い面では刻みを細かくする） */
  const bw = x1 - x0, bh = y1 - y0;
  if (!(bw > 0) || !(bh > 0)) return null;
  const step = Math.max(0.05, Math.min(bw, bh) / 30);
  for (let gy = y0 + step / 2; gy <= y1; gy += step) {
    for (let gx = x0 + step / 2; gx <= x1; gx += step) {
      if (!pipPt(gx, gy, P)) continue;
      const e = distToEdges(gx, gy, P);
      if (e <= SEED_EDGE) continue;
      if (!best || e > best.edge) best = { x: gx, y: gy, edge: e };
    }
  }
  return best;
}

/* 1シートの格子。線を壁として描き、ドアの隙間を橋で閉じ、4方向でつながった
 * 空きマスの領域に番号を付ける。戻り値 { W, H, cell, x0, y0, labels, comp, bridges, bridgesSmall }
 *   labels：Int32Array（-1＝壁、0＝未到達の空き、1〜＝領域番号）
 *   comp：領域番号→{ cells, box:[x0,y0,x1,y1]（m） }
 *   nearEdge(x, y)：その点が面の辺の近くか（橋の両端に使う。無ければ絞り込まない） */
function buildSheetGrid(box, segs, cell, nearEdge) {
  const [bx0, by0, bx1, by1] = box;
  const W = Math.max(1, Math.ceil((bx1 - bx0) / cell));
  const H = Math.max(1, Math.ceil((by1 - by0) / cell));
  const blocked = new Uint8Array(W * H);
  const mark = (cx, cy) => { if (cx >= 0 && cx < W && cy >= 0 && cy < H) blocked[cy * W + cx] = 1; };
  /* Bresenham（8方向でつながった壁にする。4方向の塗りつぶしは斜めの継ぎ目を通らない） */
  const drawLine = (ax, ay, bx, by) => {
    let x = Math.floor((ax - bx0) / cell), y = Math.floor((ay - by0) / cell);
    const x2 = Math.floor((bx - bx0) / cell), y2 = Math.floor((by - by0) / cell);
    const dx = Math.abs(x2 - x), dy = -Math.abs(y2 - y), sx = x < x2 ? 1 : -1, sy = y < y2 ? 1 : -1;
    let err = dx + dy, guard = 0;
    for (;;) {
      mark(x, y);
      if (x === x2 && y === y2) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
      if (++guard > W + H + 10000) break;
    }
  };
  /* 橋の対象になる線（長さ 0.3m 以上）だけを集め、端点を1mの格子に入れる */
  const longs = [];
  for (const s of segs) {
    if (!s || s.length < 4) continue;
    const v = s.slice(0, 4).map(Number);
    if (v.some(x => !Number.isFinite(x))) continue;
    const len = Math.hypot(v[2] - v[0], v[3] - v[1]);
    if (!(len > 1e-9)) continue;
    /* シートの箱と重なる線だけ描く（箱の外の線は格子に入らない） */
    if (Math.max(v[0], v[2]) < bx0 || Math.min(v[0], v[2]) > bx1 || Math.max(v[1], v[3]) < by0 || Math.min(v[1], v[3]) > by1) continue;
    drawLine(v[0], v[1], v[2], v[3]);
    if (len >= BRIDGE_MIN_LEN) {
      longs.push({ x1: v[0], y1: v[1], x2: v[2], y2: v[3], ux: (v[2] - v[0]) / len, uy: (v[3] - v[1]) / len });
    }
  }
  /* ドアの隙間の橋：端点どうしが 1.0m 以内・ほぼ同じ向き・隙間が線の向きに沿う物。
   * 同じ線の両端・すでに接している端点は除く。橋の本数を数えて返す（報告用） */
  let bridges = 0, bridgesSmall = 0;
  {
    const ends = [];
    longs.forEach((L, li) => {
      ends.push({ x: L.x1, y: L.y1, li, ux: L.ux, uy: L.uy });
      ends.push({ x: L.x2, y: L.y2, li, ux: L.ux, uy: L.uy });
    });
    const grid = new Map();
    const key = (x, y) => Math.floor(x / BRIDGE_MAX) + ':' + Math.floor(y / BRIDGE_MAX);
    ends.forEach((e, ei) => {
      const k = key(e.x, e.y);
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(ei);
    });
    const seen = new Set();
    ends.forEach((e, ei) => {
      const gx = Math.floor(e.x / BRIDGE_MAX), gy = Math.floor(e.y / BRIDGE_MAX);
      for (let ax = gx - 1; ax <= gx + 1; ax++) for (let ay = gy - 1; ay <= gy + 1; ay++) {
        for (const ej of grid.get(ax + ':' + ay) || []) {
          if (ej <= ei) continue;
          const o = ends[ej];
          if (o.li === e.li) continue;
          const pair = ei + ':' + ej;
          if (seen.has(pair)) continue;
          seen.add(pair);
          const dx = o.x - e.x, dy = o.y - e.y;
          const gap = Math.hypot(dx, dy);
          if (!(gap > BRIDGE_MIN_GAP) || gap > BRIDGE_MAX) continue;
          /* ほぼ同じ向き（20°以内。向きが逆でもよい） */
          if (Math.abs(e.ux * o.ux + e.uy * o.uy) < BRIDGE_COS) continue;
          /* 隙間が両方の線の向きに沿っていること（横にずれた端点はつながない） */
          const gx1 = dx / gap, gy1 = dy / gap;
          if (Math.abs(gx1 * e.uy - gy1 * e.ux) > BRIDGE_ALONG) continue;
          if (Math.abs(gx1 * o.uy - gy1 * o.ux) > BRIDGE_ALONG) continue;
          /* 両端とも面の辺の近くにあること（ドアの隙間＝壁の端だけを閉じる。
           * 家具の線どうしや寸法線の端点はここで落とす） */
          if (nearEdge && (!nearEdge(e.x, e.y) || !nearEdge(o.x, o.y))) continue;
          drawLine(e.x, e.y, o.x, o.y);
          bridges++;
          if (gap < BRIDGE_SMALL) bridgesSmall++;
        }
      }
    });
  }
  /* 4方向の塗りつぶしで領域に番号を付ける（反復スタック。壁は -1） */
  const labels = new Int32Array(W * H).fill(-1);
  for (let i = 0; i < W * H; i++) if (!blocked[i]) labels[i] = 0;
  const comp = [null];
  const stack = new Int32Array(W * H);
  let ncomp = 0;
  for (let start = 0; start < W * H; start++) {
    if (labels[start] !== 0) continue;
    ncomp++;
    let cells = 0, cx0 = Infinity, cy0 = Infinity, cx1 = -Infinity, cy1 = -Infinity;
    let sp = 0;
    stack[sp++] = start;
    labels[start] = ncomp;
    while (sp > 0) {
      const c = stack[--sp];
      cells++;
      const x = c % W, y = (c / W) | 0;
      if (x < cx0) cx0 = x; if (x > cx1) cx1 = x;
      if (y < cy0) cy0 = y; if (y > cy1) cy1 = y;
      if (x > 0 && labels[c - 1] === 0) { labels[c - 1] = ncomp; stack[sp++] = c - 1; }
      if (x < W - 1 && labels[c + 1] === 0) { labels[c + 1] = ncomp; stack[sp++] = c + 1; }
      if (y > 0 && labels[c - W] === 0) { labels[c - W] = ncomp; stack[sp++] = c - W; }
      if (y < H - 1 && labels[c + W] === 0) { labels[c + W] = ncomp; stack[sp++] = c + W; }
    }
    comp[ncomp] = {
      cells,
      box: [r3(bx0 + cx0 * cell), r3(by0 + cy0 * cell), r3(bx0 + (cx1 + 1) * cell), r3(by0 + (cy1 + 1) * cell)],
    };
  }
  return { W, H, cell, x0: bx0, y0: by0, labels, comp, bridges, bridgesSmall };
}

/* 判定（領域の面積と面の合計の比べ。v1の目安） */
function judge(fillArea, faceArea, fillBoxArea, sheetBoxArea) {
  if (!(faceArea > 0)) return 'small';
  if (fillBoxArea >= FLOOR_FRAC * sheetBoxArea) return 'leak';
  const ratio = fillArea / faceArea;
  if (ratio > MATCH_HI) return 'leak';
  if (ratio < MATCH_LO) return 'small';
  return 'match';
}

export function measureMagicFill(input = {}) {
  const t0 = Date.now();
  const notes = [];
  const segs = Array.isArray(input.segs) ? input.segs : [];
  const rawFaces = Array.isArray(input.faces) ? input.faces : [];
  const rawSheets = Array.isArray(input.sheets) ? input.sheets : [];
  if (!segs.length || !rawFaces.length) return null;

  /* 面の正規化：poly があり、面積 0.25㎡以上の物を残す（norm＝全部の面）。
   * roomIds があれば、その集合に入っていない面は測らない（部屋と判定されなかった面）。
   * 測らない面も、面の辺の索引（橋の絞り込み）には使うため norm に残す */
  const roomSet = (input.roomIds instanceof Set) ? input.roomIds
    : Array.isArray(input.roomIds) ? new Set(input.roomIds) : null;
  const norm = [];
  let skippedSmall = 0;
  for (const f of rawFaces) {
    const poly = (f && Array.isArray(f.poly)) ? f.poly.filter(p => Array.isArray(p) && p.length >= 2 && Number.isFinite(+p[0]) && Number.isFinite(+p[1])) : [];
    if (poly.length < 3) { skippedSmall++; continue; }
    const area = Number.isFinite(+f.area) && +f.area > 0 ? +f.area : Math.abs(shoe(poly));
    if (!(area >= MIN_FACE_AREA)) { skippedSmall++; continue; }
    norm.push({
      i: f.i, name: (f && f.name) || '', area, poly,
      cx: Number.isFinite(+f.cx) ? +f.cx : null, cy: Number.isFinite(+f.cy) ? +f.cy : null,
    });
  }
  const faces = roomSet ? norm.filter(f => roomSet.has(f.i)) : norm;
  const skippedNotRoom = norm.length - faces.length;
  if (!faces.length) return null;

  /* シート：表・表題欄は除く。無ければ図面全体を1枚のシートとする */
  const planSheets = rawSheets
    .filter(s => s && Array.isArray(s.box) && s.box.length === 4 && s.kind !== 'table' && s.kind !== 'title')
    .map(s => ({ title: s.title || '', kind: s.kind || '', box: s.box.slice(0, 4).map(Number) }))
    .filter(s => s.box.every(Number.isFinite) && s.box[2] > s.box[0] && s.box[3] > s.box[1]);
  let sheets = planSheets;
  if (!sheets.length) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const f of faces) for (const q of f.poly) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
    sheets = [{ title: '', kind: '', box: [x0, y0, x1, y1] }];
    notes.push('シートが無いため図面全体を1枚として測った（表・表題欄の区別は無い）');
  }
  const sheetBoxArea = s => (s.box[2] - s.box[0]) * (s.box[3] - s.box[1]);

  /* 面をシートに振り分ける（頂点が一番多く入るシート。先に並んだシートを優先。
   * dimsheet と同じ先勝ち。重心では凹んだ面で面の外に出ることがあるため使わない）。
   * norm（全部の面）の振り分けは、橋の絞り込みの面の辺の索引にも使う */
  const inBox = (x, y, b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
  const assignSheets = list => list.map(f => {
    let best = -1, bestN = 0;
    sheets.forEach((s, si) => {
      let n = 0;
      for (const q of f.poly) if (inBox(q[0], q[1], s.box)) n++;
      if (n > bestN) { bestN = n; best = si; }
    });
    return bestN > 0 ? best : -1;
  });
  const faceSheet = assignSheets(faces);
  const normSheet = assignSheets(norm);
  let outsideSheet = 0;
  faceSheet.forEach(si => { if (si < 0) outsideSheet++; });
  /* 面の辺の索引（シートごと）：点が面の辺の近くかを調べる。橋の両端に使う。
   * 辺は「そのシートに振り分けた全部の面」（部屋でない面も含む）の物を使う。
   * 外壁・廊下の壁も面の辺だからである */
  const edgeNearOf = si => {
    const grid = new Map();
    const key = (x, y) => Math.floor(x / EDGE_CELL) + ':' + Math.floor(y / EDGE_CELL);
    norm.forEach((f, k) => {
      if (normSheet[k] !== si) return;
      for (let e = 0; e < f.poly.length; e++) {
        const a = f.poly[e], b = f.poly[(e + 1) % f.poly.length];
        const gx0 = Math.floor(Math.min(a[0], b[0]) / EDGE_CELL), gx1 = Math.floor(Math.max(a[0], b[0]) / EDGE_CELL);
        const gy0 = Math.floor(Math.min(a[1], b[1]) / EDGE_CELL), gy1 = Math.floor(Math.max(a[1], b[1]) / EDGE_CELL);
        for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) {
          const kk = gx + ':' + gy;
          if (!grid.has(kk)) grid.set(kk, []);
          grid.get(kk).push([a, b]);
        }
      }
    });
    return (x, y) => {
      const gx = Math.floor(x / EDGE_CELL), gy = Math.floor(y / EDGE_CELL);
      for (let ax = gx - 1; ax <= gx + 1; ax++) for (let ay = gy - 1; ay <= gy + 1; ay++) {
        for (const [a, b] of grid.get(ax + ':' + ay) || []) {
          const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
          const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L2));
          if (Math.hypot(x - (a[0] + dx * t), y - (a[1] + dy * t)) <= EDGE_NEAR) return true;
        }
      }
      return false;
    };
  };

  const faceOut = [];
  const sheetRows = [];
  let totalBridges = 0, totalBridgesSmall = 0, cellUsed = CELL_FINE;
  const regionMap = new Map();
  for (let si = 0; si < sheets.length; si++) {
    const sh = sheets[si];
    const idxs = faces.map((f, k) => (faceSheet[k] === si ? k : -1)).filter(k => k >= 0);
    const row = { title: sh.title, kind: sh.kind, box: sh.box.slice(), faces: idxs.length, seeded: 0, seedFail: 0 };
    sheetRows.push(row);
    if (!idxs.length) continue;
    /* 格子の大きさ：上限を超えたら粗くする（それでも超えたらこのシートは測らない） */
    let cell = CELL_FINE;
    let W = Math.ceil((sh.box[2] - sh.box[0]) / cell), H = Math.ceil((sh.box[3] - sh.box[1]) / cell);
    if (W * H > CELL_BUDGET) {
      cell = CELL_COARSE;
      W = Math.ceil((sh.box[2] - sh.box[0]) / cell); H = Math.ceil((sh.box[3] - sh.box[1]) / cell);
      notes.push(`「${sh.title || '図'}」は格子が大きいため1マスを10cmにして測った`);
    }
    if (W * H > CELL_BUDGET) {
      notes.push(`「${sh.title || '図'}」は格子が大きすぎるため測らなかった`);
      idxs.forEach(k => faceOut.push({ i: faces[k].i, name: faces[k].name, sheet: si, faceArea: r2(faces[k].area), fillArea: null, ratio: null, status: 'seed-fail', seed: null, shifted: false, why: 'sheet-too-big' }));
      row.seedFail += idxs.length;
      continue;
    }
    cellUsed = cell;
    const g = buildSheetGrid(sh.box, segs, cell, edgeNearOf(si));
    totalBridges += g.bridges;
    totalBridgesSmall += g.bridgesSmall;
    const cellArea = cell * cell;
    /* 中の点→領域 */
    for (const k of idxs) {
      const f = faces[k];
      const seed = interiorPoint(f.poly, f.cx, f.cy);
      const base = { i: f.i, name: f.name, sheet: si, faceArea: r2(f.area), fillArea: null, ratio: null, status: 'seed-fail', seed: null, shifted: false };
      if (!seed) { row.seedFail++; faceOut.push(base); continue; }
      /* 点のマスが線でふさがっていれば、0.5m まで周りを探してずらす */
      let scx = Math.floor((seed.x - g.x0) / cell), scy = Math.floor((seed.y - g.y0) / cell);
      let compId = (scx >= 0 && scx < g.W && scy >= 0 && scy < g.H) ? g.labels[scy * g.W + scx] : -1;
      let shifted = false;
      if (compId <= 0) {
        const R = Math.max(1, Math.ceil(SHIFT_R / cell));
        let found = null;
        outer: for (let r = 1; r <= R; r++) {
          for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const nx = scx + dx, ny = scy + dy;
            if (nx < 0 || nx >= g.W || ny < 0 || ny >= g.H) continue;
            if (g.labels[ny * g.W + nx] <= 0) continue;
            const px = g.x0 + (nx + 0.5) * cell, py = g.y0 + (ny + 0.5) * cell;
            if (!pipPt(px, py, f.poly)) continue;
            found = { nx, ny, px, py };
            break outer;
          }
        }
        if (!found) { row.seedFail++; faceOut.push(base); continue; }
        scx = found.nx; scy = found.ny; compId = g.labels[scy * g.W + scx];
        shifted = true;
      }
      const c = g.comp[compId];
      const fillArea = r2(c.cells * cellArea);
      const fillBoxArea = (c.box[2] - c.box[0]) * (c.box[3] - c.box[1]);
      const ratio = f.area > 0 ? Math.round((c.cells * cellArea / f.area) * 100) / 100 : null;
      const status = judge(c.cells * cellArea, f.area, fillBoxArea, sheetBoxArea(sh));
      row.seeded++;
      const rec = { ...base, fillArea, ratio, status, seed: [r3(seed.x), r3(seed.y)], shifted };
      faceOut.push(rec);
      /* 領域への集約（シート＋箱＋面積で同じ領域と見る。面の断片を束ねる） */
      const key = si + '|' + c.box.map(v => Math.round(v * 10) / 10).join(',') + '|' + Math.round(fillArea * 10) / 10;
      let rg = regionMap.get(key);
      if (!rg) {
        rg = { sheet: si, key, bbox: c.box.slice(), fillArea, faceArea: 0, faceCount: 0, names: [], faceIdx: [] };
        regionMap.set(key, rg);
      }
      rg.faceArea = r2(rg.faceArea + f.area);
      rg.faceCount++;
      if (f.name && !rg.names.includes(f.name)) rg.names.push(f.name);
      rg.faceIdx.push(k);
    }
  }

  /* 領域の比べ（面の合計と塗りつぶし面積） */
  const regions = [...regionMap.values()].map(rg => {
    const fillBoxArea = (rg.bbox[2] - rg.bbox[0]) * (rg.bbox[3] - rg.bbox[1]);
    const status = judge(rg.fillArea, rg.faceArea, fillBoxArea, sheetBoxArea(sheets[rg.sheet]));
    const ratio = rg.faceArea > 0 ? Math.round((rg.fillArea / rg.faceArea) * 100) / 100 : null;
    return { sheet: rg.sheet, key: rg.key, bbox: rg.bbox, fillArea: rg.fillArea, faceArea: rg.faceArea, faceCount: rg.faceCount, names: rg.names, ratio, status };
  });
  regions.sort((a, b) => Math.abs(b.fillArea - b.faceArea) - Math.abs(a.fillArea - a.faceArea));

  /* 名前ごとの集計（同じ名前でもシート・領域が違えば別の行。試用の罠 (b) の対策） */
  const byName = regions
    .filter(rg => rg.names.length === 1)
    .map(rg => ({
      name: rg.names[0], sheet: sheets[rg.sheet].title || '', fillArea: rg.fillArea,
      kakuArea: rg.faceArea, faces: rg.faceCount, ratio: rg.ratio, status: rg.status,
    }))
    .sort((a, b) => Math.abs(1 - (b.ratio || 0)) - Math.abs(1 - (a.ratio || 0)));

  const counts = {
    faces: faces.length,
    seeded: faceOut.filter(f => f.status !== 'seed-fail').length,
    seedFail: faceOut.filter(f => f.status === 'seed-fail').length,
    outsideSheet,
    skippedSmall,
    skippedNotRoom,
    regions: regions.length,
    match: regions.filter(r => r.status === 'match').length,
    leak: regions.filter(r => r.status === 'leak').length,
    small: regions.filter(r => r.status === 'small').length,
  };
  return {
    cell: cellUsed, bridges: totalBridges, bridgesSmall: totalBridgesSmall, sheets: sheetRows,
    faces: faceOut, regions, byName, counts, notes,
    ms: Date.now() - t0,
  };
}

export function magicFillFor(d) {
  if (!d) return null;
  /* 読み込み時に付けた d.magicFill があればそれを返し、無ければ null（作り直さない。
   * coverage と同じ扱い。古い保存は読み直すと付く） */
  return d.magicFill || null;
}
