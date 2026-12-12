/* 凡例・建具表からの型付け（OpenTakeoff設計3。画面に触らない純粋な関数だけ）。
 * 設計：~/workspace/kaku/work/adopt_trial_2026-12-12/opentakeoff-design/DESIGN_2026-12-12.md の §4（設計3）と §6（共通の決め）。
 * OpenTakeoffのコードは読んでいない・コピーしていない・実行していない・インストールしていない（AGPL-3.0のため発想のみ・独自設計）。
 *
 * 作る物：
 * ・表の行の読み取り：legendLinks の行を {符号, 名称, 仕様, 寸法} に分ける。
 *   符号は先頭の符号らしいトークン（英字＋数字。例：WD-1、SD2、AW-3。全体一致でのみ
 *   照合し、部分文字列では拾わない）。仕様の中の寸法を抜く（W／H／t のパターン。mmはmに直す）。
 *   行の種類を分ける（建具表／壁種／仕上表／その他）。
 * ・drawing.legend：凡例・建具表から読んだ行の一覧 {符号, 名称, 仕様, 寸法, 表の場所}。
 * ・drawing.wallTypes：壁1件ごとの型 {壁の通し番号, 型名, 厚さ, 根拠}。
 *   壁の identity は面の辺（plan.faces の辺）。読み込み時に作り、表が変われば作り直す。
 * ・drawing.openTypes：開口1件ごとの型 {開口の通し番号, 種類, 型名, 符号, 根拠}。
 *
 * 決め（設計書どおり＋ここで決めた所）：
 * ・種類・型の自動割り当てはしない。不確かな対応は質問・要確認止まり。
 * ・確信度の段は js/review.js の confidenceTier で決める。証拠が2つ以上そろい
 *   2位との差が十分ある物は「確定」、証拠が1つだけの物は「類似」（質問。1位の型を
 *   先頭の選択肢にする）、証拠が無い物は「要確認」（質問。選択肢は凡例・建具表の
 *   行の一覧＋「型なしのまま」。答えずに残すのが「分からない」）。
 *   confidenceTier の 'dropped'（証拠なし）は、開口・壁そのものは確かな物で型だけが
 *   分からないため、'check'（要確認の質問）として扱う。提案にも質問にも出さない
 *   のは、そもそも開口・壁として検出されなかった物だけ。
 * ・壁の厚さは、面の辺のそばの平行線までの距離を測る（0.01〜0.5m・重なり半分以上・
 *   いちばん近い物）。実図面でのプローブ（ot3_probe.mjs・ot3_probe2.mjs）では、
 *   この距離は 100／150／200mm の帯にまとまらなかった（sample5：辺270本中203本に
 *   平行線あり。多い帯は 80mm:33・30mm:32・60mm:28。100±20mm は56件・150±20mm は
 *   10件。sample2：辺1733本中1151本。多い帯は 20mm:260・40mm:243・30mm:214。
 *   100±20mm は40件・150±20mm は83件・200±20mm は22件。共有辺（2つの面に出る辺）
 *   は0件で、絞り込みでは帯は出ない）。寸法線・家具の線・建具の線も拾ってしまうため、
 *   測った距離だけで壁種を確定しない。厚さの帯（10mm刻み）で照合し、合う壁種の行が
 *   ちょうど1行の時だけ「類似」（証拠は厚さだけ）、0行・2行以上は「要確認」とする。
 *   壁らしくない帯（60mm未満・350mm超）の辺は壁の候補にしない（帯の一覧には残す）。
 *   壁の質問は1つの壁ごとに出さず、厚さの帯ごと（または型ごと）にまとめる。
 * ・ドア・窓の符号は、開口の中心から半径 1.5m の文字で、legend の符号と全体一致する
 *   物、または fittingLabelJa（建具略号）に当たる物を探す。ちょうど1つだけの時に提案。
 *   0件・2件以上は「型なし」。EV／PS／EPS は fittingLabelJa に当たるが、エレベーター・
 *   シャフトのラベルで建具符号ではないため、建具の符号としては数えない（canonical が
 *   「建具略号」か「FIX窓」の物だけを使う。1文字の語（特・防）は matchJaTerms が飛ばす）。
 *   実図面でのプローブ：三井屋 sample5 は建具表・壁種の凡例・建具符号の文字が無く、
 *   開口のそばの符号は0件。大天 sample2／sample10 は建具ラベルの全体一致が13件あるが
 *   全部 EV／PS／EPS で、建具符号ではない。10図面には建具表・壁種の凡例・建具符号の
 *   文字が無いため、実図面では型付けの照合は0件になり、全部「型なし」→質問になる。
 * ・壁種の行との厚さの照合の許容差は ±20mm（測った距離のばらつきと図面の描き方のゆれのため）。
 * ・読めなかった表は「読めなかった」として出す（黙って型なしにしない）。表の領域が
 *   あり、その中に文字があるのに、行として読めた物が1つも無い表を「読めなかった」とする。
 * ・新しい状態名は作らない（確定／類似／要確認の3状態）。既存の決め（確定した器具の
 *   自動採用、区画の1タップ部屋化、形の指紋による引き継ぎ（完全一致のみ）、0.05の
 *   接戦ルール）は変えていない。 */
