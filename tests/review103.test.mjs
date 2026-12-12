/* 仕上げタグ別の床面積の配線（sw.103・js/project.js・js/roomfin.js）のテスト。
 * 実行：node --test tests/review103.test.mjs
 * project.js・roomfin.js は Node に直接 import するとハングするため、tests/review102.test.mjs と
 * 同じく、対象の関数ソースを抜き出して eval する方式。キュー本体（js/review.js）と
 * 集計（js/finishtag.js）・roomGeom（js/calc.js）は直接 import する。
 * 変更前の木：~/workspace/kaku/work/opentakeoff4_2026-12-12/before_js（sw.102 の状態）。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildReviewQueue, emptyReview, withFinDecision, finDecision } from '../js/review.js';
import { proposeTableTags, summarizeFinishTags, finishTagListHtml } from '../js/finishtag.js';
import { roomGeom } from '../js/calc.js';
import { slotMatches, slotLineBasis } from '../js/finslot.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '../js/project.js'), 'utf8');
const roomfinSrc = readFileSync(join(here, '../js/roomfin.js'), 'utf8');
const extract = (re, name, from = src) => { const m = from.match(re); assert(m, name + ' の原文が見つからない'); return m[0]; };

/* ===== finDecideWrite（抜き出し） ===== */

const finDecideWrite = new Function('withFinDecision',
  extract(/function finDecideWrite\(review, name, act, now\) \{[\s\S]*?\n\}/, 'finDecideWrite') + '; return finDecideWrite;')(withFinDecision);

test('finDecideWrite：承認はタグ名を t にも記録する。却下・取り消し・不明な act', () => {
  const r1 = finDecideWrite(emptyReview(), 'フローリング', 'adopt', 100);
  assert.deepEqual(finDecision(r1, 'フローリング'), { d: 'adopt', t: 'フローリング', at: 100 });
  const r2 = finDecideWrite(r1, 'フローリング', 'reject', 200);
  assert.deepEqual(finDecision(r2, 'フローリング'), { d: 'reject', at: 200 });
  const r3 = finDecideWrite(r2, 'フローリング', 'undo', 300);
  assert.equal(finDecision(r3, 'フローリング'), null);
  /* 不明な act は何もしない（元の review をそのまま返す） */
  assert.equal(finDecideWrite(r1, 'フローリング', 'zzz', 400), r1);
  /* 元の review は書き換えない */
  assert.equal(finDecision(emptyReview(), 'フローリング'), null);
});

/* ===== applyFin（抜き出し。床の仕上げで room.finishTag が付く） ===== */

const SLOTS = new Function(extract(/export const SLOTS = \[[\s\S]*?\n\];/, 'SLOTS', roomfinSrc).replace('export const SLOTS', 'const SLOTS') + '; return SLOTS;')();
const inSlot = (l, s) => slotMatches(l, s);
const hasRoom = (l, id) => l.basis.rooms === 'all' || (Array.isArray(l.basis.rooms) && l.basis.rooms.includes(id));
const applyFin = new Function('SLOTS', 'inSlot', 'hasRoom', 'masterItems', 'uid', 'lineCodeFor', 'lineCodeIs', 'slotLineBasis',
  extract(/export function applyFin\(p, rooms, fin, codes, tints\) \{[\s\S]*?\n\}/, 'applyFin', roomfinSrc).replace('export function applyFin', 'function applyFin') + '; return applyFin;')
  (SLOTS, inSlot, hasRoom,
    () => [{ id: 'fl1', name: 'フローリング', spec: '', unit: '㎡', kind: 'mat', price: 1000, cat: 'floor', measure: 'floor' }, { id: 'fl2', name: '長尺シート', spec: '', unit: '㎡', kind: 'mat', price: 2000, cat: 'floor', measure: 'floor' }],
    (pre) => pre + '1',
    () => '', () => true, slotLineBasis);

const mkProject = () => ({ rooms: [{ id: 'r1', name: '事務室' }, { id: 'r2', name: '便所' }], lines: [] });

