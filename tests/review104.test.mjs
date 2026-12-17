/* 型付けのキューと判断（sw.104・js/review.js・js/project.js の型の配線）のテスト。
 * 実行：node --test tests/review104.test.mjs
 * project.js は Node に直接 import するとハングするため、tests/review102.test.mjs と
 * 同じく、対象の関数ソースを抜き出して eval する方式。キュー本体（js/review.js）と
 * 型付け（js/legendtype.js）は直接 import する。
 * 変更前の木：~/workspace/kaku/work/opentakeoff3_2026-12-12/before_js（sw.103 の状態）。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  buildReviewQueue, emptyReview, carryWallDecisions,
  withOpenDecision, openDecision, openFingerprint, withWallDecision, wallDecision,
  rejectedOpenFingerprints,
} from '../js/review.js';
import { parseLegendRows, measureWalls, matchWallTypes, matchOpenTypes, fittingRowKind, typeChoiceOf } from '../js/legendtype.js';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '../js/project.js'), 'utf8');
const extract = (re, name) => { const m = src.match(re); assert(m, name + ' の原文が見つからない'); return m[0]; };

/* ===== 抜き出し（rvDecide と型のヘルパー） ===== */

const harnessSrc = [
  extract(/const openRunsOf = d => \{[\s\S]*?\n\};/, 'openRunsOf'),
  extract(/function effectiveOpen\(d\) \{[\s\S]*?\n\}/, 'effectiveOpen'),
  extract(/function openFaceEdgesFor\(faces, a, b\) \{[\s\S]*?\n\}/, 'openFaceEdgesFor'),
  extract(/function openAdoptType\(typeT, c\) \{[\s\S]*?\n\}/, 'openAdoptType'),
  extract(/function addAdoptedOpenRun\(d, c, typeT\) \{[\s\S]*?\n\}/, 'addAdoptedOpenRun'),
  extract(/function removeAdoptedOpenRun\(d, c\) \{[\s\S]*?\n\}/, 'removeAdoptedOpenRun'),
  extract(/function winHForType\(legend, rec\) \{[\s\S]*?\n\}/, 'winHForType'),
  extract(/function setRunWinH\(d, fp, winH\) \{[\s\S]*?\n\}/, 'setRunWinH'),
  extract(/function setAdoptedRunWinH\(d, c, winH\) \{[\s\S]*?\n\}/, 'setAdoptedRunWinH'),
  extract(/function reAddCarriedOpen\(d, key, rec\) \{[\s\S]*?\n\}/, 'reAddCarriedOpen'),
  extract(/function openTypeMapOf\(d\) \{[\s\S]*?\n\}/, 'openTypeMapOf'),
  extract(/function openTypeAsk\(d, prop, kind\) \{[\s\S]*?\n\}/, 'openTypeAsk'),
  extract(/function wallTypeAsk\(d, prop\) \{[\s\S]*?\n\}/, 'wallTypeAsk'),
  extract(/function openTypesOf\(p\) \{[\s\S]*?\n\}/, 'openTypesOf'),
  extract(/function wallTypesOf\(p\) \{[\s\S]*?\n\}/, 'wallTypesOf'),
  extract(/function adoptOpenType\(d, key, typeName, now\) \{[\s\S]*?\n\}/, 'adoptOpenType'),
  extract(/function undoOpenType\(d, key\) \{[\s\S]*?\n\}/, 'undoOpenType'),
  extract(/function rejectOpenType\(d, key, now\) \{[\s\S]*?\n\}/, 'rejectOpenType'),
  extract(/function adoptWallType\(review, key, typeName, legend, now\) \{[\s\S]*?\n\}/, 'adoptWallType'),
  extract(/const rvDecide = \(kind, keys, act, typeT\) => \{[\s\S]*?\n  \};/, 'rvDecide'),
].join('\n');
/* 抜き出した関数は、review.js・legendtype.js から import した物と、描き直しの stub を
 * 外から受ける（tests/review102.test.mjs の buildRvDecide と同じ形）。
 * openRunsOf・effectiveOpen・addAdoptedOpenRun・removeAdoptedOpenRun・openAdoptType は
 * 抜き出した宣言そのものを使うので、パラメータにはしない（同じ名前の const／function
 * 宣言とパラメータが重なると SyntaxError になるため） */
