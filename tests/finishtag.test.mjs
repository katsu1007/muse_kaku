/* 仕上げタグ別の床面積（sw.103・js/finishtag.js）のテスト。実行：node --test tests/finishtag.test.mjs
 * 純粋モジュールなので直接 import する。roomGeom（js/calc.js）との一致もここで確かめる。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { humanFinishTag, proposeTableTags, summarizeFinishTags, finishTagListHtml, FLOOR_KEYWORDS } from '../js/finishtag.js';
import { roomGeom } from '../js/calc.js';
import { withFinDecision, emptyReview } from '../js/review.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const geom = r => ({ floor: r.area });
const room = (id, name, area, finishTag) => ({ id, name, area, ...(finishTag ? { finishTag } : {}) });

/* ===== humanFinishTag ===== */

test('humanFinishTag：名前があれば人の選択・確定のタグ、無ければ null', () => {
  assert.deepEqual(humanFinishTag('フローリング'), { name: 'フローリング', src: 'human', state: 'confirmed' });
  assert.equal(humanFinishTag(''), null);
  assert.equal(humanFinishTag('  '), null);
  assert.equal(humanFinishTag(null), null);
});

/* ===== proposeTableTags ===== */

const specRow = (text, table = [0, 0, 1, 1]) => ({ text, kind: 'spec', table });
const rooms2 = [{ id: 'r1', name: '男子トイレ' }, { id: 'r2', name: '女子トイレ' }, { id: 'r3', name: '事務室' }];

test('proposeTableTags：部屋名1つ＋床の仕上げ1つだけが提案になる（状態は類似）', () => {
  const { proposals, unmatched } = proposeTableTags({ legendRows: [specRow('男子トイレ フローリング')], roomNames: rooms2 });
  assert.equal(proposals.length, 1);
  assert.deepEqual(proposals[0], { roomId: 'r1', roomName: '男子トイレ', tagName: 'フローリング', src: 'table', state: 'near', legendIdx: 0, why: '仕上表の行「男子トイレ フローリング」に「男子トイレ」と「フローリング」があります（床の列かは確かめていません）' });
  assert.deepEqual(unmatched, []);
});

test('proposeTableTags：部屋名が無い行は提案にせず、仕上げの行なら unmatched に入る', () => {
  const { proposals, unmatched } = proposeTableTags({ legendRows: [specRow('床 フローリング'), specRow('設備機器'), specRow('プラン③・プラン⑤ 共通仕様')], roomNames: rooms2 });
  assert.deepEqual(proposals, []);
  assert.equal(unmatched.length, 1);
  assert.equal(unmatched[0].text, '床 フローリング');
  assert.match(unmatched[0].why, /部屋の名前が無い/);
});

test('proposeTableTags：部屋名が2つ・床の仕上げが2つ・下地の行は提案にしない', () => {
  const { proposals, unmatched } = proposeTableTags({
    legendRows: [
      specRow('男子トイレ 女子トイレ フローリング'),
      specRow('男子トイレ フローリング カーペット'),
      specRow('男子トイレ コンクリート下地 フローリング'),
      specRow('男子トイレ 塗装塗替え'),
    ], roomNames: rooms2 });
  assert.deepEqual(proposals, []);
  assert.equal(unmatched.length, 4);
  assert.match(unmatched[0].why, /2 つ/);
  assert.match(unmatched[1].why, /2 つ/);
  assert.match(unmatched[2].why, /下地/);
  assert.match(unmatched[3].why, /床の仕上げの言葉が無い/);
});

test('proposeTableTags：同じ名前の部屋が2つあれば、その名前の行は結び付けない', () => {
  const { proposals, unmatched } = proposeTableTags({
    legendRows: [specRow('便所 フローリング')],
    roomNames: [{ id: 'a', name: '便所' }, { id: 'b', name: '便所' }] });
  assert.deepEqual(proposals, []);
  assert.equal(unmatched.length, 1);
  assert.match(unmatched[0].why, /2 つ/);
});