test('applyFin：床の仕上げを選ぶと、その部屋に人のタグが付く（名前は品目の名前）', () => {
  const p = mkProject();
  applyFin(p, ['r1'], { fF: 'fl1' }, {}, {});
  assert.deepEqual(p.rooms[0].finishTag, { name: 'フローリング', src: 'human', state: 'confirmed' });
  assert.equal(p.rooms[1].finishTag, undefined);
  /* 選んでいない部屋のタグは触らない。違う品目に変えるとタグも変わる */
  applyFin(p, ['r1', 'r2'], { fF: 'fl2' }, {}, {});
  assert.deepEqual(p.rooms[0].finishTag, { name: '長尺シート', src: 'human', state: 'confirmed' });
  assert.deepEqual(p.rooms[1].finishTag, { name: '長尺シート', src: 'human', state: 'confirmed' });
});

test('applyFin：床の仕上げを外すと人のタグも外れる。床以外だけの変更ではタグは残る', () => {
  const p = mkProject();
  applyFin(p, ['r1'], { fF: 'fl1' }, {}, {});
  assert.equal(p.rooms[0].finishTag.name, 'フローリング');
  applyFin(p, ['r1'], { fF: '' }, {}, {});
  assert.equal(p.rooms[0].finishTag, undefined);
  /* 床以外（壁の仕上げだけ）の変更では、タグは付かない・消えない */
  applyFin(p, ['r1'], { fF: 'fl1', wF: 'fl2' }, {}, {});
  applyFin(p, ['r1'], { fF: 'fl1' }, {}, {});
  assert.equal(p.rooms[0].finishTag.name, 'フローリング');
});

test('applyFin：存在しない部屋 id は無視する。品目が無ければタグは付けない', () => {
  const p = mkProject();
  applyFin(p, ['nope'], { fF: 'fl1' }, {}, {});
  assert.equal(p.rooms[0].finishTag, undefined);
  assert.equal(p.rooms[1].finishTag, undefined);
  applyFin(p, ['r1'], { fF: 'missing-item' }, {}, {});
  assert.equal(p.rooms[0].finishTag, undefined);
});

/* ===== buildReviewQueue：仕上げタグの提案 ===== */

const baseCtx = () => ({ fixtures: [], furn: [], faces: [], opens: [], openRuns: [], fin: [], finUnmatched: [], fixNames: {}, countableTypes: [] });
const finItem = (tagName, roomName, decision) => ({ tagName, roomId: 'r1', roomName, src: 'table', state: 'near', why: `仕上表の行に「${roomName}」と「${tagName}」があります`, key: tagName, b: [0, 0, 3, 6], ...(decision ? { decision } : {}) });

test('buildReviewQueue：仕上げタグの提案は未判断の行になり、金額に直結する件数には入らない', () => {
  const ctx = baseCtx();
  ctx.fin = [finItem('フローリング', '男子トイレ'), finItem('長尺シート', '女子トイレ')];
  const q = buildReviewQueue(ctx);
  assert.equal(q.remaining, 2);
  assert.equal(q.tiers.money, 0);
  assert.equal(q.counts.fin, 2);
  const rows = q.rows.filter(r => r.type === 'item').map(r => r.item);
  assert.deepEqual(rows.map(r => [r.kind, r.key, r.state, r.money]), [['fin', 'フローリング', 'near', false], ['fin', '長尺シート', 'near', false]]);
  assert.match(rows[0].counter, /承認されるまで、仕上げ別の床面積の合計には入りません/);
});

test('buildReviewQueue：同じタグ名の判断済みは1つにまとまる（done の重複なし）', () => {
  const ctx = baseCtx();
  const dec = { d: 'adopt', t: 'フローリング', at: 1 };
  ctx.fin = [finItem('フローリング', '男子トイレ', dec), finItem('フローリング', '女子トイレ', dec)];
  const q = buildReviewQueue(ctx);
  assert.equal(q.remaining, 0);
  assert.equal(q.done.length, 1);
  assert.deepEqual([q.done[0].kind, q.done[0].key], ['fin', 'フローリング']);
});

test('buildReviewQueue：finUnmatched はキューにそのまま渡る（reviewBlock の注記用）', () => {
  const ctx = baseCtx();
  ctx.finUnmatched = [{ text: '床壁 グレー色', why: '行に部屋の名前が無いため', legendIdx: 5, table: [0, 0, 1, 1] }];
  const q = buildReviewQueue(ctx);
  assert.equal(q.finUnmatched.length, 1);
  assert.equal(q.finUnmatched[0].legendIdx, 5);
  assert.equal(q.remaining, 0);
});

