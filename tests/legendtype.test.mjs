/* 凡例・建具表からの型付け（sw.104・js/legendtype.js）のテスト。
 * 実行：node --test tests/legendtype.test.mjs
 * 期待値は手計算した数字。実図面では建具表・壁種の凡例・建具符号が無いため、
 * 照合は0件になる（ot3_probe.mjs）。ここでは合成の行・文字・開口で確かめる。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  headCode, fittingKindOf, parseDims, fittingRowKind, parseLegendRows,
  measureWalls, matchWallTypes, matchOpenTypes, typeChoiceOf,
  WALL_MIN_MM, WALL_MAX_MM, WALL_TOL_MM, OPEN_LABEL_RADIUS_M,
} from '../js/legendtype.js';

/* ===== 符号の読み取り ===== */

test('headCode：先頭の符号だけを取る（WD-1・SD2・AW-3）。品番は符号にしない', () => {
  assert.equal(headCode('WD-1 木製ドア'), 'WD-1');
  assert.equal(headCode('SD2 スチールドア'), 'SD2');
  assert.equal(headCode('AW-3 アルミ窓'), 'AW-3');
  assert.equal(headCode('フローリング'), null);
  /* SH232BA は品番（末尾が2文字）なので符号にしない */
  assert.equal(headCode('SH232BA 洗面器'), null);
  /* 全角は半角に直す */
  assert.equal(headCode('ＷＤ-1 木製ドア'), 'WD-1');
  /* 行の途中の符号は拾わない（先頭だけ） */
  assert.equal(headCode('木製ドア WD-1'), null);
});

test('fittingKindOf：建具略号からドア／窓の別。LS・WG・SG・AG・H・P は決めない', () => {
  assert.equal(fittingKindOf('WD-1'), 'door');
  assert.equal(fittingKindOf('SD2'), 'door');
  assert.equal(fittingKindOf('AW-3'), 'window');
  assert.equal(fittingKindOf('WW-1'), 'window');
  assert.equal(fittingKindOf('FIX-1'), 'window');
  assert.equal(fittingKindOf('LS-1'), null);
  assert.equal(fittingKindOf('WG-1'), null);
  assert.equal(fittingKindOf('H'), null);
  assert.equal(fittingKindOf('ZZ-9'), null);
});

/* ===== 寸法の読み取り ===== */

test('parseDims：W／H／t を抜く（mmはmに直す。単位無しは W／H は100以上ならmm、t は1以上ならmm）', () => {
  assert.deepEqual(parseDims('WD-1 W900 H2100'), { w: 0.9, h: 2.1, t: null });
  assert.deepEqual(parseDims('WD-1 W900mm H2100mm t40mm'), { w: 0.9, h: 2.1, t: 0.04 });
  assert.deepEqual(parseDims('AW-3 W0.9 H2.1'), { w: 0.9, h: 2.1, t: null });
  /* 「900×2100」の W×H の並びも読む */
  assert.deepEqual(parseDims('AW-3 900×2100'), { w: 0.9, h: 2.1, t: null });
  /* 壁厚の書き方 */
  assert.deepEqual(parseDims('A-1 間仕切壁 壁厚 100'), { w: null, h: null, t: 0.1 });
  assert.deepEqual(parseDims('A-1 t=100'), { w: null, h: null, t: 0.1 });
  assert.deepEqual(parseDims('A-1 t0.1'), { w: null, h: null, t: 0.1 });
});

test('parseDims：品番の中の W・H は拾わない（SH232BA の H）', () => {
  assert.deepEqual(parseDims('SH232BA 洗面器'), { w: null, h: null, t: null });
  assert.deepEqual(parseDims('フローリング'), { w: null, h: null, t: null });
});

/* ===== 行の種類分け ===== */

test('fittingRowKind：符号の略号か、名称・仕様の言葉からドア／窓の別', () => {
  assert.equal(fittingRowKind({ code: 'WD-1', name: '木製ドア', spec: '' }), 'door');
  assert.equal(fittingRowKind({ code: 'AW-3', name: 'アルミ窓', spec: '' }), 'window');
  assert.equal(fittingRowKind({ code: 'X-1', name: '窓', spec: '' }), 'window');
  assert.equal(fittingRowKind({ code: 'X-1', name: '扉', spec: '' }), 'door');
  assert.equal(fittingRowKind({ code: 'X-1', name: '間仕切', spec: '' }), null);
  assert.equal(fittingRowKind(null), null);
});