const factory = new Function('p', 'typeFixMap', 'symList', 'shownFixType', 'CATEGORY_TYPE', 'furnFingerprint',
  'withOpenDecision', 'openDecision', 'openFingerprint',
  'roomOpenRuns', 'rvAfterFx', 'judgeFacesOf', 'faceDecision', 'withFaceDecision',
  'promoteSuppFace', 'resetUndo', 'sel', 'supSel', 'makeRooms', 'touch', 'draw',
  'typeChoiceOf', 'withWallDecision', 'wallDecision', 'rejectedOpenFingerprints', 'fittingRowKind',
  harnessSrc + '; return { rvDecide, adoptOpenType, undoOpenType, rejectOpenType, adoptWallType, winHForType, setRunWinH, setAdoptedRunWinH, reAddCarriedOpen, openRunsOf, effectiveOpen, addAdoptedOpenRun, removeAdoptedOpenRun, openAdoptType, openTypesOf, wallTypesOf, openTypeMapOf, openTypeAsk, wallTypeAsk };');
const harness = p => factory(p, undefined, undefined, undefined, undefined, undefined,
  withOpenDecision, openDecision, openFingerprint,
  () => [], () => {}, undefined, undefined, undefined,
  undefined, undefined, new Set(), new Set(), undefined, () => {}, () => {},
  typeChoiceOf, withWallDecision, wallDecision, rejectedOpenFingerprints, fittingRowKind);

/* ===== 合成データ ===== */