/* ===== reviewBlock（抜き出し）：新旧比較と仕上げタグの行 ===== */

const blockSrc = extract(/function reviewBlock\(p\) \{[\s\S]*?\n\}/, 'reviewBlock');
const makeBlock = queue => {
  const fn = new Function('reviewQueueOf', 'scaleCheck', 'scaleRowHtml', 'hangCheckRowsHtml', 'elecRowsHtml', 'legendRowsHtml', 'coverageRowsHtml', 'groupDiagRowsHtml', 'esc', 'rvOpenSigs',
    blockSrc + '; return reviewBlock;');
  const blank = () => '';
  return fn(() => queue, () => ({ state: 'ok' }), blank, blank, blank, blank, blank, blank, esc, new Set())({ drawing: { plan: {} } });
};
const oldSrc = readFileSync(join(here, '../../../kaku/work/opentakeoff4_2026-12-12/before_js/project.js'), 'utf8');
const oldBlockSrc = extract(/function reviewBlock\(p\) \{[\s\S]*?\n\}/, '旧 reviewBlock', oldSrc);
const makeOldBlock = queue => {
  const fn = new Function('reviewQueueOf', 'scaleCheck', 'scaleRowHtml', 'hangCheckRowsHtml', 'elecRowsHtml', 'legendRowsHtml', 'coverageRowsHtml', 'groupDiagRowsHtml', 'esc', 'rvOpenSigs',
    oldBlockSrc + '; return reviewBlock;');
  const blank = () => '';
  return fn(() => queue, () => ({ state: 'ok' }), blank, blank, blank, blank, blank, blank, esc, new Set())({ drawing: { plan: {} } });
};
const queueOf = (fin, finUnmatched) => buildReviewQueue({ ...baseCtx(), fin, finUnmatched });

test('reviewBlock：仕上げタグが無いキューは、変更前と1字も変わらない（判断ゼロ不変）', () => {
  const q = queueOf([], []);
  assert.equal(makeBlock(q), makeOldBlock(q));
});

test('reviewBlock：仕上げタグの提案は「承認待ちの提案」に出て、承認・却下のボタンが付く（種類を変えるは無い）', () => {
  const q = queueOf([finItem('フローリング', '男子トイレ')], []);
  const html = makeBlock(q);
  assert.match(html, /承認待ちの提案/);
  assert.match(html, /仕上げの提案「フローリング」（男子トイレ）/);
  assert.match(html, /承認待ち 1件（金額に含めていません）/);
  assert.match(html, /data-rv-act="adopt" data-rv-kind="fin" data-rv-key="フローリング">承認/);
  assert.match(html, /data-rv-act="reject" data-rv-kind="fin" data-rv-key="フローリング">却下/);
  assert.doesNotMatch(html, /種類を変える/);
  /* 金額に直結の件数には入らない（仕上げタグの承認は金額を動かさない） */
  assert.doesNotMatch(html, /金額に直結/);
});

test('reviewBlock：結び付けられなかった仕上表の行は、注記の行で出る（表の場所へ飛ぶボタン付き）', () => {
  const q = queueOf([], [{ text: '床壁 グレー色', why: '行に部屋の名前が無いため、どの部屋の仕上げか決められませんでした', legendIdx: 5, table: [0, 0, 1, 1] }]);
  const html = makeBlock(q);
  assert.match(html, /仕上表の行 1件が読めましたが、部屋に結び付けられませんでした/);
  assert.match(html, /data-legendlink="5"/);
  assert.match(html, /行に部屋の名前が無いため/);
});

test('reviewBlock：結び付けられなかった行が無ければ、注記の行は出ない', () => {
  const q = queueOf([finItem('フローリング', '男子トイレ')], []);
  assert.doesNotMatch(makeBlock(q), /仕上表の行 .*件が読めましたが/);
});

/* ===== effectiveFinishTag（抜き出し。行からタグを付ける） ===== */