test('proposeTableTags：設備機器表の行（kind equip）は対象外。表の行が無ければ空', () => {
  const { proposals, unmatched } = proposeTableTags({ legendRows: [{ text: '男子トイレ フローリング', kind: 'equip', table: null }], roomNames: rooms2 });
  assert.deepEqual(proposals, []);
  assert.deepEqual(unmatched, []);
  assert.deepEqual(proposeTableTags({ legendRows: [], roomNames: rooms2 }), { proposals: [], unmatched: [] });
});

test('proposeTableTags：三井屋 sample5 の表の行は、提案にならず unmatched になる（実測の行文）', () => {
  /* sample5 の表は「プラン③・プラン⑤ 共通仕様」「現況仕様」の部位別共通仕様で、
   * 行に部屋名が無い。床の値は色・下地で、床の仕上げの言葉も無い */
  const rows = [
    '設備機器', '扉及び枠塗装 ホワイト', '天井巾木鉄扉 ソフト巾木', 'ジプトーン', '塗装塗替え',
    '床壁 グレー色/小便器部濃いグレー色', 'コンクリート下地', 'プラン③・プラン⑤ 共通仕様', '巾木無し',
    '天井 ケイカル板＋塗装', 'モルタル下地＋塗装', '床壁', 'コンクリート下地＋塗装', '現況仕様',
  ].map(specRow);
  const { proposals, unmatched } = proposeTableTags({ legendRows: rows, roomNames: rooms2 });
  assert.deepEqual(proposals, []);
  /* 仕上げの行は 11件（設備機器・プラン共通仕様・現況仕様の3行は仕上げの行ではない） */
  assert.equal(unmatched.length, 11);
  assert.ok(unmatched.every(u => /部屋の名前が無い/.test(u.why)));
});

test('proposeTableTags：同じ部屋に違うタグの提案が2つある時は、先の1つだけ提案にし、後の物は unmatched に回す', () => {
  const { proposals, unmatched } = proposeTableTags({
    legendRows: [specRow('男子トイレ フローリング'), specRow('男子トイレ カーペット'), specRow('男子トイレ フローリング')],
    roomNames: rooms2 });
  assert.equal(proposals.length, 1);
  assert.equal(proposals[0].tagName, 'フローリング');
  assert.equal(unmatched.length, 1);
  assert.match(unmatched[0].why, /すでに「フローリング」の提案があるため/);
});

test('proposeTableTags：壁・天井だけの言葉（タイル・モルタル・コンクリート）は床の提案の材料にしない', () => {
  assert.ok(!FLOOR_KEYWORDS.includes('タイル'));
  assert.ok(!FLOOR_KEYWORDS.includes('モルタル'));
  assert.ok(!FLOOR_KEYWORDS.includes('コンクリート'));
  const { proposals } = proposeTableTags({ legendRows: [specRow('男子トイレ タイル'), specRow('男子トイレ モルタル')], roomNames: rooms2 });
  assert.deepEqual(proposals, []);
});

/* ===== summarizeFinishTags ===== */

test('summarizeFinishTags：人のタグはそのまま合計に入る（同じ名前は1つのタグにまとめる）', () => {
  const s = summarizeFinishTags({
    rooms: [room('r1', '事務室', 20, humanFinishTag('フローリング')), room('r2', '会議室', 12, humanFinishTag('フローリング')), room('r3', '便所', 5, humanFinishTag('長尺シート'))],
    geomOf: geom, review: emptyReview(), proposals: [],
  });
  assert.deepEqual(s.rows.map(r => [r.name, r.count, r.area, r.sources]), [['フローリング', 2, 32, ['human']], ['長尺シート', 1, 5, ['human']]]);
  assert.deepEqual(s.pending, { tags: 0, rooms: 0, area: 0, detail: [] });
  assert.deepEqual(s.untagged, { rooms: 0, area: 0, list: [] });
});

test('summarizeFinishTags：タグが無い部屋は「仕上げ未定」にまとまる', () => {
  const s = summarizeFinishTags({ rooms: [room('r1', '事務室', 20), room('r2', '便所', 5)], geomOf: geom, review: emptyReview(), proposals: [] });
  assert.deepEqual(s.rows, []);
  assert.deepEqual(s.untagged, { rooms: 2, area: 25, list: [{ id: 'r1', name: '事務室', area: 20 }, { id: 'r2', name: '便所', area: 5 }] });
});