const rect = (i, x0, y0, x1, y1) => ({ i, poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
const plan = { faces: [rect(0, 0, 0, 3, 6), rect(1, 3, 0, 6, 6)] };
const doorCand = { kind: 'door', len: 0.9, a: [3, 2.5], b: [3, 3.4], cx: 3, cy: 2.95 };
const doorCand2 = { kind: 'door', len: 0.9, a: [3, 4.5], b: [3, 5.4], cx: 3, cy: 4.95 };
const winCand = { kind: 'window', len: 1.2, a: [1, 0], b: [2.2, 0], cx: 1.6, cy: 0 };
const legend = parseLegendRows({
  rows: [
    { text: 'WD-1 木製ドア W900 H2100', kind: 'equip', table: null },
    { text: 'AW-3 アルミ窓 W1200 H1500', kind: 'equip', table: null },
    { text: 'A-1 間仕切壁 t=100', kind: 'equip', table: null },
  ],
});
const flatRuns = d => Object.keys(d.open || {}).map(Number).sort((a, b) => a - b)
  .flatMap(fi => (d.open[fi] || []).map(r => ({ fi, ...r })));
/* 合成の図面：ドア候補・窓候補・'g' の控除ラン1本。texts で符号の有無を変える */
const mkDrawing = texts => {
  const d = {
    plan, legend, review: emptyReview(),
    openCand: [doorCand, winCand],
    open: { 0: [{ ty: 'g', len: 1.2, a: [1, 0], b: [2.2, 0], src: 'scan', ev: 'x' }] },
  };
  d.openTypes = matchOpenTypes({ cands: d.openCand, runs: flatRuns(d), texts, legend });
  return d;
};
const twoRooms = () => ({
  faces: [rect(0, 0, 0, 3, 6), rect(1, 3, 0, 6, 6)],
  segs: [
    [0, 0, 3, 0], [3, 0, 3, 6], [3, 6, 0, 6], [0, 6, 0, 0],
    [3, 0, 6, 0], [6, 0, 6, 6], [6, 6, 3, 6], [3, 6, 3, 0],
    [3.1, 0, 3.1, 6],
  ],
});
const mkWallDrawing = () => {
  const m = measureWalls(twoRooms());
  const wt = matchWallTypes({ walls: m, legend });
  return { plan: { faces: twoRooms().faces }, legend, review: emptyReview(), wallTypes: wt };
};
const baseCtx = () => ({ fixtures: [], furn: [], faces: [], opens: [], openRuns: [], opentype: [], wall: [], fin: [], finUnmatched: [], fixNames: {}, countableTypes: [] });

/* ===== 壁の判断の引き継ぎ ===== */

test('carryWallDecisions：指紋の完全一致＋両側とも一意の時だけ移す', () => {
  const R = emptyReview();
  R.wall = {
    'wall:fp1': { d: 'adopt', type: '間仕切壁 t=100', typeCode: 'A-1', typeSet: true, at: 1 },
    'wall:fp2': { d: 'adopt', type: null, typeSet: true, at: 2 },
  };
  const out = carryWallDecisions(R, ['fp1', 'fp2'], ['fp1', 'fp3']);
  assert.deepEqual(Object.keys(out.wall), ['wall:fp1']);
  assert.equal(out.wall['wall:fp1'].type, '間仕切壁 t=100');
  /* 元の review は書き換えない */
  assert.equal(Object.keys(R.wall).length, 2);
});

test('carryWallDecisions：旧側・新側のどちらかで重複する指紋は移さない', () => {
  const R = emptyReview();
  R.wall = { 'wall:fp1': { d: 'adopt', type: 'X', typeSet: true, at: 1 } };
  assert.deepEqual(carryWallDecisions(R, ['fp1', 'fp1'], ['fp1']).wall, {});
  assert.deepEqual(carryWallDecisions(R, ['fp1'], ['fp1', 'fp1']).wall, {});
  /* wall でないキー・空の review は移らない */
  assert.deepEqual(carryWallDecisions(null, ['fp1'], ['fp1']).wall, {});
  const R2 = emptyReview();
  R2.open = { 'cand:0': { d: 'adopt', t: 'door', at: 1 } };
  assert.deepEqual(carryWallDecisions(R2, ['fp1'], ['fp1']).wall, {});
});

/* ===== キュー：開口の型・壁の型の行 ===== */

test('buildReviewQueue：開口の型の質問は行になり、金額に直結する件数に入る', () => {
  const ctx = baseCtx();
  ctx.opentype = [{ key: 'cand:0', kind: 'door', len: 0.9, b: [3, 2.5, 3, 3.4], state: 'near', typeName: '木製ドア', typeTag: '木製ドア', reason: 'そばの符号「WD」があります', counter: '証拠：符号', ask: [['木製ドア', '木製ドア'], ['__none', '型なしのまま']], decision: null, title: '開口の型 ドア 幅 0.9m' }];
  const q = buildReviewQueue(ctx);
  assert.equal(q.remaining, 1);
  assert.equal(q.counts.opentype, 1);
  assert.equal(q.tiers.money, 1);
  assert.equal(q.rows.length, 1);
  assert.equal(q.rows[0].item.kind, 'opentype');
  assert.equal(q.rows[0].item.typeTag, '木製ドア');
  assert.equal(q.rows[0].item.ask[0][0], '木製ドア');
});

test('buildReviewQueue：壁の型の質問は帯ごとに1行になり、金額に直結する件数には入らない', () => {
  const ctx = baseCtx();
  ctx.wall = [{ key: 'band:100', band: 100, keys: ['wall:fp1'], b: [3, 0, 3, 6], state: 'near', typeName: '間仕切壁 t=100', typeTag: '間仕切壁 t=100', reason: '測った距離 100mm が壁種の行と合います', counter: '証拠は厚さだけです', ask: [['間仕切壁 t=100', '間仕切壁 t=100'], ['__none', '型なしのまま']], decision: null, title: '壁の型（測った距離 100mm・1件）', count: 1 }];
  const q = buildReviewQueue(ctx);
  assert.equal(q.remaining, 1);
  assert.equal(q.counts.wall, 1);
  assert.equal(q.tiers.money, 0);
  assert.equal(q.rows[0].item.kind, 'walltype');
  assert.deepEqual(q.rows[0].item.keys, ['wall:fp1']);
});

test('buildReviewQueue：判断済みの型は done に出る（walltype の done は keys を持つ）', () => {
  const ctx = baseCtx();
  ctx.opentype = [{ key: 'cand:0', kind: 'door', len: 0.9, b: [3, 2.5, 3, 3.4], state: 'near', typeName: '木製ドア', typeTag: '木製ドア', reason: '', counter: '', ask: null, decision: { d: 'adopt', type: '木製ドア', typeSet: true, at: 1 }, title: '開口の型 ドア 幅 0.9m' }];
  ctx.wall = [{ key: 'band:100', band: 100, keys: ['wall:fp1'], b: [3, 0, 3, 6], state: 'near', typeName: '間仕切壁 t=100', typeTag: '間仕切壁 t=100', reason: '', counter: '', ask: null, decision: { d: 'adopt', type: '間仕切壁 t=100', typeSet: true, at: 1 }, title: '壁の型（測った距離 100mm・1件）', count: 1 }];
  const q = buildReviewQueue(ctx);
  assert.equal(q.remaining, 0);
  assert.equal(q.done.length, 2);
  const wallDone = q.done.find(x => x.kind === 'walltype');
  assert.deepEqual(wallDone.keys, ['wall:fp1']);
  assert.match(wallDone.title, /型：間仕切壁 t=100/);
  const openDone = q.done.find(x => x.kind === 'opentype');
  assert.match(openDone.title, /型：木製ドア/);
});

test('buildReviewQueue：同じ署名の開口の型は束ねる（sig にキーは入れない）', () => {
  const ctx = baseCtx();
  const item = k => ({ key: k, kind: 'door', len: 0.9, b: [3, 2.5, 3, 3.4], state: 'check', typeName: null, typeTag: 'none', reason: 'そばに建具の符号がありません', counter: '', ask: [['__none', '型なしのまま']], decision: null, title: '開口の型 ドア 幅 0.9m' });
  ctx.opentype = [item('cand:0'), item('cand:1')];
  const q = buildReviewQueue(ctx);
  assert.equal(q.rows.length, 1);
  assert.equal(q.rows[0].type, 'group');
  assert.equal(q.rows[0].items.length, 2);
  assert.equal(q.counts.opentype, 2);
});

/* ===== 型の質問の材料（openTypesOf・wallTypesOf） ===== */

test('openTypesOf：確定の型は質問に出ない。類似・要確認だけが出る', () => {
  const d = mkDrawing([{ t: 'WD-1', x: 3.2, y: 3.1 }]);
  const p = { drawing: d, rooms: [] };
  const H = harness(p);
  /* ドア候補は confirmed（WD-1＋建具表の行）なので質問に出ない。
   * 窓候補は符号が無いので check の質問になる */
  const rows = H.openTypesOf(p);
  /* ドア候補は confirmed（WD-1＋建具表の行）なので質問に出ない。
   * 窓候補は符号が無いので check の質問になる。'g' の控除ランも符号が無いので
   * check の質問になる（種類は gap＝型の対象外で typeTag は null） */
  assert.equal(rows.length, 2);
  assert.equal(rows.filter(r => r.key === 'cand:0').length, 0);
  const win = rows.find(r => r.key === 'cand:1');
  assert(win);
  assert.equal(win.kind, 'window');
  assert.equal(win.state, 'check');
  assert.equal(win.typeTag, 'none');
  assert.equal(win.ask[win.ask.length - 1][0], '__none');
  const run = rows.find(r => r.key.startsWith('run:'));
  assert(run);
  assert.equal(run.kind, 'gap');
  assert.equal(run.state, 'check');
  assert.equal(run.typeTag, null);
  /* 型の提案は openTypes（drawing）には残っている（種類の行の typeTag に出すため） */
  assert.equal(d.openTypes.find(o => o.key === 'cand:0').state, 'confirmed');
});

test('openTypesOf：類似の型は質問になり、ask の先頭が提案の型。却下・gap は出ない', () => {
  const d = mkDrawing([{ t: 'WD', x: 3.2, y: 3.1 }]);
  const p = { drawing: d, rooms: [] };
  const H = harness(p);
  const rows = H.openTypesOf(p);
  const door = rows.find(r => r.key === 'cand:0');
  assert(door);
  assert.equal(door.state, 'near');
  assert.equal(door.typeName, 'WD');
  assert.equal(door.ask[0][0], 'WD');
  assert.equal(door.ask[door.ask.length - 1][0], '__none');
  /* 却下された開口は出ない */
  d.review = withOpenDecision(d.review, 'cand:1', { d: 'reject', at: 1, fp: null });
  assert.equal(H.openTypesOf(p).filter(r => r.key === 'cand:1').length, 0);
  /* 種類が gap の候補は型が無いので出ない */
  const d2 = mkDrawing([]);
  d2.openCand[0] = { ...doorCand, kind: 'gap' };
  d2.review = withOpenDecision(d2.review, 'cand:0', { d: 'adopt', t: 'gap', at: 1, fp: 'x' });
  assert.equal(harness({ drawing: d2, rooms: [] }).openTypesOf({ drawing: d2, rooms: [] }).filter(r => r.key === 'cand:0').length, 0);
});

test('openTypeAsk：符号も寸法も無い建具表の行（塗装の仕様行）は選択肢に出さない', () => {
  const L2 = parseLegendRows({ rows: [
    { text: 'WD-1 木製ドア W900 H2100', kind: 'equip', table: null },
    { text: '扉及び枠塗装 ホワイト', kind: 'spec', table: null },
  ]});
  /* 塗装の行は建具の言葉があるため kind は fitting になる（設計どおり）が、型としては選べない */
  assert.equal(L2.rows[1].kind, 'fitting');
  const d = { legend: L2 };
  const H = harness({ drawing: d, rooms: [] });
  const ask = H.openTypeAsk(d, null, 'door');
  assert.deepEqual(ask.map(a => a[0]), ['木製ドア W900 H2100', '__none']);
});

test('wallTypesOf：帯ごとに1行。keys は帯の壁の指紋。判断済みの帯は decision 付き', () => {
  const d = mkWallDrawing();
  const p = { drawing: d, rooms: [] };
  const H = harness(p);
  const rows = H.wallTypesOf(p);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].key, 'band:100');
  assert.equal(rows[0].band, 100);
  assert.equal(rows[0].count, 1);
  assert.equal(rows[0].keys.length, 1);
  assert.equal(rows[0].keys[0].startsWith('wall:'), true);
  assert.equal(rows[0].state, 'near');
  assert.equal(rows[0].typeName, '間仕切壁 t=100');
  assert.equal(rows[0].ask[0][0], '間仕切壁 t=100');
  assert.equal(rows[0].ask[rows[0].ask.length - 1][0], '__none');
  /* 帯の壁を判断すると、decision 付きになる（done に出すため） */
  d.review = withWallDecision(d.review, rows[0].keys[0], { d: 'adopt', type: '間仕切壁 t=100', typeCode: 'A-1', typeSet: true, at: 1 });
  const rows2 = H.wallTypesOf(p);
  assert.equal(rows2.length, 1);
  assert(rows2[0].decision);
  assert.equal(rows2[0].decision.type, '間仕切壁 t=100');
  assert.equal(rows2[0].ask, null);
});