const currentFinStub = (p, roomId) => {
  const l = (p.lines || []).find(l => l.basis && l.basis.measure === 'floor' && l.cat === 'floor' && (l.basis.rooms === 'all' || (Array.isArray(l.basis.rooms) && l.basis.rooms.includes(roomId))));
  return { fF: l ? (l.itemId || '') : '' };
};
const masterStub = () => [{ id: 'fl1', name: 'フローリング' }, { id: 'fl2', name: '長尺シート' }];
const floorLine = (itemId, roomIds) => ({ itemId, basis: { measure: 'floor', rooms: roomIds }, cat: 'floor' });
const effectiveFinishTag = new Function('currentFin', 'masterItems',
  extract(/function effectiveFinishTag\(p, room\) \{[\s\S]*?\n\}/, 'effectiveFinishTag') + '; return effectiveFinishTag;')(currentFinStub, masterStub);

test('effectiveFinishTag：仕上げの行があれば、その品目の名前がタグになる（sw.103より前の仕上げも拾う）', () => {
  const p = { lines: [floorLine('fl1', ['r1'])] };
  assert.deepEqual(effectiveFinishTag(p, { id: 'r1' }), { name: 'フローリング', src: 'human', state: 'confirmed' });
  /* 行が無ければタグは無い（room.finishTag が残っていても、行が無ければ仕上げは外れた物と見る） */
  assert.equal(effectiveFinishTag({ lines: [] }, { id: 'r1', finishTag: { name: 'フローリング', src: 'human', state: 'confirmed' } }), null);
  assert.equal(effectiveFinishTag({ lines: [floorLine('fl1', ['r2'])] }, { id: 'r1' }), null);
  assert.equal(effectiveFinishTag({ lines: [] }, null), null);
});

test('effectiveFinishTag：品目がマスターに無くなった時は、部屋に覚えてあるタグの名前を使う。無ければタグ無し', () => {
  const p = { lines: [floorLine('gone-item', ['r1'])] };
  assert.deepEqual(effectiveFinishTag(p, { id: 'r1', finishTag: { name: '昔のフローリング', src: 'human', state: 'confirmed' } }), { name: '昔のフローリング', src: 'human', state: 'confirmed' });
  assert.equal(effectiveFinishTag(p, { id: 'r1' }), null);
});

/* ===== finProposalsOf（抜き出し） ===== */

const finProposalsOf = new Function('proposeTableTags', 'finDecision', 'effectiveFinishTag',
  extract(/function finProposalsOf\(p\) \{[\s\S]*?\n\}/, 'finProposalsOf') + '; return finProposalsOf;')(proposeTableTags, finDecision, effectiveFinishTag);