import { confidenceTier, wallFingerprint, openFingerprint } from './review.js';
import { fittingLabelJa } from './textdict.js';

export const LEGEND_KIND_LABEL = { fitting: '建具表', wall: '壁種', finish: '仕上表', other: 'その他' };
export const TYPE_STATE_LABEL = { confirmed: '確定', near: '類似', check: '要確認' };

/* 正規化：全角→半角・小文字化・区切り類の除去（legendlink の norm と同じ） */
const norm = s => String(s ?? '')
  .normalize('NFKC')
  .replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
  .toLowerCase()
  .replace(/[\s　・_‐‑―—/()（）［］\[\]。．、,]+/g, '');
const normCode = s => String(s || '').normalize('NFKC').trim().toUpperCase();

/* 符号らしい先頭トークン（英字＋数字。例：WD-1、SD2、AW-3）。
 * 先頭のトークンだけを見る（行の途中の品番は符号にしない）。 */
const CODE_RE = /^[A-Za-z]{1,4}[-－]?\d{1,3}[A-Za-z]?$/;
export function headCode(text) {
  const t = String(text || '').normalize('NFKC').trim();
  const first = t.split(/[\s　]+/)[0] || '';
  return CODE_RE.test(first) ? first.toUpperCase() : null;
}
/* 符号の英字部分（WD-1 → WD。建具略号との照合に使う） */
const codeLetters = code => (normCode(code).match(/^[A-Z]+/) || [''])[0];

/* 建具略号（js/textdict.js の「建具略号」の terms と同じ。ドア・窓の別を決める）。
 * LS・WG・SG・AG はドアか窓か決められないため、種類の推定には使わない（null）。
 * H・P は1文字のため matchJaTerms が飛ばす（辞書の注記どおり）。 */
const DOOR_ABBR = new Set(['WD', 'SD', 'LD', 'SSD', 'AD', 'PD', 'SS', 'OHD']);
const WINDOW_ABBR = new Set(['WW', 'SW', 'SSW', 'AW', 'PW']);
/* 符号・ラベルからドア／窓の別を決める。決められない物は null（種類を推定しない） */
export function fittingKindOf(codeOrLabel) {
  const letters = codeLetters(codeOrLabel);
  if (letters === 'FIX') return 'window';
  if (DOOR_ABBR.has(letters)) return 'door';
  if (WINDOW_ABBR.has(letters)) return 'window';
  return null;
}

/* 寸法のパース（W／H／t。mmはmに直す）。戻り値 {w, h, t}（m。無ければ null）。
 * 単位が無い時：W／H は 100以上ならmm・100未満ならm、t は 1未満ならm・1以上ならmm
 * （建具表の W900・H2100・t100 と、W0.9・H2.1・t0.1 の両方の書き方を読むため。
 * 10〜99 の裸の数字は、W／H ではmとして読む。建具表でその書き方はまず無い）。
 * 「900×2100」のような W×H の並びも読む（W／H が別に書かれていない時だけ）。 */