/* ===== 型の採用・取り消し・却下 ===== */

test('adoptOpenType：窓の型を付けると種類も一緒に決まり、控除ランに winH が付く', () => {
  const d = mkDrawing([{ t: 'AW-3', x: 1.6, y: 0.3 }]);
  const p = { drawing: d, rooms: [] };
  const H = harness(p);
  H.adoptOpenType(d, 'cand:1', 'アルミ窓 W1200 H1500', 100);
  const rec = openDecision(d.review, 'cand:1');
  assert.equal(rec.d, 'adopt');
  assert.equal(rec.t, 'window');
  assert.equal(rec.type, 'アルミ窓 W1200 H1500');
  assert.equal(rec.typeCode, 'AW-3');
  assert.equal(rec.typeSet, true);
  /* 控除ランが足され、winH=1.5（幅×H で引く） */
  const runs = flatRuns(d).filter(r => r.src === 'review');
  assert.equal(runs.length, 1);
  assert.equal(runs[0].ty, 'w'); /* 窓で採用したランは ty 'w'（2026-12-17） */
  assert.equal(runs[0].len, 1.2);
  assert.equal(runs[0].winH, 1.5);
});

test('adoptOpenType：「型なしのまま」は type null・typeSet true。種類が決まっていれば種類は残る', () => {
  const d = mkDrawing([{ t: 'WD', x: 3.2, y: 3.1 }]);
  const p = { drawing: d, rooms: [] };
  const H = harness(p);
  H.adoptOpenType(d, 'cand:0', '__none', 100);
  const rec = openDecision(d.review, 'cand:0');
  assert.equal(rec.type, null);
  assert.equal(rec.typeSet, true);
  assert.equal(rec.typeCode, null);
  /* 「型なしのまま」は型だけの決定で、種類は決まらない（種類の質問が残る）。
   * 控除ランは足されない（種類が決まってから足す） */
  assert.equal(rec.t, undefined);
  assert.equal(flatRuns(d).filter(r => r.src === 'review').length, 0);
});