/* ===== 表の行の読み取り ===== */

const legendRowsOf = texts => parseLegendRows({ rows: texts.map(text => ({ text, kind: 'equip', table: null })) });

test('parseLegendRows：符号・名称・寸法・種類に分ける。counts も合う', () => {
  const L = legendRowsOf(['WD-1 木製ドア W900 H2100', 'AW-3 アルミ窓 W1200 H1500', 'A-1 間仕切壁 t=100', 'フローリング 床']);
  assert.equal(L.rows.length, 4);
  assert.deepEqual(L.counts, { total: 4, fitting: 2, wall: 1, finish: 1, other: 0 });
  assert.equal(L.rows[0].code, 'WD-1');
  assert.equal(L.rows[0].name, '木製ドア W900 H2100');
  assert.deepEqual(L.rows[0].dims, { w: 0.9, h: 2.1, t: null });
  assert.equal(L.rows[0].kind, 'fitting');
  assert.equal(L.rows[1].code, 'AW-3');
  assert.equal(L.rows[1].kind, 'fitting');
  assert.deepEqual(L.rows[1].dims, { w: 1.2, h: 1.5, t: null });
  assert.equal(L.rows[2].code, 'A-1');
  assert.equal(L.rows[2].kind, 'wall');
  assert.equal(L.rows[2].dims.t, 0.1);
  assert.equal(L.rows[3].code, null);
  assert.equal(L.rows[3].kind, 'finish');
  assert.deepEqual(L.unreadable, []);
});

test('parseLegendRows：ドアの行に t があっても壁種にしない（WD-1 t=40）', () => {
  const L = legendRowsOf(['WD-1 木製ドア t=40']);
  assert.equal(L.rows[0].kind, 'fitting');
  assert.equal(L.rows[0].dims.t, 0.04);
});

test('parseLegendRows：建具略号でない符号＋厚さの行は壁種にする（A-1 t=100）', () => {
  const L = legendRowsOf(['A-1 t=100']);
  assert.equal(L.rows[0].kind, 'wall');
});

test('parseLegendRows：表の領域があり、その中に文字があるのに行が読めない表は「読めなかった」', () => {
  const L = parseLegendRows({
    rows: [],
    regions: [{ type: 'table', box: [0, 0, 5, 5] }, { type: 'table', box: [10, 10, 15, 15] }],
    texts: [{ t: 'あ', x: 1, y: 1 }, { t: 'い', x: 2, y: 2 }],
  });
  assert.equal(L.unreadable.length, 1);
  assert.deepEqual(L.unreadable[0].table, [0, 0, 5, 5]);
  assert.equal(L.unreadable[0].textCount, 2);
  /* 文字が無い表は「読めなかった」にしない */
  const L2 = parseLegendRows({ rows: [], regions: [{ type: 'table', box: [10, 10, 15, 15] }], texts: [] });
  assert.deepEqual(L2.unreadable, []);
});

test('parseLegendRows：行が無ければ counts は全部0', () => {
  const L = parseLegendRows({});
  assert.deepEqual(L.counts, { total: 0, fitting: 0, wall: 0, finish: 0, other: 0 });
  assert.deepEqual(L.rows, []);
});

/* ===== 壁の厚さの測定 ===== */

/* 3m×6m の部屋が x=3 の間仕切りで2つ並んだ形。共有の辺（x=3）のそば 0.1m に平行線がある */
const twoRooms = () => ({
  faces: [
    { poly: [[0, 0], [3, 0], [3, 6], [0, 6]] },
    { poly: [[3, 0], [6, 0], [6, 6], [3, 6]] },
  ],
  segs: [
    [0, 0, 3, 0], [3, 0, 3, 6], [3, 6, 0, 6], [0, 6, 0, 0],
    [3, 0, 6, 0], [6, 0, 6, 6], [6, 6, 3, 6], [3, 6, 3, 0],
    [3.1, 0, 3.1, 6],
  ],
});