const numUnit = (v, unit, kind) => {
  const n = parseFloat(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (unit === 'mm') return n / 1000;
  if (unit === 'm') return n;
  if (kind === 't') return n < 1 ? n : n / 1000;
  return n >= 100 ? n / 1000 : n;
};
export function parseDims(text) {
  const t = String(text || '').normalize('NFKC');
  const out = { w: null, h: null, t: null };
  const at = (re, kind) => {
    const m = t.match(re);
    if (!m) return;
    const v = numUnit(m[1], (m[2] || '').toLowerCase(), kind);
    if (v != null) out[kind] = v;
  };
  /* W／H は、行頭・空白・×・、の後の物だけ（品番の中の W・H は拾わない。例：SH232BA の H） */
  at(/(?:^|[\s　,、×])W\s*[=＝:：]?\s*(\d+(?:\.\d+)?)\s*(mm|m)?/i, 'w');
  at(/(?:^|[\s　,、×])H\s*[=＝:：]?\s*(\d+(?:\.\d+)?)\s*(mm|m)?/i, 'h');
  at(/(?:^|[\s　,、×])T\s*[=＝:：]?\s*(\d+(?:\.\d+)?)\s*(mm|m)?/i, 't');
  at(/厚(?:さ|み)?\s*[=＝:：]?\s*(\d+(?:\.\d+)?)\s*(mm|m)?/, 't');
  at(/壁厚\s*[=＝:：]?\s*(\d+(?:\.\d+)?)\s*(mm|m)?/, 't');
  if (out.w == null && out.h == null) {
    const m = t.match(/(\d+(?:\.\d+)?)\s*[×xX]\s*(\d+(?:\.\d+)?)/);
    if (m) {
      const w = numUnit(m[1], '', 'w'), h = numUnit(m[2], '', 'h');
      if (w != null) out.w = w;
      if (h != null) out.h = h;
    }
  }
  return out;
}

/* 行の種類分け（建具表／壁種／仕上表／その他）。
 * 壁種は、厚さ（t）があり、壁の言葉がある行（または壁の言葉＋符号のある行）。
 * 建具表は、符号が建具略号の行、または建具の言葉がある行。
 * 仕上表は、仕上げ・部位の言葉がある行。どれにも当たらない物はその他。
 * 順番に注意：「床壁」のように壁の言葉を含む仕上げの行は、厚さが無ければ壁種にしない */
const WALL_WORDS = ['壁', '間仕切', '間仕切り', 'LGS', '軽量鉄骨', 'コンクリート壁', 'RC壁', 'ブロック壁', 'ALC'];
const FITTING_WORDS = ['建具', 'ドア', '扉', '窓', '金物', '引戸', '開き戸', 'シャッター'];
const FINISH_WORDS = ['仕上', '仕上げ', '床', '天井', '巾木'];
const hasWord = (ntext, words) => words.some(w => ntext.includes(norm(w)));
function kindOfRow(text, code, dims) {
  const n = norm(text);
  const hasT = dims && typeof dims.t === 'number';
  const codeIsFitting = code && (DOOR_ABBR.has(codeLetters(code)) || WINDOW_ABBR.has(codeLetters(code)) || codeLetters(code) === 'FIX');
  /* 壁種：厚さがあり、壁の言葉がある行。壁の言葉が無くても、建具略号でない符号＋
   * 厚さの行は壁種とする（例：A-1 t=100）。ドアの行に t があっても（例：WD-1 t=40）、
   * 建具略号の符号がある物は壁種にしない */
  if (hasT && (hasWord(n, WALL_WORDS) || (code && !codeIsFitting))) return 'wall';
  if (codeIsFitting) return 'fitting';
  if (hasWord(n, FITTING_WORDS)) return 'fitting';
  if (hasWord(n, FINISH_WORDS)) return 'finish';
  return 'other';
}
/* 建具表の行のドア／窓の別（符号の略号か、名称・仕様の言葉から。決められない物は null） */
export function fittingRowKind(row) {
  if (!row) return null;
  const byCode = fittingKindOf(row.code || '');
  if (byCode) return byCode;
  const n = norm(`${row.name || ''} ${row.spec || ''}`);
  if (n.includes(norm('窓'))) return 'window';
  if (n.includes(norm('ドア')) || n.includes(norm('扉'))) return 'door';
  return null;
}

/* 表の行の読み取り（legendLinks の行を {符号, 名称, 仕様, 寸法} に分ける）。
 * 入力：{ rows: [{ text, kind, table }], regions: [{ type, box }], texts: [{ t, x, y }] }
 *   rows は drawing.legendLinks.rows（linkLegend の出力）。
 *   regions・texts は「読めなかった表」の判定に使う（表の領域があり、その中に
 *   文字があるのに、行として読めた物が1つも無い表）。
 * 戻り値：{ rows: [{ code, name, spec, dims: {w,h,t}, kind: 'fitting'|'wall'|'finish'|'other',
 *             table, legendIdx, raw }], unreadable: [{ table, reason, textCount }],
 *           counts: { total, fitting, wall, finish, other } }
 *   name は、行の文から先頭の符号を除いた物（符号だけの行は文そのまま）。
 *   table は legendLinks の行の表の場所（box または null）。legendIdx は
 *   legendLinks の行の番号（表の場所へ飛ぶ data-legendlink と同じ番号）。 */
export function parseLegendRows({ rows = [], regions = [], texts = [] } = {}) {
  const parsed = (rows || []).map((row, legendIdx) => {
    const text = String((row && row.text) || '').trim();
    const code = headCode(text);
    const dims = parseDims(text);
    const kind = kindOfRow(text, code, dims);
    const toks = text.split(/[\s　]+/);
    const name = (code && toks.length > 1 && normCode(toks[0]) === code) ? toks.slice(1).join(' ').trim() || text : text;
    return { code, name, spec: text, dims, kind, table: (row && row.table) || null, legendIdx, raw: text };
  });
  const byTable = new Map();
  parsed.forEach(r => { if (r.table) { const k = r.table.join(','); byTable.set(k, (byTable.get(k) || 0) + 1); } });
  const inBox = (x, y, b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
  const unreadable = [];
  (regions || []).filter(r => r && r.type === 'table' && Array.isArray(r.box) && r.box.length === 4).forEach(rg => {
    const k = rg.box.join(',');
    const nTexts = (texts || []).filter(t => t && typeof t.x === 'number' && typeof t.y === 'number' && inBox(t.x, t.y, rg.box)).length;
    if (nTexts > 0 && !(byTable.get(k) > 0)) {
      unreadable.push({ table: rg.box.slice(), reason: `表の中に文字が ${nTexts}件ありますが、行として読めませんでした`, textCount: nTexts });
    }
  });
  const counts = { total: parsed.length, fitting: 0, wall: 0, finish: 0, other: 0 };
  parsed.forEach(r => { counts[r.kind] = (counts[r.kind] || 0) + 1; });
  return { rows: parsed, unreadable, counts };
}

/* ---------- 壁の厚さの測定 ---------- */

/* 壁らしくない帯（60mm未満・350mm超）の辺は壁の候補にしない。
 * 壁種の行との照合の許容差は ±20mm。 */
export const WALL_MIN_MM = 60;
export const WALL_MAX_MM = 350;
export const WALL_TOL_MM = 20;

/* 壁の厚さの測定：面の辺ごとに、そばの平行線までの距離を測る。
 * 入力：{ faces: [{ poly }], segs: [[x1,y1,x2,y2], ...] }
 * 辺は両端をmmに丸めて重複を除く（同じ辺が2つの面に出ても1つの壁）。
 * 0.3m未満の辺は測らない（小さい欠き込みは壁ではないため）。
 * 平行線の条件：向きがほぼ同じ（内積0.999以上）・距離 0.01〜0.5m・
 * 重なりが辺の半分以上。いちばん近い物を厚さとする。
 * 速さのため線は 1m の格子に分け、辺の箱＋0.5m の中の線だけ見る。
 * 測った距離は「壁の厚さ」ではなく「面の辺のそばの平行線までの距離」
 * （プローブで帯にまとまらないことが分かっている。型付けの材料にはするが、
 *  これだけで壁種を確定しない）。
 * 戻り値：{ walls: [{ idx, a, b, len, thickMm, band, fp, box }], bands: [{ band, count }],
 *           measured, edges }
 *   thickMm：測った距離（mm。測れなかった時は null）。
 *   band：厚さを10mm刻みに丸めた帯（thickMm が無い時は null）。
 *   fp：壁の指紋（js/review.js の wallFingerprint。'wall:' は付けない）。
 *   bands：測れた辺の帯の一覧（壁候補でない辺も含む。型なしの報告用）。 */
export function measureWalls({ faces = [], segs = [] } = {}) {
  const edges = new Map();
  (faces || []).forEach(f => {
    const poly = f && f.poly;
    if (!poly || poly.length < 3) return;
    for (let k = 0; k < poly.length; k++) {
      const A = poly[k], B = poly[(k + 1) % poly.length];
      const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (len < 0.3) continue;
      const fp = wallFingerprint(A, B);
      if (!fp || edges.has(fp)) continue;
      edges.set(fp, { a: [A[0], A[1]], b: [B[0], B[1]], len, fp });
    }
  });
  const CELL = 1;
  const grid = new Map();
  const segList = (segs || []).filter(s => s && s.length >= 4);
  segList.forEach((s, i) => {
    const x0 = Math.min(s[0], s[2]), x1 = Math.max(s[0], s[2]), y0 = Math.min(s[1], s[3]), y1 = Math.max(s[1], s[3]);
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
      for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy++) {
        const k = cx + ':' + cy;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(i);
      }
    }
  });
  const walls = [];
  let idx = 0;
  for (const e of edges.values()) {
    const ux = (e.b[0] - e.a[0]) / e.len, uy = (e.b[1] - e.a[1]) / e.len;
    const nx = -uy, ny = ux;
    const x0 = Math.min(e.a[0], e.b[0]) - 0.5, x1 = Math.max(e.a[0], e.b[0]) + 0.5;
    const y0 = Math.min(e.a[1], e.b[1]) - 0.5, y1 = Math.max(e.a[1], e.b[1]) + 0.5;
    const candIdx = new Set();
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++) {
      for (let cy = Math.floor(y0 / CELL); cy <= Math.floor(y1 / CELL); cy++) {
        (grid.get(cx + ':' + cy) || []).forEach(i => candIdx.add(i));
      }
    }
    let best = Infinity;
    for (const i of candIdx) {
      const s = segList[i];
      const dx = s[2] - s[0], dy = s[3] - s[1], sl = Math.hypot(dx, dy);
      if (sl <= 0) continue;
      if (Math.abs((dx / sl) * ux + (dy / sl) * uy) < 0.999) continue;
      const d = (s[0] - e.a[0]) * nx + (s[1] - e.a[1]) * ny;
      if (Math.abs(d) < 0.01 || Math.abs(d) > 0.5) continue;
      const t0 = (s[0] - e.a[0]) * ux + (s[1] - e.a[1]) * uy;
      const t1 = (s[2] - e.a[0]) * ux + (s[3] - e.a[1]) * uy;
      const ov = Math.min(e.len, Math.max(t0, t1)) - Math.max(0, Math.min(t0, t1));
      if (ov < e.len * 0.5) continue;
      if (Math.abs(d) < best) best = Math.abs(d);
    }
    const thickMm = best === Infinity ? null : Math.round(best * 1000);
    const band = thickMm == null ? null : Math.round(thickMm / 10) * 10;
    walls.push({
      idx: idx++, a: e.a, b: e.b, len: Math.round(e.len * 1000) / 1000, thickMm, band, fp: e.fp,
      box: [Math.min(e.a[0], e.b[0]), Math.min(e.a[1], e.b[1]), Math.max(e.a[0], e.b[0]), Math.max(e.a[1], e.b[1])],
    });
  }
  const bandMap = new Map();
  walls.forEach(w => { if (w.band != null) bandMap.set(w.band, (bandMap.get(w.band) || 0) + 1); });
  const bands = [...bandMap.entries()].map(([band, count]) => ({ band, count })).sort((a, b) => a.band - b.band);
  return { walls, bands, measured: walls.filter(w => w.thickMm != null).length, edges: walls.length };
}