test('undoOpenType：型だけを取り消す（種類は残る。winH も外れる）', () => {
  const d = mkDrawing([{ t: 'AW-3', x: 1.6, y: 0.3 }]);
  const p = { drawing: d, rooms: [] };
  const H = harness(p);
  H.adoptOpenType(d, 'cand:1', 'アルミ窓 W1200 H1500', 100);
  assert.equal(flatRuns(d).filter(r => r.src === 'review')[0].winH, 1.5);
  H.undoOpenType(d, 'cand:1');
  const rec = openDecision(d.review, 'cand:1');
  assert.equal(rec.t, 'window');
  assert.equal(rec.type, undefined);
  assert.equal(rec.typeSet, undefined);
  /* ランは残るが winH は外れる（今までどおり全高で引く） */
  const runs = flatRuns(d).filter(r => r.src === 'review');
  assert.equal(runs.length, 1);
  assert.equal(runs[0].winH, undefined);
  /* 型だけの記録（t が無い物）は、取り消すと記録そのものが消える */
  const d2 = mkDrawing([{ t: 'WD', x: 3.2, y: 3.1 }]);
  const H2 = harness({ drawing: d2, rooms: [] });
  d2.review = withOpenDecision(d2.review, 'cand:0', { d: 'adopt', type: 'WD', typeCode: null, typeSet: true, at: 1, fp: 'x' });
  H2.undoOpenType(d2, 'cand:0');
  assert.equal(openDecision(d2.review, 'cand:0'), null);
});