test('measureWalls：共有の辺は1つの壁。そばの平行線までの距離を測る（100mm）', () => {
  const m = measureWalls(twoRooms());
  /* 辺は 4+4−共有1 = 7本。0.3m未満の辺は無い */
  assert.equal(m.edges, 7);
  assert.equal(m.measured, 1);
  const shared = m.walls.find(w => w.thickMm === 100);
  assert(shared);
  assert.equal(shared.band, 100);
  assert.equal(shared.len, 6);
  /* ほかの辺は測れない（平行線が 0.5m 以内に無い） */
  assert.equal(m.walls.filter(w => w.thickMm == null).length, 6);
  assert.deepEqual(m.bands, [{ band: 100, count: 1 }]);
});

test('measureWalls：平行線が無ければ thickMm は null。0.3m未満の辺は測らない', () => {
  const m = measureWalls({
    faces: [{ poly: [[0, 0], [3, 0], [3, 6], [0, 6]] }, { poly: [[0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2]] }],
    segs: [[0, 0, 3, 0], [3, 0, 3, 6], [3, 6, 0, 6], [0, 6, 0, 0]],
  });
  assert.equal(m.measured, 0);
  /* 小さい面（0.2m）の辺は入らないので、辺は4本だけ */
  assert.equal(m.edges, 4);
  assert.deepEqual(m.bands, []);
});

/* ===== 壁→壁種の照合 ===== */

test('matchWallTypes：厚さがちょうど1行だけ合う時は near（証拠は厚さだけ）', () => {
  const m = measureWalls(twoRooms());
  const L = legendRowsOf(['A-1 間仕切壁 t=100']);
  const out = matchWallTypes({ walls: m, legend: L });
  assert.equal(out.wallRowCount, 1);
  assert.equal(out.walls.length, 1);
  assert.equal(out.walls[0].type, '間仕切壁 t=100');
  assert.equal(out.walls[0].code, 'A-1');
  assert.equal(out.walls[0].state, 'near');
  assert.equal(out.walls[0].thickMm, 100);
  assert.deepEqual(out.bands, [{ band: 100, count: 1, walls: [out.walls[0].idx] }]);
  /* 帯の一覧には、測れた辺すべてが残る */
  assert.deepEqual(out.allBands, [{ band: 100, count: 1 }]);
  assert.equal(out.measured, 1);
  assert.equal(out.edges, 7);
});

test('matchWallTypes：壁種の行が無ければ check（型なしの質問）', () => {
  const m = measureWalls(twoRooms());
  const out = matchWallTypes({ walls: m, legend: legendRowsOf(['WD-1 木製ドア W900 H2100']) });
  assert.equal(out.wallRowCount, 0);
  assert.equal(out.walls.length, 1);
  assert.equal(out.walls[0].type, null);
  assert.equal(out.walls[0].state, 'check');
});

test('matchWallTypes：許容差±20mm。2行以上合う時は check（曖昧）', () => {
  const m = measureWalls(twoRooms());
  /* t=90 と t=110 は、100mm からどちらも10mm差で、両方合う */
  const L = legendRowsOf(['A-1 間仕切壁 t=90', 'B-2 間仕切壁 t=110']);
  const out = matchWallTypes({ walls: m, legend: L });
  assert.equal(out.walls[0].state, 'check');
  assert.equal(out.walls[0].type, null);
  /* t=130 は 30mm差で合わない（許容差±20mm）ので、1行だけ合う */
  const L2 = legendRowsOf(['A-1 間仕切壁 t=90', 'B-2 間仕切壁 t=130']);
  const out2 = matchWallTypes({ walls: m, legend: L2 });
  assert.equal(out2.walls[0].state, 'near');
  assert.equal(out2.walls[0].type, '間仕切壁 t=90');
});

