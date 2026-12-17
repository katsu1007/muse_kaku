/* 開口の承認フロー配線（sw.102・js/project.js）のテスト。実行：node --test tests/review102.test.mjs
 * project.js は Node に直接 import するとハングするため、tests/groupdiag.test.mjs と
 * 同じく、対象の関数ソースを抜き出して eval する方式。キュー本体（js/review.js）と
 * roomOpenRuns（js/legacy.js）・roomGeom（js/calc.js）は直接 import する。
 * 旧 reviewBlock との比較には、変更前の木
 * ~/workspace/kaku/work/opentakeoff12_2026-12-12/before/js/project.js を使う。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildReviewQueue, carryOpenDecisions, emptyReview, openDecision, openFingerprint, rejectedOpenFingerprints, withOpenDecision } from '../js/review.js';
import { roomOpenRuns } from '../js/legacy.js';
import { roomGeom } from '../js/calc.js';

const esc = s => String(s ?? "").replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '../js/project.js'), 'utf8');
const extract = (re, name, from = src) => { const m = from.match(re); assert(m, name + ' の原文が見つからない'); return m[0]; };

const openRunsOf = new Function(extract(/const openRunsOf = d => \{[\s\S]*?\n\};/, 'openRunsOf') + '; return openRunsOf;')();
const effectiveOpen = new Function('rejectedOpenFingerprints', 'openFingerprint', 'openRunsOf',
  extract(/function effectiveOpen\(d\) \{[\s\S]*?\n\}/, 'effectiveOpen') + '; return effectiveOpen;')(rejectedOpenFingerprints, openFingerprint, openRunsOf);
const openFaceEdgesFor = new Function(extract(/function openFaceEdgesFor\(faces, a, b\) \{[\s\S]*?\n\}/, 'openFaceEdgesFor') + '; return openFaceEdgesFor;')();
const addAdoptedOpenRun = new Function('openFaceEdgesFor',
  extract(/function addAdoptedOpenRun\(d, c, typeT\) \{[\s\S]*?\n\}/, 'addAdoptedOpenRun') + '; return addAdoptedOpenRun;')(openFaceEdgesFor);
const removeAdoptedOpenRun = new Function(extract(/function removeAdoptedOpenRun\(d, c\) \{[\s\S]*?\n\}/, 'removeAdoptedOpenRun') + '; return removeAdoptedOpenRun;')();

/* reviewBlock（抜き出し。図面の行の関数は空にして、キューの区画分けだけを見る） */
const blockSrc = extract(/function reviewBlock\(p\) \{[\s\S]*?\n\}/, 'reviewBlock');
const makeBlock = queue => {
  const fn = new Function('reviewQueueOf', 'scaleCheck', 'scaleRowHtml', 'hangCheckRowsHtml', 'elecRowsHtml', 'legendRowsHtml', 'coverageRowsHtml', 'groupDiagRowsHtml', 'esc', 'rvOpenSigs',
    blockSrc + '; return reviewBlock;');
  const blank = () => '';
  return fn(() => queue, () => ({ state: 'ok' }), blank, blank, blank, blank, blank, blank, esc, new Set())({ drawing: { plan: {} } });
};
const oldSrc = readFileSync(join(here, '../../../kaku/work/opentakeoff12_2026-12-12/before/js/project.js'), 'utf8');
const oldBlockSrc = extract(/function reviewBlock\(p\) \{[\s\S]*?\n\}/, '旧 reviewBlock', oldSrc);
const makeOldBlock = queue => {
  const fn = new Function('reviewQueueOf', 'scaleCheck', 'scaleRowHtml', 'hangCheckRowsHtml', 'openCandRowsHtml', 'elecRowsHtml', 'legendRowsHtml', 'coverageRowsHtml', 'groupDiagRowsHtml', 'esc', 'rvOpenSigs',
    oldBlockSrc + '; return reviewBlock;');
  const blank = () => '';
  return fn(() => queue, () => ({ state: 'ok' }), blank, blank, blank, blank, blank, blank, blank, esc, new Set())({ drawing: { plan: {} } });
};