test('rejectOpenType：開口そのものを却下する（採用済みのランも消す）', () => {
  const d = mkDrawing([{ t: 'WD-1', x: 3.2, y: 3.1 }]);
  const p = { drawing: d, rooms: [] };
  const H = harness(p);
  H.adoptOpenType(d, 'cand:0', '木製ドア W900 H2100', 100);
  assert.equal(flatRuns(d).filter(r => r.src === 'review').length, 2);
  H.rejectOpenType(d, 'cand:0', 200);
  const rec = openDecision(d.review, 'cand:0');
  assert.equal(rec.d, 'reject');
  assert.equal(rec.type, undefined);
  assert.equal(flatRuns(d).filter(r => r.src === 'review').length, 0);
});

test('rvDecide open adopt：確定の型は種類と一緒に付く。類似の型は付かない', () => {
  /* 確定（WD-1＋建具表の行）の時 */
  const d = mkDrawing([{ t: 'WD-1', x: 3.2, y: 3.1 }]);
  const p = { drawing: d, rooms: [] };
  const H = harness(p);
  H.rvDecide('open', [0], 'adopt', 'door');
  const rec = openDecision(d.review, 'cand:0');
  assert.equal(rec.t, 'door');
  assert.equal(rec.type, '木製ドア W900 H2100');
  assert.equal(rec.typeCode, 'WD-1');
  assert.equal(rec.typeSet, true);
  assert.equal(flatRuns(d).filter(r => r.src === 'review').length, 2);
  /* 類似（WD だけ）の時は、型は付かない（型の質問が残る） */
  const d2 = mkDrawing([{ t: 'WD', x: 3.2, y: 3.1 }]);
  const p2 = { drawing: d2, rooms: [] };
  const H2 = harness(p2);
  H2.rvDecide('open', [0], 'adopt', 'door');
  const rec2 = openDecision(d2.review, 'cand:0');
  assert.equal(rec2.t, 'door');
  assert.equal(rec2.type, undefined);
  assert.equal(rec2.typeSet, undefined);
  /* 型の質問は残っている */
  assert.equal(H2.openTypesOf(p2).filter(r => r.key === 'cand:0').length, 1);
  /* 型が無い古い保存（openTypes が無い）では、従来どおり種類だけ付く */
  const d3 = mkDrawing([]);
  delete d3.openTypes;
  const p3 = { drawing: d3, rooms: [] };
  harness(p3).rvDecide('open', [0], 'adopt', 'door');
  const rec3 = openDecision(d3.review, 'cand:0');
  assert.equal(rec3.t, 'door');
  assert.equal(rec3.type, undefined);
});