test('matchWallTypes：厚さだけでは confirmed にならない。60mm未満・350mm超の辺は壁の候補にしない', () => {
  const m = measureWalls(twoRooms());
  const L = legendRowsOf(['A-1 間仕切壁 t=100']);
  const out = matchWallTypes({ walls: m, legend: L });
  assert.notEqual(out.walls[0].state, 'confirmed');
  /* 20mm の辺は測れても壁の候補に入らない */
  const thin = { walls: [{ idx: 0, a: [0, 0], b: [0, 6], len: 6, thickMm: 20, band: 20, fp: 'x', box: [0, 0, 0, 6] }], bands: [{ band: 20, count: 1 }], measured: 1, edges: 1 };
  const out2 = matchWallTypes({ walls: thin, legend: L });
  assert.equal(out2.walls.length, 0);
  assert.deepEqual(out2.allBands, [{ band: 20, count: 1 }]);
  assert.equal(WALL_MIN_MM, 60);
  assert.equal(WALL_MAX_MM, 350);
  assert.equal(WALL_TOL_MM, 20);
});

/* ===== ドア・窓→建具符号・建具表の照合 ===== */

const doorCand = { kind: 'door', len: 0.9, a: [3, 2.5], b: [3, 3.4], cx: 3, cy: 2.95 };
const winCand = { kind: 'window', len: 1.2, a: [1, 0], b: [2.2, 0], cx: 1.6, cy: 0 };

test('matchOpenTypes：符号＋建具表の行の証拠2つで confirmed。型の別も付く', () => {
  const L = legendRowsOf(['WD-1 木製ドア W900 H2100']);
  const out = matchOpenTypes({ cands: [doorCand], runs: [], texts: [{ t: 'WD-1', x: 3.2, y: 3.1 }], legend: L });
  assert.equal(out.length, 1);
  assert.equal(out[0].key, 'cand:0');
  assert.equal(out[0].type, '木製ドア W900 H2100');
  assert.equal(out[0].code, 'WD-1');
  assert.equal(out[0].label, 'WD-1');
  assert.equal(out[0].typeKind, 'door');
  assert.equal(out[0].state, 'confirmed');
  assert.deepEqual(out[0].evidence, ['符号', '建具表の行']);
});

test('matchOpenTypes：符号だけ（建具の略号の文字）の時は near。型名は符号の文字', () => {
  const out = matchOpenTypes({ cands: [doorCand], runs: [], texts: [{ t: 'WD', x: 3.2, y: 3.1 }], legend: legendRowsOf([]) });
  assert.equal(out.length, 1);
  assert.equal(out[0].type, 'WD');
  assert.equal(out[0].typeKind, 'door');
  assert.equal(out[0].state, 'near');
  assert.deepEqual(out[0].evidence, ['符号']);
});

test('matchOpenTypes：符号が無ければ check（型なし）。EV／PS／EPS は建具符号ではない', () => {
  const out = matchOpenTypes({ cands: [doorCand], runs: [], texts: [], legend: legendRowsOf([]) });
  assert.equal(out[0].type, null);
  assert.equal(out[0].state, 'check');
  const outEV = matchOpenTypes({ cands: [doorCand], runs: [], texts: [{ t: 'EV', x: 3.2, y: 3.1 }], legend: legendRowsOf([]) });
  assert.equal(outEV[0].type, null);
  assert.equal(outEV[0].state, 'check');
  const outPS = matchOpenTypes({ cands: [doorCand], runs: [], texts: [{ t: 'PS', x: 3.2, y: 3.1 }], legend: legendRowsOf([]) });
  assert.equal(outPS[0].state, 'check');
  /* 符号らしい文字でも、建具表の行が無ければ符号として拾わない（WD-1 だけの文字） */
  const outCode = matchOpenTypes({ cands: [doorCand], runs: [], texts: [{ t: 'WD-1', x: 3.2, y: 3.1 }], legend: legendRowsOf([]) });
  assert.equal(outCode[0].type, null);
  assert.equal(outCode[0].state, 'check');
});