/* 壁→凡例の壁種の照合。壁種の行＝kind 'wall' で t（厚さ）がある行。
 * 入力：{ walls: measureWalls の戻り値, legend: parseLegendRows の戻り値 }
 * 厚さが測れなかった壁・壁らしくない帯（60mm未満・350mm超）の辺は壁の候補に
 * しない（壁の候補の walls には入れない。帯の一覧 allBands には残す）。
 * ちょうど1行だけ合う時：証拠1つ（厚さ）→ 'near'（質問。1位の型を先頭に）。
 * 0行・2行以上：'check'（質問。0行の時は壁種の行の一覧＋「型なしのまま」、
 *   2行以上の時は合った行の一覧＋「型なしのまま」）。
 * 厚さだけでは証拠が1つしかないため、'confirmed' にはならない
 * （壁のそばの文字を2つ目の証拠にするのは、今はやらない）。
 * 戻り値：{ walls: [{ idx, a, b, len, thickMm, band, fp, box, type, code, rowIdx, state, why }],
 *           bands: [{ band, count, walls: [idx, ...] }]（壁候補だけの帯の一覧。質問は帯ごとに出す）,
 *           allBands: [{ band, count }]（測れた辺すべての帯の一覧。型なしの報告用）,
 *           measured, edges, wallRowCount } */