test('rvDecide open adopt：先に型だけ決めていた時は、種類の採用で型が残る（窓は winH も付く）', () => {
  /* 型だけ先に決める（型の種類が分からない行の型。種類は未決定で控除ランは足されない。
   * 種類が分かる型は adoptOpenType が種類も一緒に決めるため、型だけの記録は
   * 種類の分からない型・「型なしのまま」・読み直しの引き継ぎで生まれる） */
  const d = mkDrawing([{ t: 'WD', x: 3.2, y: 3.1 }]);
  d.review = withOpenDecision(d.review, 'cand:0', { d: 'adopt', type: 'X-1 特注金物', typeCode: 'X-1', typeSet: true, at: 1, fp: 'x' });
  const p = { drawing: d, rooms: [] };
  const H = harness(p);
  assert.equal(flatRuns(d).filter(r => r.src === 'review').length, 0);
  /* あとで種類を採用しても、型は消えない（確定の提案より、人が明示で決めた型が勝つ） */
  H.rvDecide('open', [0], 'adopt', 'door');
  const rec = openDecision(d.review, 'cand:0');
  assert.equal(rec.t, 'door');
  assert.equal(rec.type, 'X-1 特注金物');
  assert.equal(rec.typeSet, true);
  assert.equal(flatRuns(d).filter(r => r.src === 'review').length, 2);
  /* 窓：型だけ先に決めておき、種類をあとで採用すると winH も付く */
  const d2 = mkDrawing([{ t: 'AW-3', x: 1.6, y: 0.3 }]);
  d2.review = withOpenDecision(d2.review, 'cand:1', { d: 'adopt', type: 'アルミ窓 W1200 H1500', typeCode: 'AW-3', typeSet: true, at: 1, fp: 'x' });
  const p2 = { drawing: d2, rooms: [] };
  const H2 = harness(p2);
  H2.rvDecide('open', [1], 'adopt', 'window');
  const rec2 = openDecision(d2.review, 'cand:1');
  assert.equal(rec2.t, 'window');
  assert.equal(rec2.type, 'アルミ窓 W1200 H1500');
  assert.equal(flatRuns(d2).filter(r => r.src === 'review')[0].winH, 1.5);
  /* gap を採用した時は型は付かない（切れ目に型は無い） */
  const d3 = mkDrawing([{ t: 'WD', x: 3.2, y: 3.1 }]);
  d3.review = withOpenDecision(d3.review, 'cand:0', { d: 'adopt', type: 'WD', typeCode: null, typeSet: true, at: 1, fp: 'x' });
  harness({ drawing: d3, rooms: [] }).rvDecide('open', [0], 'adopt', 'gap');
  const rec3 = openDecision(d3.review, 'cand:0');
  assert.equal(rec3.t, 'gap');
  assert.equal(rec3.type, undefined);
});

test('reAddCarriedOpen：型だけの判断はランを足さない。まとめて採用は候補の種類で足す', () => {
  const d = mkDrawing([]);
  const p = { drawing: d, rooms: [] };
  const H = harness(p);
  /* 型だけ（t 無し・typeSet あり）：控除ランは足さない */
  H.reAddCarriedOpen(d, 'cand:0', { d: 'adopt', type: 'WD', typeCode: null, typeSet: true, at: 1 });
  assert.equal(flatRuns(d).filter(r => r.src === 'review').length, 0);
  /* まとめて採用（t 無し・typeSet 無し）：候補の種類で足す */
  H.reAddCarriedOpen(d, 'cand:0', { d: 'adopt', at: 1 });
  const runs = flatRuns(d).filter(r => r.src === 'review');
  assert.equal(runs.length, 2);
  assert.equal(runs[0].ty, 'd');
  /* 種類＋窓の型：ランを足し、winH も付ける */
  H.reAddCarriedOpen(d, 'cand:1', { d: 'adopt', t: 'window', type: 'アルミ窓 W1200 H1500', typeCode: 'AW-3', typeSet: true, at: 1 });
  const winRuns = flatRuns(d).filter(r => r.src === 'review' && r.len === 1.2);
  assert.equal(winRuns.length, 1);
  assert.equal(winRuns[0].ty, 'w');
  assert.equal(winRuns[0].winH, 1.5);
  /* ランの判断：既存のランに winH を付ける（ランは増やさない） */
  const fp = openFingerprint(flatRuns(d)[0]);
  const before = flatRuns(d).length;
  H.reAddCarriedOpen(d, 'run:' + fp, { d: 'adopt', type: 'アルミ窓 W1200 H1500', typeCode: 'AW-3', typeSet: true, at: 1, fp });
  assert.equal(flatRuns(d).length, before);
  assert.equal(d.open[0][0].winH, 1.5);
  /* 却下・判断無しは何もしない */
  H.reAddCarriedOpen(d, 'cand:0', { d: 'reject', at: 1 });
  assert.equal(flatRuns(d).filter(r => r.src === 'review').length, 3);
});