test('matchOpenTypes：そばに符号が2つ以上あれば check（曖昧）。1.5mより遠い文字は拾わない', () => {
  const out = matchOpenTypes({
    cands: [doorCand], runs: [],
    texts: [{ t: 'WD', x: 3.2, y: 3.1 }, { t: 'SD', x: 2.8, y: 2.8 }],
    legend: legendRowsOf([]),
  });
  assert.equal(out[0].state, 'check');
  assert.equal(out[0].type, null);
  const far = matchOpenTypes({ cands: [doorCand], runs: [], texts: [{ t: 'WD', x: 3.2, y: 3.1 + OPEN_LABEL_RADIUS_M + 0.1 }], legend: legendRowsOf([]) });
  assert.equal(far[0].state, 'check');
  assert.equal(OPEN_LABEL_RADIUS_M, 1.5);
});

test('matchOpenTypes：窓の候補も同じ。部分文字列では拾わない（全体一致のみ）', () => {
  const L = legendRowsOf(['AW-3 アルミ窓 W1200 H1500']);
  const out = matchOpenTypes({ cands: [winCand], runs: [], texts: [{ t: 'AW-3', x: 1.6, y: 0.3 }], legend: L });
  assert.equal(out[0].type, 'アルミ窓 W1200 H1500');
  assert.equal(out[0].typeKind, 'window');
  assert.equal(out[0].state, 'confirmed');
  /* 「AW-3X」は AW-3 と全体一致しない */
  const out2 = matchOpenTypes({ cands: [winCand], runs: [], texts: [{ t: 'AW-3X', x: 1.6, y: 0.3 }], legend: L });
  assert.equal(out2[0].state, 'check');
});

test('matchOpenTypes：控除ランも対象。採用済みのラン（src review）は入れない。同じ指紋は1つにする', () => {
  const run = { ty: 'g', len: 1.2, a: [1, 0], b: [2.2, 0], src: 'scan', ev: 'x' };
  const L = legendRowsOf(['AW-3 アルミ窓 W1200 H1500']);
  const out = matchOpenTypes({
    cands: [], runs: [run, { ...run }, { ...run, src: 'review' }],
    texts: [{ t: 'AW-3', x: 1.6, y: 0.3 }], legend: L,
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].key.startsWith('run:'), true);
  assert.equal(out[0].kind, 'gap');
  assert.equal(out[0].type, 'アルミ窓 W1200 H1500');
  assert.equal(out[0].state, 'confirmed');
  /* 採用済みのランだけなら0件 */
  const out2 = matchOpenTypes({ cands: [], runs: [{ ...run, src: 'review' }], texts: [{ t: 'AW-3', x: 1.6, y: 0.3 }], legend: L });
  assert.equal(out2.length, 0);
});

/* ===== 質問の答えの解決 ===== */

test('typeChoiceOf：「型なしのまま」は none。符号・名称で建具表の行に結び付ける', () => {
  const L = legendRowsOf(['WD-1 木製ドア W900 H2100', 'AW-3 アルミ窓 W1200 H1500']);
  assert.deepEqual(typeChoiceOf(L, '__none'), { none: true, name: null, code: null, kind: null, h: null, rowIdx: null });
  const wd = typeChoiceOf(L, 'WD-1');
  assert.equal(wd.none, false);
  assert.equal(wd.name, '木製ドア W900 H2100');
  assert.equal(wd.code, 'WD-1');
  assert.equal(wd.kind, 'door');
  assert.equal(wd.h, 2.1);
  const aw = typeChoiceOf(L, 'アルミ窓 W1200 H1500');
  assert.equal(aw.code, 'AW-3');
  assert.equal(aw.kind, 'window');
  assert.equal(aw.h, 1.5);
  /* 合う行が無ければ、建具略号としての名前だけの型（行なし） */
  const zz = typeChoiceOf(L, 'ZZ-9');
  assert.equal(zz.name, 'ZZ-9');
  assert.equal(zz.code, null);
  assert.equal(zz.kind, null);
  assert.equal(zz.h, null);
  assert.equal(zz.rowIdx, null);
  /* 行が無い凡例では、略号の名前だけの型になる */
  const wd2 = typeChoiceOf(null, 'WD-1');
  assert.equal(wd2.name, 'WD-1');
  assert.equal(wd2.kind, 'door');
  assert.equal(wd2.h, null);
});