export function matchWallTypes({ walls = null, legend = null } = {}) {
  const measured = walls && Array.isArray(walls.walls) ? walls.walls : (Array.isArray(walls) ? walls : []);
  const rows = ((legend && legend.rows) || []).filter(r => r && r.kind === 'wall' && r.dims && typeof r.dims.t === 'number');
  const typed = [];
  for (const w of measured) {
    if (w.thickMm == null || w.thickMm < WALL_MIN_MM || w.thickMm > WALL_MAX_MM) continue;
    const matches = rows
      .map(r => ({ r, d: Math.abs(w.thickMm - Math.round(r.dims.t * 1000)) }))
      .filter(m => m.d <= WALL_TOL_MM)
      .sort((a, b) => a.d - b.d);
    let type = null, code = null, rowIdx = null, state = 'check', why = '';
    if (!matches.length) {
      why = `測った距離 ${w.thickMm}mm に合う壁種の行がありません（凡例に壁種の表が無いか、厚さが合いません）`;
    } else if (matches.length === 1) {
      const m = matches[0];
      type = m.r.name; code = m.r.code; rowIdx = m.r.legendIdx; state = 'near';
      why = `測った距離 ${w.thickMm}mm が、壁種の行「${m.r.name}」（厚さ ${Math.round(m.r.dims.t * 1000)}mm）と合います（証拠は厚さだけです）`;
    } else {
      why = `測った距離 ${w.thickMm}mm に合う壁種の行が ${matches.length}件（${matches.slice(0, 3).map(m => m.r.name).join('・')}）あり、どれか決められませんでした`;
    }
    /* confidenceTier で段を確かめる（厚さの証拠1つ→'question'、0→'dropped'。
     * 'dropped' はここでは 'check'（型なしの質問）として扱う。上の state と
     * 食い違う時は、上の state（1行だけ合う→'near'、それ以外→'check'）を使う） */
    const tier = confidenceTier({
      verdict: matches.length === 1 ? 'near' : 'unknown',
      score: matches.length >= 1 ? 1 : 0,
      secondScore: matches.length > 1 ? 1 : 0,
      evidence: matches.length === 1 ? ['厚さ'] : [],
    });
    if (tier === 'confirmed') state = 'confirmed';
    else if (tier === 'question') state = matches.length === 1 ? 'near' : 'check';
    else state = 'check';
    typed.push({ ...w, type, code, rowIdx, state, why });
  }
  const bandMap = new Map();
  typed.forEach(w => { if (!bandMap.has(w.band)) bandMap.set(w.band, []); bandMap.get(w.band).push(w.idx); });
  const bands = [...bandMap.entries()].map(([band, idxs]) => ({ band, count: idxs.length, walls: idxs })).sort((a, b) => a.band - b.band);
  return {
    walls: typed, bands,
    allBands: (walls && walls.bands) || [],
    measured: (walls && walls.measured) || 0,
    edges: (walls && walls.edges) || 0,
    wallRowCount: rows.length,
  };
}