test('rvDecide openrun adopt：確定の窓の型は winH と一緒に付く。取り消し・却下では winH が外れる', () => {
  const d = mkDrawing([{ t: 'AW-3', x: 1.6, y: 0.3 }]);
  const p = { drawing: d, rooms: [] };
  const H = harness(p);
  H.rvDecide('openrun', [0], 'adopt');
  const rec = openDecision(d.review, 'run:' + openFingerprint(flatRuns(d)[0]));
  assert.equal(rec.d, 'adopt');
  assert.equal(rec.type, 'アルミ窓 W1200 H1500');
  assert.equal(rec.typeSet, true);
  assert.equal(d.open[0][0].winH, 1.5);
  /* 取り消しでは型の欄と winH が外れる */
  H.rvDecide('openrun', [0], 'undo');
  assert.equal(openDecision(d.review, 'run:' + openFingerprint(flatRuns(d)[0])), null);
  assert.equal(d.open[0][0].winH, undefined);
  /* 却下でも winH が外れる */
  H.rvDecide('openrun', [0], 'adopt');
  assert.equal(d.open[0][0].winH, 1.5);
  H.rvDecide('openrun', [0], 'reject');
  assert.equal(d.open[0][0].winH, undefined);
  assert.equal(openDecision(d.review, 'run:' + openFingerprint(flatRuns(d)[0])).d, 'reject');
});

test('rvDecide opentype／walltype：まとめて採用できる。walltype の取り消しは帯ごと', () => {
  const d = mkDrawing([{ t: 'WD', x: 3, y: 3.9 }]);
  d.openCand = [doorCand, doorCand2];
  d.openTypes = matchOpenTypes({ cands: d.openCand, runs: [], texts: [{ t: 'WD', x: 3, y: 3.9 }], legend });
  const p = { drawing: d, rooms: [] };
  const H = harness(p);
  /* 2件まとめて型を付ける（種類も一緒に決まる） */
  H.rvDecide('opentype', ['cand:0', 'cand:1'], 'adopt', 'WD');
  assert.equal(openDecision(d.review, 'cand:0').type, 'WD');
  assert.equal(openDecision(d.review, 'cand:1').type, 'WD');
  assert.equal(openDecision(d.review, 'cand:0').t, 'door');
  /* 壁の型を帯ごと採用する */
  const dw = mkWallDrawing();
  const pw = { drawing: dw, rooms: [] };
  const Hw = harness(pw);
  const band = Hw.wallTypesOf(pw)[0];
  Hw.rvDecide('walltype', band.keys, 'adopt', '間仕切壁 t=100');
  const wrec = wallDecision(dw.review, band.keys[0]);
  assert.equal(wrec.type, '間仕切壁 t=100');
  assert.equal(wrec.typeCode, 'A-1');
  assert.equal(wrec.typeSet, true);
  /* 取り消しは帯の全部の壁の型を消す */
  Hw.rvDecide('walltype', band.keys, 'undo');
  assert.equal(wallDecision(dw.review, band.keys[0]), null);
});

test('winHForType／setRunWinH／setAdoptedRunWinH：窓の型の H だけが winH になる', () => {
  const d = mkDrawing([]);
  const p = { drawing: d, rooms: [] };
  const H = harness(p);
  assert.equal(H.winHForType(legend, { type: 'アルミ窓 W1200 H1500' }), 1.5);
  assert.equal(H.winHForType(legend, { type: '木製ドア W900 H2100' }), null);
  assert.equal(H.winHForType(legend, { type: 'ZZ-9' }), null);
  assert.equal(H.winHForType(legend, { type: null }), null);
  assert.equal(H.winHForType(legend, {}), null);
  /* ランへの付け外し（指紋で照合。内壁の両側のランは同じ指紋なので両方に付く） */
  const fp = openFingerprint(flatRuns(d)[0]);
  const fis = H.setRunWinH(d, fp, 1.5);
  assert.deepEqual(fis, [0]);
  assert.equal(d.open[0][0].winH, 1.5);
  assert.deepEqual(H.setRunWinH(d, fp, null), [0]);
  assert.equal(d.open[0][0].winH, undefined);
  /* 採用で足したランへの付け外し */
  H.addAdoptedOpenRun(d, doorCand, 'door');
  assert.deepEqual(H.setAdoptedRunWinH(d, doorCand, 1.2), [0, 1]);
  assert.equal(flatRuns(d).filter(r => r.src === 'review').every(r => r.winH === 1.2), true);
  /* 元の読み取りのランには付かない */
  assert.equal(d.open[0].find(r => r.src === 'scan').winH, undefined);
});