test('summarizeFinishTags：表の提案は未承認の間は合計に入らず、承認待ちの別枠になる', () => {
  const props = [{ roomId: 'r1', tagName: 'フローリング', src: 'table', state: 'near' }];
  const rooms = [room('r1', '男子トイレ', 10), room('r2', '事務室', 20, humanFinishTag('カーペット'))];
  const before = summarizeFinishTags({ rooms, geomOf: geom, review: emptyReview(), proposals: props });
  assert.deepEqual(before.rows.map(r => r.name), ['カーペット']);
  assert.deepEqual(before.pending, { tags: 1, rooms: 1, area: 10, detail: [{ name: 'フローリング', rooms: 1, area: 10 }] });
  assert.deepEqual(before.untagged, { rooms: 0, area: 0, list: [] });
  /* 承認すると合計に入る。キーはタグ名 */
  const review = withFinDecision(emptyReview(), 'フローリング', { d: 'adopt', t: 'フローリング', at: 1 });
  const after = summarizeFinishTags({ rooms, geomOf: geom, review, proposals: props });
  assert.deepEqual(after.rows.map(r => [r.name, r.count, r.area, r.sources]), [['カーペット', 1, 20, ['human']], ['フローリング', 1, 10, ['table']]]);
  assert.deepEqual(after.pending, { tags: 0, rooms: 0, area: 0, detail: [] });
});

test('summarizeFinishTags：却下された提案は合計にも承認待ちにも入らず、その部屋は仕上げ未定になる', () => {
  const props = [{ roomId: 'r1', tagName: 'フローリング', src: 'table', state: 'near' }];
  const review = withFinDecision(emptyReview(), 'フローリング', { d: 'reject', at: 1 });
  const s = summarizeFinishTags({ rooms: [room('r1', '男子トイレ', 10)], geomOf: geom, review, proposals: props });
  assert.deepEqual(s.rows, []);
  assert.deepEqual(s.pending, { tags: 0, rooms: 0, area: 0, detail: [] });
  assert.deepEqual(s.untagged, { rooms: 1, area: 10, list: [{ id: 'r1', name: '男子トイレ', area: 10 }] });
});

test('summarizeFinishTags：人のタグがある部屋の表の提案は無視する（人の選択が勝つ。承認待ちにも数えない）', () => {
  const props = [{ roomId: 'r1', tagName: 'フローリング', src: 'table', state: 'near' }];
  const s = summarizeFinishTags({ rooms: [room('r1', '男子トイレ', 10, humanFinishTag('長尺シート'))], geomOf: geom, review: emptyReview(), proposals: props });
  assert.deepEqual(s.rows.map(r => [r.name, r.sources]), [['長尺シート', ['human']]]);
  assert.deepEqual(s.pending, { tags: 0, rooms: 0, area: 0, detail: [] });
});

test('summarizeFinishTags：同じタグ名で人の選択と表の承認が両方あれば、1つのタグに出どころ両方を残す', () => {
  const props = [{ roomId: 'r2', tagName: 'フローリング', src: 'table', state: 'near' }];
  const review = withFinDecision(emptyReview(), 'フローリング', { d: 'adopt', t: 'フローリング', at: 1 });
  const s = summarizeFinishTags({
    rooms: [room('r1', '事務室', 20, humanFinishTag('フローリング')), room('r2', '男子トイレ', 10)],
    geomOf: geom, review, proposals: props,
  });
  assert.equal(s.rows.length, 1);
  assert.deepEqual([s.rows[0].name, s.rows[0].count, s.rows[0].area, s.rows[0].sources], ['フローリング', 2, 30, ['human', 'table']]);
});