/* ---------- ドア・窓の型付け ---------- */

/* 開口のそばの建具符号を探す半径（m）。日本の図面では円の中の符号がドアの近くにある。
 * 1.5mから始めて、実図面で確かめた（ot3_probe.mjs：1.5mで EV／PS／EPS 以外の符号は0件）。 */
export const OPEN_LABEL_RADIUS_M = 1.5;

/* ドア・窓→建具符号→建具表の行の照合。
 * 入力：{ cands: [{ kind, len, a, b, cx, cy }], runs: [{ ty, len, a, b, src }],
 *         texts: [{ t, x, y }], legend: parseLegendRows の戻り値 }
 *   cands は drawing.openCand、runs は drawing.open のラン（openRunsOf の並び）。
 *   採用済みのラン（src 'review'）は入れない（型は候補の判断に付いているため）。
 *   同じ指紋のランは1つにする（内壁の両側のランは同じ開口のため）。
 * 戻り値：[{ key: 'cand:<idx>'|'run:<指紋>', kind: 'door'|'window'|'gap', len, cx, cy,
 *           a, b, box, label, code, rowIdx, type, typeKind, state, evidence, why }]
 *   label：そばで見つけた符号の文字（無ければ null）。
 *   code：建具表の行の符号（無ければ null）。rowIdx：建具表の行の番号。
 *   type：型名（建具表の行の名称、または符号の文字）。無ければ null。
 *   typeKind：型の別（ドア／窓。建具表の行・符号から読めた時だけ。無ければ null）。
 *   state：'confirmed'（符号＋建具表の行の証拠2つ）／'near'（符号だけの証拠1つ）／
 *     'check'（符号が無い・2つ以上ある）。evidence：証拠の配列。 */