const rectFace = (i, x0, y0, x1, y1) => ({ i, poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
const mkP = () => ({
  rooms: [{ id: 'r1', name: '男子トイレ', faces: [0] }, { id: 'r2', name: '女子トイレ', faces: [1] }],
  lines: [],
  drawing: {
    plan: { faces: [rectFace(0, 0, 0, 3, 6), rectFace(1, 3, 0, 6, 6)] },
    legendLinks: { rows: [{ text: '男子トイレ フローリング', kind: 'spec', table: [0, 0, 1, 1] }, { text: '床壁 グレー色', kind: 'spec', table: [0, 0, 1, 1] }] },
    review: emptyReview(),
  },
});

test('finProposalsOf：表の行から部屋への提案を作り、部屋の外形の箱を付ける', () => {
  const { fin, unmatched } = finProposalsOf(mkP());
  assert.equal(fin.length, 1);
  assert.equal(fin[0].tagName, 'フローリング');
  assert.equal(fin[0].roomName, '男子トイレ');
  assert.equal(fin[0].key, 'フローリング');
  assert.deepEqual(fin[0].b, [0, 0, 3, 6]);
  assert.equal(fin[0].decision, null);
  assert.equal(unmatched.length, 1);
  assert.equal(unmatched[0].legendIdx, 1);
});

test('finProposalsOf：人のタグがある部屋の提案は出さない（人の選択が勝つ）。承認済みの提案は decision が付く', () => {
  const p = mkP();
  p.lines = [floorLine('fl2', ['r1'])];
  p.rooms[0].finishTag = { name: '長尺シート', src: 'human', state: 'confirmed' };
  assert.deepEqual(finProposalsOf(p).fin, []);
  const p2 = mkP();
  p2.drawing.review = withFinDecision(emptyReview(), 'フローリング', { d: 'adopt', t: 'フローリング', at: 1 });
  const f2 = finProposalsOf(p2).fin;
  assert.equal(f2.length, 1);
  assert.deepEqual(f2[0].decision, { d: 'adopt', t: 'フローリング', at: 1 });
  /* 図面が無ければ空（手で作った部屋だけの案件） */
  assert.deepEqual(finProposalsOf({ rooms: [], drawing: null }), { fin: [], unmatched: [] });
});

/* ===== finishTagBlockHtml（抜き出し） ===== */

const finishTagBlockHtml = new Function('roomGeom', 'summarizeFinishTags', 'finishTagListHtml', 'finProposalsOf', 'esc', 'finOpenTags', 'effectiveFinishTag',
  extract(/function finishTagBlockHtml\(p, o\) \{[\s\S]*?\n\}/, 'finishTagBlockHtml') + '; return finishTagBlockHtml;')
  (roomGeom, summarizeFinishTags, finishTagListHtml, finProposalsOf, esc, new Set(), effectiveFinishTag);

test('finishTagBlockHtml：人のタグの部屋と仕上げ未定の部屋で一覧が出る。部屋が無ければ空', () => {
  const p = {
    rooms: [
      { id: 'r1', name: '事務室', shape: 'free', area: 20, perim: 18, qty: 1, h: '', doors: 0, winCount: 0, windows: [], finishTag: { name: 'フローリング', src: 'human', state: 'confirmed' } },
      { id: 'r2', name: '便所', shape: 'free', area: 5, perim: 9, qty: 1, h: '', doors: 0, winCount: 0, windows: [] },
    ],
    lines: [floorLine('fl1', ['r1'])],
    drawing: { plan: { faces: [] }, legendLinks: { rows: [] }, review: emptyReview() },
  };
  const html = finishTagBlockHtml(p, {});
  assert.match(html, /仕上げ別の床面積/);
  assert.match(html, /フローリング/);
  assert.match(html, /1部屋/);
  assert.match(html, /20㎡/);
  assert.match(html, /仕上げ未定/);
  assert.match(html, /5㎡/);
  assert.equal(finishTagBlockHtml({ rooms: [], drawing: {} }, {}), '');
});

test('finishTagBlockHtml：sw.103より前に選んだ仕上げ（行はあるが room.finishTag が無い）もタグになる', () => {
  const p = {
    rooms: [{ id: 'r1', name: '事務室', shape: 'free', area: 20, perim: 18, qty: 1, h: '', doors: 0, winCount: 0, windows: [] }],
    lines: [floorLine('fl1', ['r1'])],
    drawing: { plan: { faces: [] }, legendLinks: { rows: [] }, review: emptyReview() },
  };
  assert.equal(p.rooms[0].finishTag, undefined);
  const html = finishTagBlockHtml(p, {});
  assert.match(html, /フローリング/);
  assert.match(html, /20㎡/);
  assert.doesNotMatch(html, /仕上げ未定/);
});

test('finishTagBlockHtml：表の提案は承認されるまで合計に入らず、承認すると入る', () => {
  const p = mkP();
  p.rooms = [
    { id: 'r1', name: '男子トイレ', shape: 'free', area: 10, perim: 14, qty: 1, h: '', doors: 0, winCount: 0, windows: [], faces: [0] },
    { id: 'r2', name: '女子トイレ', shape: 'free', area: 8, perim: 12, qty: 1, h: '', doors: 0, winCount: 0, windows: [], faces: [1] },
  ];
  const before = finishTagBlockHtml(p, {});
  assert.match(before, /承認待ちのタグ 1件・面積 10㎡（合計に含めていません）/);
  assert.doesNotMatch(before, /フローリング<\/b>/);
  p.drawing.review = withFinDecision(emptyReview(), 'フローリング', { d: 'adopt', t: 'フローリング', at: 1 });
  const after = finishTagBlockHtml(p, {});
  assert.doesNotMatch(after, /承認待ち/);
  assert.match(after, /フローリング/);
  assert.match(after, /10㎡/);
});