test('summarizeFinishTags：面積は roomGeom の floor と一致する（qty込み）。0.01㎡に丸める', () => {
  const rooms = [
    { id: 'r1', name: '事務室', shape: 'rect', w: 3.64, d: 5.46, qty: 2, h: '', doors: 0, winCount: 0, windows: [], finishTag: humanFinishTag('フローリング') },
    { id: 'r2', name: '便所', shape: 'free', area: 10.005, perim: 12, qty: 1, h: '', doors: 0, winCount: 0, windows: [] },
  ];
  const s = summarizeFinishTags({ rooms, geomOf: r => roomGeom(r), review: emptyReview(), proposals: [] });
  /* 3.64×5.46=19.8744 ×2部屋＝39.7488 → 39.75㎡。roomGeom の floor と同じ値 */
  assert.equal(roomGeom(rooms[0]).floor, 39.749);
  assert.equal(s.rows[0].area, 39.75);
  assert.equal(s.untagged.area, 10.01);
});

test('summarizeFinishTags：部屋が無ければ空。判断が無ければ従来の数字は動かない（判断ゼロ不変）', () => {
  const s = summarizeFinishTags({ rooms: [], geomOf: geom, review: emptyReview(), proposals: [] });
  assert.deepEqual(s, { rows: [], pending: { tags: 0, rooms: 0, area: 0, detail: [] }, untagged: { rooms: 0, area: 0, list: [] } });
  /* review.fin が空の時、表の提案は承認待ちにしかならない（合計に入らない） */
  const s2 = summarizeFinishTags({ rooms: [room('r1', '男子トイレ', 10)], geomOf: geom, review: {}, proposals: [{ roomId: 'r1', tagName: 'フローリング', src: 'table', state: 'near' }] });
  assert.deepEqual(s2.rows, []);
  assert.equal(s2.pending.area, 10);
});

/* ===== finishTagListHtml ===== */

const summary1 = () => summarizeFinishTags({
  rooms: [room('r1', '事務室', 20, humanFinishTag('フローリング')), room('r2', '会議室', 12, humanFinishTag('フローリング')), room('r3', '便所', 5), room('r4', '倉庫', 8)],
  geomOf: geom, review: emptyReview(), proposals: [{ roomId: 'r3', tagName: '長尺シート', src: 'table', state: 'near' }],
});

test('finishTagListHtml：承認済みのタグの行と仕上げ未定の行が出る。承認待ちは別枠で、合計には入らない', () => {
  const html = finishTagListHtml(summary1(), new Set(), esc);
  assert.match(html, /仕上げ別の床面積/);
  assert.match(html, /フローリング/);
  assert.match(html, /2部屋/);
  assert.match(html, /32㎡/);
  assert.match(html, /仕上げ未定/);
  assert.match(html, /1部屋/);
  assert.match(html, /8㎡/);
  assert.match(html, /承認待ちのタグ 1件・面積 5㎡（合計に含めていません）/);
  assert.match(html, /長尺シート 1部屋・5㎡/);
  /* 承認待ちの面積（5㎡）は、承認済みの行の合計（32㎡）に足されていない */
  assert.doesNotMatch(html, /37㎡/);
});

test('finishTagListHtml：承認待ちが0件の時は承認待ちの行は出ない。タグが無ければ仕上げ未定だけ', () => {
  const s = summarizeFinishTags({ rooms: [room('r1', '事務室', 20)], geomOf: geom, review: emptyReview(), proposals: [] });
  const html = finishTagListHtml(s, new Set(), esc);
  assert.doesNotMatch(html, /承認待ち/);
  assert.match(html, /仕上げ未定/);
  assert.match(html, /20㎡/);
});

test('finishTagListHtml：タグの行を開くと部屋の一覧が出て、部屋の行には data-froom が付く', () => {
  const html = finishTagListHtml(summary1(), new Set(['フローリング']), esc);
  assert.match(html, /data-froom="r1"/);
  assert.match(html, /事務室/);
  assert.match(html, /床 20㎡/);
  assert.match(html, /data-froom="r2"/);
  /* 開いていないタグの部屋は出ない */
  const closed = finishTagListHtml(summary1(), new Set(), esc);
  assert.doesNotMatch(closed, /data-froom="r1"/);
});

test('finishTagListHtml：部屋が無ければ空文字', () => {
  const s = summarizeFinishTags({ rooms: [], geomOf: geom, review: emptyReview(), proposals: [] });
  assert.equal(finishTagListHtml(s, new Set(), esc), '');
});