export function matchOpenTypes({ cands = [], runs = [], texts = [], legend = null } = {}) {
  const legendRows = (legend && legend.rows) || [];
  const fittingRows = legendRows.filter(r => r && r.kind === 'fitting');
  const byCode = new Map();
  fittingRows.forEach(r => { if (r.code && !byCode.has(r.code)) byCode.set(r.code, r); });
  const findLabels = (cx, cy) => {
    const out = [];
    for (const t of (texts || [])) {
      if (!t || typeof t.x !== 'number' || typeof t.y !== 'number') continue;
      if (Math.hypot(t.x - cx, t.y - cy) > OPEN_LABEL_RADIUS_M) continue;
      const nt = normCode(t.t);
      if (!nt) continue;
      /* legend の符号と全体一致（部分文字列では拾わない） */
      if (byCode.has(nt)) { out.push({ text: String(t.t), code: nt, row: byCode.get(nt), via: 'legend' }); continue; }
      /* 建具略号に当たる物（WD／SD／LD など。EV／PS／EPS はシャフト類なので除く） */
      const f = fittingLabelJa(t.t);
      if (f && (f.canonical === '建具略号' || f.canonical === 'FIX窓')) {
        out.push({ text: String(t.t), code: null, row: null, via: 'fitting', label: f.canonical });
      }
    }
    return out;
  };
  const matchOne = (key, kind, len, cx, cy, a, b) => {
    const labels = findLabels(cx, cy);
    /* 同じ符号・同じラベルの重なりは1つにする（同じ文字が2つ並んでいる時） */
    const uniq = [];
    labels.forEach(l => {
      const k = l.code || ('label:' + normCode(l.text));
      if (!uniq.some(u => (u.code || ('label:' + normCode(u.text))) === k)) uniq.push(l);
    });
    let type = null, code = null, rowIdx = null, label = null, typeKind = null, state = 'check', why = '', evidence = [];
    if (uniq.length === 1) {
      const l = uniq[0];
      label = l.text;
      if (l.row) {
        type = l.row.name; code = l.row.code; rowIdx = l.row.legendIdx;
        typeKind = fittingRowKind(l.row);
        evidence = ['符号', '建具表の行'];
        why = `そばの符号「${l.text}」が建具表の行「${l.row.name}」と合います`;
      } else {
        type = l.text; code = null; rowIdx = null;
        typeKind = fittingKindOf(l.text);
        evidence = ['符号'];
        why = `そばに建具の符号「${l.text}」がありますが、建具表の行が無いため型は決められませんでした`;
      }
    } else if (uniq.length === 0) {
      why = `そば ${OPEN_LABEL_RADIUS_M}m に建具の符号がありません（凡例・建具表が無い図面では、型は付きません）`;
    } else {
      why = `そば ${OPEN_LABEL_RADIUS_M}m に建具の符号が ${uniq.length}件（${uniq.slice(0, 3).map(l => l.text).join('・')}）あり、どれか決められませんでした`;
      evidence = ['符号'];
    }
    /* confidenceTier で段を決める。'confirmed' は証拠2つ（符号＋行）の時だけ。
     * 'question' は、符号がちょうど1つだけの時は 'near'、それ以外は 'check'。
     * 'dropped'（証拠なし）は、開口そのものは確かな物で型だけが分からないため
     * 'check'（型なしの質問）として扱う */
    const tier = confidenceTier({
      verdict: evidence.length >= 2 ? 'hit' : evidence.length === 1 ? 'near' : 'unknown',
      score: uniq.length === 1 ? 1 : 0,
      secondScore: uniq.length > 1 ? 1 : 0,
      evidence,
    });
    if (tier === 'confirmed') state = 'confirmed';
    else if (tier === 'question') state = uniq.length === 1 ? 'near' : 'check';
    else state = 'check';
    const box = (a && b && a.length >= 2 && b.length >= 2)
      ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])] : null;
    return { key, kind, len, cx, cy, a, b, box, label, code, rowIdx, type, typeKind, state, evidence, why };
  };
  const out = [];
  (cands || []).forEach((c, idx) => {
    if (!c || typeof c.cx !== 'number' || typeof c.cy !== 'number') return;
    out.push(matchOne('cand:' + idx, c.kind || 'gap', c.len, c.cx, c.cy, c.a, c.b));
  });
  const seenRunFp = new Set();
  (runs || []).forEach(r => {
    if (!r || r.src === 'review') return;
    const fp = openFingerprint(r);
    if (!fp || seenRunFp.has(fp)) return;
    seenRunFp.add(fp);
    if (!r.a || !r.b || r.a.length < 2 || r.b.length < 2) return;
    const cx = (r.a[0] + r.b[0]) / 2, cy = (r.a[1] + r.b[1]) / 2;
    out.push(matchOne('run:' + fp, r.ty === 'd' ? 'door' : 'gap', r.len, cx, cy, r.a, r.b));
  });
  return out;
}