/* 3m×6m の部屋が x=3 の間仕切りで2つ並んだ形。共有の辺にドアの控除ラン 0.9m */
const rect = (i, x0, y0, x1, y1) => ({ i, poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
const plan = { faces: [rect(0, 0, 0, 3, 6), rect(1, 3, 0, 6, 6)] };
const doorRun0 = { ty: 'd', len: 0.9, a: [3, 2.5], b: [3, 3.4], n: [1, 0], src: 'scan', ev: 'arc' };
const doorRun1 = { ty: 'd', len: 0.9, a: [3, 2.5], b: [3, 3.4], n: [-1, 0], src: 'scan', ev: 'arc' };
const candDoor = { kind: 'door', cx: 3, cy: 2.95, len: 0.9, a: [3, 2.5], b: [3, 3.4], ev: 'arc', why: 'ドアの円弧がありますが、開口として数えられていません' };
const room0 = openRuns => ({ shape: 'free', area: 18, perim: 18, h: 2.4, qty: 1, doors: 0, winCount: 0, windows: [], openRuns });
const wallOf = openRuns => roomGeom(room0(openRuns)).wall;

/* ===== openRunsOf：決定的な並び ===== */

test('openRunsOf は面番号の昇順→配列順に並べる', () => {
  const runs = openRunsOf({ open: { 2: [{ ty: 'g', len: 1 }], 0: [{ ty: 'd', len: 0.9 }, { ty: 'g', len: 1.2 }] } });
  assert.deepEqual(runs.map(r => [r.fi, r.len]), [[0, 0.9], [0, 1.2], [2, 1]]);
});

/* ===== effectiveOpen：判断ゼロ不変と却下 ===== */

test('effectiveOpen は判断が無ければ drawing.open そのものを返す（判断ゼロ不変）', () => {
  const d = { open: { 0: [doorRun0], 1: [doorRun1] }, review: {} };
  assert.equal(effectiveOpen(d), d.open);
  assert.equal(effectiveOpen({ open: d.open }), d.open);
  assert.equal(effectiveOpen({ open: null }), null);
});

test('effectiveOpen は指紋で却下されたランだけを除く（ほかの区間のランは残る）', () => {
  const gapRun1 = { ty: 'g', len: 1, a: [4, 0], b: [5, 0], n: [0, -1], src: 'scan', ev: 'gap' };
  const d = { open: { 0: [doorRun0], 1: [doorRun1, gapRun1] }, review: {} };
  d.review = withOpenDecision(d.review, 'run:0', { d: 'reject', at: 1, fp: openFingerprint(doorRun0) });
  const eff = effectiveOpen(d);
  assert.notEqual(eff, d.open);
  /* 内壁の両側のランは同じ区間・同じ指紋なので、1つの開口として両方落ちる */
  assert.deepEqual(eff, { 1: [gapRun1] });
  assert.equal(roomOpenRuns([0], plan, eff).length, 0);
  assert.equal(roomOpenRuns([1], plan, eff).length, 1);
  assert.equal(roomOpenRuns([0], plan, d.open).length, 1);
});

/* 直し：fp の無い却下は控除に使わない（位置キー 'run:<ri>' へのフォールバックは廃止。
 * sw.102 の位置ずれバグで、fp 無しの却下と位置ずれが組み合わさると別のランの控除が
 * 落ちる経路があった。指紋が取れない却下は rvDecide が書かないため、ここには来ない） */
test('effectiveOpen は fp の無い却下ではランを落とさない', () => {
  const d = { open: { 0: [doorRun0], 1: [doorRun1] }, review: { open: { 'run:1': { d: 'reject', at: 1 } } } };
  assert.equal(effectiveOpen(d), d.open);
});

test('effectiveOpen は採用の判断ではランを残し、候補の却下ではランを落とさない', () => {
  const d = { open: { 0: [doorRun0] }, review: {} };
  d.review = withOpenDecision(d.review, 'run:0', { d: 'adopt', at: 1, fp: openFingerprint(doorRun0) });
  assert.equal(effectiveOpen(d), d.open);
  d.review = withOpenDecision(d.review, 'cand:0', { d: 'reject', at: 1, fp: openFingerprint(candDoor) });
  assert.equal(effectiveOpen(d), d.open);
});

/* ===== openFaceEdgesFor・採用ランの出し入れ ===== */

const norm0 = v => (Array.isArray(v) ? v.map(norm0) : (v === 0 ? 0 : v));   // -0 と 0 を同一視する
test('openFaceEdgesFor は内壁の区間で両側の面と外向き法線を返す', () => {
  const edges = openFaceEdgesFor(plan.faces, [3, 2.5], [3, 3.4]);
  assert.equal(edges.length, 2);
  assert.deepEqual(norm0(edges.find(e => e.fi === 0).n), [1, 0]);
  assert.deepEqual(norm0(edges.find(e => e.fi === 1).n), [-1, 0]);
});

test('openFaceEdgesFor は外壁の区間で片側の面だけを返す', () => {
  const edges = openFaceEdgesFor(plan.faces, [0.5, 0], [1.4, 0]);
  assert.equal(edges.length, 1);
  assert.equal(edges[0].fi, 0);
  assert.deepEqual(norm0(edges[0].n), [0, -1]);
});

test('openFaceEdgesFor は辺から 0.12m ずれた区間・重なり8割未満の区間は拾わない（壁厚ぶん 0.11m までは拾う）', () => {
  assert.equal(openFaceEdgesFor(plan.faces, [3.07, 2.5], [3.07, 3.4]).length, 2);
  assert.deepEqual(openFaceEdgesFor(plan.faces, [3.12, 2.5], [3.12, 3.4]), []);
  assert.deepEqual(openFaceEdgesFor(plan.faces, [3, 5.5], [3, 6.4]), []);
});

test('採用でランが両側の面に足され、控除が増える。undo（消す）で元に戻る', () => {
  const d = { open: {}, plan };
  assert.equal(wallOf(roomOpenRuns([0], plan, d.open)), 43.2);   // 採用前は控除なし
  const fis = addAdoptedOpenRun(d, candDoor, 'door');
  assert.deepEqual(fis, [0, 1]);
  assert.equal(d.open[0][0].ty, 'd');
  assert.equal(d.open[0][0].src, 'review');
  assert.deepEqual(norm0(d.open[0][0].n), [1, 0]);
  assert.equal(wallOf(roomOpenRuns([0], plan, d.open)), 41.4);   // 0.9m×2.0m＝1.8㎡ 引く
  const removed = removeAdoptedOpenRun(d, candDoor);
  assert.deepEqual(removed, [0, 1]);
  assert.deepEqual(d.open, {});
  assert.equal(wallOf(roomOpenRuns([0], plan, d.open)), 43.2);
});

test('採用で窓は ty w・切れ目は ty g になる。面が見つからなければランは足さない', () => {
  const d = { open: {}, plan };
  addAdoptedOpenRun(d, candDoor, 'window');
  assert.equal(d.open[0][0].ty, 'w');
  const d3 = { open: {}, plan };
  addAdoptedOpenRun(d3, candDoor, 'gap');
  assert.equal(d3.open[0][0].ty, 'g');
  const d2 = { plan };
  assert.deepEqual(addAdoptedOpenRun(d2, { kind: 'door', len: 0.9, a: [1, 1], b: [1, 1.9] }, 'door'), []);
  assert.equal(d2.open, undefined);
});

test('採用で足したランを消しても、元の読み取りのランは残る', () => {
  const d = { open: { 0: [doorRun0], 1: [doorRun1] }, plan };
  addAdoptedOpenRun(d, candDoor, 'door');
  assert.equal(d.open[0].length, 2);
  removeAdoptedOpenRun(d, candDoor);
  assert.deepEqual(d.open, { 0: [doorRun0], 1: [doorRun1] });
});

/* ===== キュー：開口の候補は質問、控除ランは承認待ちの提案 ===== */

const queueCtx = (over = {}) => ({
  fixtures: [], furn: [], faces: [], opens: [], openRuns: [], fixNames: {}, countableTypes: [], ...over,
});
const furnRow = { j: 0, b: [0, 0, 1, 1], category: 'toilet', score: 0.8, second: null, secondScore: 0, decision: null };

test('キュー：開口の候補は ask 付きの質問行、控除ランは ask なしの確定行（どちらも金額に直結）', () => {
  const q = buildReviewQueue(queueCtx({
    opens: [{ idx: 0, ...candDoor, decision: null, fp: 'c0' }],
    openRuns: [{ fi: 0, ...doorRun0, decision: null, fp: 'r0' }],
  }));
  assert.equal(q.rows.length, 2);
  const open = q.rows[0].item, run = q.rows[1].item;
  assert.equal(open.kind, 'open');
  assert.equal(open.state, 'check');
  assert.equal(open.money, true);
  assert.deepEqual(open.ask, [['door', 'ドア'], ['window', '窓'], ['gap', '切れ目']]);
  assert.equal(run.kind, 'openrun');
  assert.equal(run.state, 'confirmed');
  assert.equal(run.ask, null);
  assert.equal(run.money, true);
  assert.equal(q.counts.questions, 1);
  assert.equal(q.tiers.questions, 1);
  assert.equal(q.tiers.money, 2);   // openrun も money に含まれる
  assert.equal(q.remaining, 2);
});

test('キュー：判断のある開口は done に入る（key は素の idx／ri）', () => {
  const q = buildReviewQueue(queueCtx({
    opens: [{ idx: 0, ...candDoor, decision: { d: 'adopt', t: 'door', at: 1, fp: 'c0' }, fp: 'c0' }],
    openRuns: [{ fi: 0, ...doorRun0, decision: { d: 'reject', at: 1, fp: 'r0' }, fp: 'r0' }],
  }));
  assert.equal(q.rows.length, 0);
  assert.equal(q.done.length, 2);
  assert.deepEqual(q.done.map(x => [x.kind, x.key]), [['open', 0], ['openrun', 0]]);
});

/* ===== 控除の増減：採用・却下・undo の一連 ===== */

test('候補の採用前は控除が増えず、採用で増え、ランの却下で減り、undo で元に戻る', () => {
  const d = { open: { 0: [doorRun0], 1: [doorRun1] }, plan, review: {} };
  const before = wallOf(roomOpenRuns([0], plan, effectiveOpen(d)));
  assert.equal(before, 41.4);
  /* 候補の採用前：候補だけでは控除は増えない */
  assert.equal(roomOpenRuns([0], plan, effectiveOpen(d)).length, 1);
  /* 候補をドアで採用 → ランが足されて控除が増える（別の区間の候補として 1.2m の窓を足す） */
  const cand2 = { kind: 'window', cx: 1.5, cy: 0, len: 1.2, a: [0.9, 0], b: [2.1, 0], ev: 'pair', why: '' };
  addAdoptedOpenRun(d, cand2, 'window');
  const adopted = wallOf(roomOpenRuns([0], plan, effectiveOpen(d)));
  assert.equal(adopted, 39.96);   // 窓は幅×既定の窓高（1.2m×1.2m。2026-12-17）
  /* 採用したランを undo（消す）→ 元に戻る */
  removeAdoptedOpenRun(d, cand2);
  assert.equal(wallOf(roomOpenRuns([0], plan, effectiveOpen(d))), 41.4);
  /* 元のドアランを却下 → 控除が減る */
  d.review = withOpenDecision(d.review, 'run:0', { d: 'reject', at: 1, fp: openFingerprint(doorRun0) });
  assert.equal(wallOf(roomOpenRuns([0], plan, effectiveOpen(d))), 43.2);
  /* undo（判断を消す）→ 元に戻る */
  d.review = withOpenDecision(d.review, 'run:0', null);
  assert.equal(effectiveOpen(d), d.open);
  assert.equal(wallOf(roomOpenRuns([0], plan, effectiveOpen(d))), 41.4);
});

/* ===== 位置ずれバグの直し（sw.102 §3-6 所見1）：却下→採用で判断がずれない ===== */

test('位置ずれの直し：却下→採用の後も、却下は正しいランに付き続け、新しいランは未判断。取り消しで正しいランの控除が戻る（shift_probe.mjs と同じ手順）', () => {
  const rect3 = (i, x0, y0, x1, y1) => ({ i, poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
  const plan3 = { faces: [rect3(0, 0, 0, 3, 6), rect3(1, 3, 0, 6, 6), rect3(2, 6, 0, 9, 6)] };
  const runA = { ty: 'd', len: 0.9, a: [3, 2.5], b: [3, 3.4], n: [1, 0], src: 'scan', ev: 'arc' };
  const runB = { ty: 'd', len: 0.9, a: [6, 2.5], b: [6, 3.4], n: [1, 0], src: 'scan', ev: 'arc' };
  const runC = { ty: 'g', len: 1.2, a: [6, 4.5], b: [6, 5.7], n: [1, 0], src: 'scan', ev: 'gap' };
  const fpB = openFingerprint(runB);
  const d = { open: { 0: [runA], 1: [runB, runC] }, plan: plan3, review: {} };
  /* reviewCtx の新しい見方：ランの判断は指紋形のキーで引く */
  const ctxDec = r => { const fp = openFingerprint(r); return fp ? openDecision(d.review, 'run:' + fp) : null; };
  /* (1) runB を却下する（書き込みキーは指紋形。rvDecide のラン側と同じ形） */
  d.review = withOpenDecision(d.review, 'run:' + fpB, { d: 'reject', at: 1, fp: fpB });
  assert.deepEqual(Object.keys(d.review.open), ['run:' + fpB]);
  /* (2) 面0の区間で候補をドアとして採用する → 面0・面1の両側にランが足される */
  addAdoptedOpenRun(d, { kind: 'door', cx: 1.5, cy: 0, len: 1.2, a: [0.9, 0], b: [2.1, 0], ev: 'pair', why: '' }, 'door');
  const after = openRunsOf(d);
  assert.equal(after.length, 4);
  /* (3) 却下は runB に付いたまま、新しく足されたランは未判断。却下は1件だけ */
  const decs = after.map(ctxDec);
  assert.equal(decs.filter(x => x && x.d === 'reject').length, 1);
  const iB = after.findIndex(r => r.fi === 1 && r.len === 0.9 && r.src === 'scan');
  assert.equal(decs[iB].d, 'reject');
  const iNew = after.findIndex(r => r.src === 'review');
  assert.equal(decs[iNew], null);
  /* 控除そのものも正しい：runB は落ち、新しいランは入っている */
  const effRuns = openRunsOf({ open: effectiveOpen(d) });
  assert(!effRuns.some(r => r.fi === 1 && r.len === 0.9 && r.src === 'scan'));
  assert(effRuns.some(r => r.src === 'review' && r.len === 1.2));
  /* (4) 取り消し：runB の現在の ri から指紋で判断を消すと、runB の控除が戻る
   * （rvDecide の openrun の undo と同じ見方） */
  const r = openRunsOf(d)[iB];
  d.review = withOpenDecision(d.review, 'run:' + openFingerprint(r), null);
  assert.equal(effectiveOpen(d), d.open);
  assert(openRunsOf({ open: effectiveOpen(d) }).some(x => x.fi === 1 && x.len === 0.9 && x.src === 'scan'));
});

test('引き継ぎ：旧来の位置キーと指紋キーのどちらの入力も受け付け、出力は指紋形', () => {
  const fp = openFingerprint(doorRun0);
  /* 旧来の位置キー 'run:0'（fp 無しの記録）→ 出力は指紋形で、fp が正規化される */
  const posKey = withOpenDecision(emptyReview(), 'run:0', { d: 'reject', at: 1 });
  const carriedPos = carryOpenDecisions(posKey, [doorRun0], [], [{ ...doorRun0 }], []);
  assert.deepEqual(Object.keys(carriedPos.open), ['run:' + fp]);
  assert.deepEqual(carriedPos.open['run:' + fp], { d: 'reject', at: 1, fp });
  /* 指紋キー 'run:<指紋>' の入力 → そのまま指紋形で出る */
  const fpKey = withOpenDecision(emptyReview(), 'run:' + fp, { d: 'reject', at: 1, fp });
  const carriedFp = carryOpenDecisions(fpKey, [doorRun0], [], [{ ...doorRun0 }], []);
  assert.deepEqual(Object.keys(carriedFp.open), ['run:' + fp]);
  assert.deepEqual(carriedFp.open['run:' + fp], { d: 'reject', at: 1, fp });
  /* 指紋が取れないランは引き継がない */
  const noFp = carryOpenDecisions(posKey, [{ ty: 'd' }], [], [{ ...doorRun0 }], []);
  assert.deepEqual(noFp.open, {});
});

/* ===== 引き継ぎ：完全一致の規律 ===== */

test('引き継ぎ：指紋が完全一致したランと候補だけが移る（ラン側のキーは指紋形、候補側は新しい添字。直し）', () => {
  const oldReview = { open: {
    'run:0': { d: 'reject', at: 1, fp: openFingerprint(doorRun0) },
    'cand:0': { d: 'adopt', t: 'door', at: 1, fp: openFingerprint(candDoor) },
  } };
  const carried = carryOpenDecisions(oldReview, [doorRun0], [candDoor], [{ ...doorRun0 }], [{ ...candDoor }]);
  assert.deepEqual(Object.keys(carried.open).sort(), ['cand:0', 'run:' + openFingerprint(doorRun0)]);
  assert.equal(carried.open['run:' + openFingerprint(doorRun0)].d, 'reject');
  assert.equal(carried.open['cand:0'].t, 'door');
});

test('引き継ぎ：新しい側で同じ指紋が2件ある物・幅が変わった物は移らない', () => {
  const oldReview = { open: {
    'run:0': { d: 'reject', at: 1, fp: openFingerprint(doorRun0) },
    'cand:0': { d: 'adopt', t: 'door', at: 1, fp: openFingerprint(candDoor) },
  } };
  const dup = carryOpenDecisions(oldReview, [doorRun0], [candDoor], [{ ...doorRun0 }, { ...doorRun0 }], [{ ...candDoor }]);
  assert.deepEqual(dup.open, { 'cand:0': { d: 'adopt', t: 'door', at: 1, fp: openFingerprint(candDoor) } });
  const moved = { ...candDoor, len: 1.0, b: [3, 3.5] };
  const changed = carryOpenDecisions(oldReview, [doorRun0], [candDoor], [{ ...doorRun0 }], [moved]);
  assert.deepEqual(Object.keys(changed.open), ['run:' + openFingerprint(doorRun0)]);   // 直し：ラン側の出力キーは指紋形
});

/* ===== reviewBlock の区画分け ===== */

test('reviewBlock：質問が先に「？」付きで出て、承認待ちの行と件数が出る（openrun は数えない）', () => {
  const q = buildReviewQueue(queueCtx({
    furn: [furnRow],
    opens: [{ idx: 0, ...candDoor, decision: null, fp: 'c0' }],
    openRuns: [{ fi: 0, ...doorRun0, decision: null, fp: 'r0' }],
  }));
  const html = makeBlock(q);
  assert.match(html, /質問/);
  assert.match(html, /？/);
  assert.match(html, /承認待ちの提案/);
  assert.match(html, /承認待ち 2件（金額に含めていません）/);   // 家具の候補1＋開口の候補1。控除ランは数えない
  assert.match(html, /金額に直結する確認/);   // 控除ランは従来の区画に残る
  assert.match(html, /開口の候補 ドア 幅 0\.9m/);
  assert.match(html, /開口の控除 幅 0\.9m/);
  assert.equal((html.match(/開口の候補 ドア 幅 0\.9m/g) || []).length, 1);   // 質問の区画だけ（重複なし）
  assert.doesNotMatch(html, /data-opencand/);   // 旧 openCandRowsHtml の描画は無い
  assert.doesNotMatch(html, /出さなかった物/);
});

test('reviewBlock：承認待ちが0件の時は件数の行を出さない。質問だけの時は件数の行だけ出す', () => {
  const onlyRun = buildReviewQueue(queueCtx({ openRuns: [{ fi: 0, ...doorRun0, decision: null, fp: 'r0' }] }));
  const htmlRun = makeBlock(onlyRun);
  assert.doesNotMatch(htmlRun, /承認待ち/);
  assert.match(htmlRun, /金額に直結する確認/);
  const onlyQ = buildReviewQueue(queueCtx({ opens: [{ idx: 0, ...candDoor, decision: null, fp: 'c0' }] }));
  const htmlQ = makeBlock(onlyQ);
  assert.match(htmlQ, /質問/);
  assert.match(htmlQ, /承認待ち 1件（金額に含めていません）/);
  assert.doesNotMatch(htmlQ, /承認待ちの提案/);
});

test('reviewBlock：開口の行に「ほかの種類」「種類を変える」は出ない', () => {
  const q = buildReviewQueue(queueCtx({
    opens: [{ idx: 0, ...candDoor, decision: null, fp: 'c0' }],
    openRuns: [{ fi: 0, ...doorRun0, decision: null, fp: 'r0' }],
  }));
  const html = makeBlock(q);
  assert.doesNotMatch(html, /ほかの種類/);
  assert.doesNotMatch(html, /種類を変える/);
  assert.match(html, /ドア<\/button>/);
  assert.match(html, /窓<\/button>/);
  assert.match(html, /切れ目<\/button>/);
});

test('reviewBlock：出さなかった物は件数だけ出す。0件の時は何も出さない', () => {
  const q = buildReviewQueue(queueCtx({
    faces: [{ i: 5, supp: true, judge: 'unknown', why: [], area: 1, name: '', decision: null, off: false, inRoom: false }],
  }));
  assert.equal(q.counts.dropped, 1);
  assert.equal(q.rows.length, 0);
  const html = makeBlock(q);
  assert.match(html, /出さなかった物 1件/);
  const q0 = buildReviewQueue(queueCtx({}));
  assert.equal(makeBlock(q0), '');
  const q1 = buildReviewQueue(queueCtx({ openRuns: [{ fi: 0, ...doorRun0, decision: null, fp: 'r0' }] }));
  assert.doesNotMatch(makeBlock(q1), /出さなかった物/);
});

test('reviewBlock：判断済みの開口は done に出て、取り消しボタンは kind open／openrun', () => {
  const q = buildReviewQueue(queueCtx({
    opens: [{ idx: 0, ...candDoor, decision: { d: 'adopt', t: 'door', at: 1, fp: 'c0' }, fp: 'c0' }],
    openRuns: [{ fi: 0, ...doorRun0, decision: { d: 'reject', at: 1, fp: 'r0' }, fp: 'r0' }],
  }));
  const html = makeBlock(q);
  assert.match(html, /採用：開口の候補 ドア 幅 0\.9m/);
  assert.match(html, /却下：開口の控除 幅 0\.9m/);
  assert.match(html, /data-rv-act="undo" data-rv-kind="open" data-rv-key="0"/);
  assert.match(html, /data-rv-act="undo" data-rv-kind="openrun" data-rv-key="0"/);
});

test('reviewBlock：判断ゼロで、行の顔ぶれは従来と同じ（旧 reviewBlock との比較）', () => {
  const face = { i: 0, supp: false, judge: 'unknown', why: [], area: 10, name: '', decision: null, off: false, inRoom: false };
  const q = buildReviewQueue(queueCtx({
    furn: [furnRow],
    faces: [face],
    openRuns: [{ fi: 0, ...doorRun0, decision: null, fp: 'r0' }],
  }));
  const headings = new Set(['質問', '承認待ちの提案', '金額に直結する確認', '区画の確認']);
  const titles = h => [...h.matchAll(/<b>([^<]+)<\/b>/g)].map(m => m[1]).filter(t => !headings.has(t)).sort();
  const now = makeBlock(q), old = makeOldBlock(q);
  assert.deepEqual(titles(now), titles(old));   // 行そのものは増えも減りもしない
  assert.deepEqual(titles(now), ['区画 0', '家具の中の候補 toilet', '開口の控除 幅 0.9m']);
  assert.match(now, /承認待ちの提案/);   // 新しい区画分けだけが違う
  assert.doesNotMatch(old, /承認待ちの提案/);
});

/* ===== まとめて採用（typeT 無し）の種類の既定：検出した種類で控除を足す =====
 * 不整合：live の rvDecide は typeT 無しだと判断だけ記録してランを足さず（壁面積は
 * 引かれない）のに、読み直しの引き継ぎは rec.t=undefined で 'g' としてランを足す
 * （壁面積が引かれる）。同じ判断で live 43.2㎡と読み直し後 41.04㎡が違う。
 * 直し：live・引き継ぎの両方で、種類が無ければ候補の検出した種類（c.kind）を既定に
 * する。'overlay' は ask と同じく 'gap' に倒す。rvDecide は project.js 内の
 * クロージャのため、この節だけで抜き出して使う（抜き出しは遅延させ、修正前の木では
 * この節のテストだけが失敗する）。 */

let _rvDecideFn = null, _openAdoptTypeFn = null;
const getOpenAdoptType = () => {
  if (!_openAdoptTypeFn) _openAdoptTypeFn = new Function(extract(/function openAdoptType\(typeT, c\) \{[\s\S]*?\n\}/, 'openAdoptType') + '; return openAdoptType;')();
  return _openAdoptTypeFn;
};
const buildRvDecide = (p, afterFx) => {
  if (!_rvDecideFn) {
    const rvSrc = extract(/const rvDecide = \(kind, keys, act, typeT\) => \{[\s\S]*?\n  \};/, 'rvDecide');
    _rvDecideFn = new Function('p', 'typeFixMap', 'symList', 'shownFixType', 'CATEGORY_TYPE', 'furnFingerprint',
      'withOpenDecision', 'openDecision', 'openFingerprint', 'addAdoptedOpenRun', 'removeAdoptedOpenRun',
      'openRunsOf', 'effectiveOpen', 'roomOpenRuns', 'rvAfterFx', 'judgeFacesOf', 'faceDecision', 'withFaceDecision',
      'promoteSuppFace', 'resetUndo', 'sel', 'supSel', 'makeRooms', 'touch', 'draw', 'openAdoptType',
      rvSrc + '; return rvDecide;');
  }
  return _rvDecideFn(p, undefined, undefined, undefined, undefined, undefined,
    withOpenDecision, openDecision, openFingerprint, addAdoptedOpenRun, removeAdoptedOpenRun,
    openRunsOf, effectiveOpen, roomOpenRuns, afterFx, undefined, undefined, undefined,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, getOpenAdoptType());
};
/* 引き継ぎの足し直し（production の行と同じ式：種類が無ければ候補の検出した種類） */
const reAddCarried = (d2, carried) => {
  const f = getOpenAdoptType();
  Object.entries(carried.open).forEach(([k, r]) => {
    if (r && r.d === 'adopt' && k.startsWith('cand:')) { const c = d2.openCand[+k.slice(5)]; if (c) addAdoptedOpenRun(d2, c, f(r.t, c)); } });
};
const candOverlay = { kind: 'overlay', cx: 3, cy: 2.95, len: 0.9, a: [3, 2.5], b: [3, 3.4], ev: 'overlap', why: '壁の切れ目の両側に平行線があります' };

test('openAdoptType：種類が無ければ候補の検出した種類、overlay は gap、指定があれば指定が勝つ', () => {
  const f = getOpenAdoptType();
  assert.equal(f(undefined, { kind: 'door' }), 'door');
  assert.equal(f(undefined, { kind: 'window' }), 'window');
  assert.equal(f(undefined, { kind: 'gap' }), 'gap');
  assert.equal(f(undefined, { kind: 'overlay' }), 'gap');
  assert.equal(f('window', { kind: 'door' }), 'window');
  assert.equal(f('door', { kind: 'overlay' }), 'door');
  assert.equal(f(undefined, null), undefined);
  assert.equal(f(undefined, {}), undefined);
});

test('まとめて採用（typeT 無し）：採用直後に検出した種類（ドア）で控除ランが足される。取り消しで元に戻る', () => {
  const d = { open: {}, plan, openCand: [{ ...candDoor }], review: {} };
  let fxCalls = 0;
  const decide = buildRvDecide({ drawing: d, rooms: [] }, () => { fxCalls++; });
  assert.equal(wallOf(roomOpenRuns([0], plan, effectiveOpen(d))), 43.2);
  decide('open', [0], 'adopt');   // typeT 無し＝「まとめて採用」
  const rec = openDecision(d.review, 'cand:0');
  assert.equal(rec.d, 'adopt');
  assert.equal(rec.t, undefined);   // 判断の記録は従来どおり t 無し
  assert.equal(d.open[0].length, 1);
  assert.equal(d.open[0][0].ty, 'd');
  assert.equal(d.open[0][0].src, 'review');
  assert.equal(d.open[1].length, 1);
  assert.equal(d.open[1][0].ty, 'd');
  assert.equal(wallOf(roomOpenRuns([0], plan, effectiveOpen(d))), 41.4);   // 0.9m×2.0m＝1.8㎡ 引く
  assert.equal(fxCalls, 1);
  decide('open', [0], 'undo');
  assert.deepEqual(d.open, {});
  assert.equal(openDecision(d.review, 'cand:0'), null);
  assert.equal(wallOf(roomOpenRuns([0], plan, effectiveOpen(d))), 43.2);
});

test('まとめて採用の後、読み直しの引き継ぎでも同じラン・同じ控除（live と一致）', () => {
  const d = { open: {}, plan, openCand: [{ ...candDoor }], review: {} };
  buildRvDecide({ drawing: d, rooms: [] }, () => {})('open', [0], 'adopt');
  const liveRuns = openRunsOf(d);
  const liveWall = wallOf(roomOpenRuns([0], plan, effectiveOpen(d)));
  assert.equal(liveWall, 41.4);
  /* 読み直し：新しい木で同じ候補が検出されたとする */
  const d2 = { open: {}, plan, openCand: [{ ...candDoor }] };
  const carried = carryOpenDecisions(d.review, openRunsOf(d), [{ ...candDoor }], openRunsOf(d2), d2.openCand);
  assert.equal(carried.open['cand:0'].d, 'adopt');
  assert.equal(carried.open['cand:0'].t, undefined);
  reAddCarried(d2, carried);
  const carriedRuns = openRunsOf(d2);
  assert.deepEqual(carriedRuns.map(r => [r.fi, r.ty, r.len, r.src]), liveRuns.map(r => [r.fi, r.ty, r.len, r.src]));
  assert.equal(wallOf(roomOpenRuns([0], plan, effectiveOpen({ open: d2.open, review: { open: carried.open } }))), liveWall);
});

test('まとめて採用（typeT 無し）：overlay の候補は gap に倒して控除ランを足す。引き継ぎも同じ', () => {
  const d = { open: {}, plan, openCand: [{ ...candOverlay }], review: {} };
  buildRvDecide({ drawing: d, rooms: [] }, () => {})('open', [0], 'adopt');
  assert.equal(d.open[0][0].ty, 'g');
  assert.equal(d.open[1][0].ty, 'g');
  const liveWall = wallOf(roomOpenRuns([0], plan, effectiveOpen(d)));
  assert.equal(liveWall, 41.04);   // 0.9m×2.4m（切れ目・全高）
  const d2 = { open: {}, plan, openCand: [{ ...candOverlay }] };
  const carried = carryOpenDecisions(d.review, openRunsOf(d), [{ ...candOverlay }], openRunsOf(d2), d2.openCand);
  reAddCarried(d2, carried);
  assert.equal(d2.open[0][0].ty, 'g');
  assert.equal(wallOf(roomOpenRuns([0], plan, effectiveOpen({ open: d2.open, review: { open: carried.open } }))), liveWall);
});

test('種類を指定した採用（ask ボタン）は指定が勝つ（候補の検出した種類は使わない）', () => {
  const d = { open: {}, plan, openCand: [{ ...candDoor }], review: {} };
  buildRvDecide({ drawing: d, rooms: [] }, () => {})('open', [0], 'adopt', 'window');
  assert.equal(openDecision(d.review, 'cand:0').t, 'window');
  assert.equal(d.open[0][0].ty, 'w');
  assert.equal(wallOf(roomOpenRuns([0], plan, effectiveOpen(d))), 42.12);   // 0.9m×1.2m（窓・既定の窓高）
});