/* ---------- 質問の答えの解決 ---------- */

/* 質問の答え（型名・符号・「型なしのまま」）を、凡例の行に結び付ける。
 * value '__none' → { none: true }（型なしのまま）。
 * 凡例の行の符号・名称と全体一致する物を探す（部分文字列では拾わない）。
 * 合う行が無ければ、建具略号としての名前だけの型（行なし）として返す。
 * 戻り値：{ none, name, code, kind: 'door'|'window'|null, h, rowIdx }
 *   kind：ドア／窓の別（建具表の行の時だけ。壁種の行・行なしの時は null）。
 *   h：建具表の行から読んだ高さ H（m。窓の控除 winH に使う。無ければ null）。 */
export function typeChoiceOf(legend, value) {
  if (value === '__none') return { none: true, name: null, code: null, kind: null, h: null, rowIdx: null };
  const rows = (legend && legend.rows) || [];
  const v = normCode(value);
  const byCode = rows.find(r => r.code && normCode(r.code) === v);
  if (byCode) {
    return {
      none: false, name: byCode.name, code: byCode.code,
      kind: byCode.kind === 'fitting' ? fittingRowKind(byCode) : null,
      h: byCode.dims && typeof byCode.dims.h === 'number' ? byCode.dims.h : null,
      rowIdx: byCode.legendIdx,
    };
  }
  const byName = rows.find(r => r.name && normCode(r.name) === v);
  if (byName) {
    return {
      none: false, name: byName.name, code: byName.code || null,
      kind: byName.kind === 'fitting' ? fittingRowKind(byName) : null,
      h: byName.dims && typeof byName.dims.h === 'number' ? byName.dims.h : null,
      rowIdx: byName.legendIdx,
    };
  }
  return { none: false, name: String(value), code: null, kind: fittingKindOf(value), h: null, rowIdx: null };
}
