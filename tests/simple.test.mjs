/* 簡易フロー（sw.77）の区画の面積・天井高のテスト。実行：node --test tests/
 * 期待値は手計算。床＝区画の面積、天井＝床と同じ、壁＝周長×天井高（開口は引かない） */
import test from 'node:test';
import assert from 'node:assert/strict';
import { faceAreas, faceHeight, classifyFaces, faceBBox, normZoneWork } from '../js/drawing.js';

test('区画の面積：床・天井は面積そのもの、壁は周長×天井高', () => {
  const g = faceAreas({ area: 12.5, peri: 14 }, 2.6);
  assert.equal(g.floor, 12.5);
  assert.equal(g.ceil, 12.5);
  assert.equal(g.wall, 36.4);   // 14 × 2.6
  assert.equal(g.perim, 14);
});

test('区画の面積：面積・周長が欠けていても 0 で返す', () => {
  const g = faceAreas({}, 2.4);
  assert.deepEqual(g, { floor: 0, ceil: 0, wall: 0, perim: 0, h: 2.4 });
});

test('天井高の優先順位：手入力 → 区画の注記 → 図面の代表値 → 標準', () => {
  const plan = { faces: [{ i: 1, area: 30, ch: 3.0 }, { i: 2, area: 10, ch: 0 }] };   // 代表値は面積の大きい 3.0
  assert.deepEqual(faceHeight(plan, { i: 2, ch: 0 }, { 2: 2.7 }, 2.4), { h: 2.7, src: 'user' });
  assert.deepEqual(faceHeight(plan, { i: 1, ch: 2.8 }, null, 2.4), { h: 2.8, src: 'face' });
  assert.deepEqual(faceHeight(plan, { i: 2, ch: 0 }, null, 2.4), { h: 3.0, src: 'plan' });
  assert.deepEqual(faceHeight({ faces: [{ i: 9, area: 5, ch: 0 }] }, { i: 9, ch: 0 }, null, 2.4), { h: 2.4, src: 'def' });
});

test('天井高：手入力が 0 以下なら使わない', () => {
  const plan = { faces: [{ i: 1, area: 10, ch: 2.5 }] };
  assert.deepEqual(faceHeight(plan, { i: 1, ch: 2.5 }, { 1: 0 }, 2.4), { h: 2.5, src: 'face' });
});

/* 区画の拾いの確かさ（sw.78）：四角を作る道具 */
const sq = (i, x, y, w, h, no) => ({ i, no, area: w * h, peri: 2 * (w + h), poly: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], cx: x + w / 2, cy: y + h / 2 });

test('拾いの確かさ：図面全体を覆う外側の区画（中心を10以上含む）は除く', () => {
  const faces = [sq(0, 0, 0, 40, 30, 1)];
  for (let k = 0; k < 12; k++) faces.push(sq(k + 1, 1 + (k % 4) * 9, 1 + Math.floor(k / 4) * 9, 4, 4, k + 2));
  const cls = classifyFaces({ faces });
  assert.equal(cls.get(0).s, 'out');
  assert.equal(cls.size, 1);   // 中の区画はどれも確か（外側に含まれるだけでは要確認にしない）
});

test('拾いの確かさ：大きな部屋が机の区画を数個含む程度では除かない', () => {
  const faces = [sq(0, 0, 0, 10, 8, 1), sq(1, 1, 1, 2, 1, 2), sq(2, 4, 1, 2, 1, 3), sq(3, 20, 0, 5, 5, 4)];
  const cls = classifyFaces({ faces });
  assert.equal(cls.has(0), false);            // 入れる側の部屋は確か
  assert.equal(cls.get(1).s, 'check');        // 中に入っている机の区画は要確認
  assert.match(cls.get(1).why, /区画 1 の中/);
  assert.equal(cls.get(2).s, 'check');
  assert.equal(cls.has(3), false);
});

test('拾いの確かさ：重なり合う区画は両方とも要確認', () => {
  const faces = [sq(0, 0, 0, 4, 4, 1), sq(1, 3, 0, 4, 4, 2), sq(2, 20, 0, 4, 4, 3)];
  const cls = classifyFaces({ faces });
  assert.equal(cls.get(0).s, 'check');
  assert.equal(cls.get(1).s, 'check');
  assert.equal(cls.has(2), false);
});

test('拾いの確かさ：同じ区画が二重にあると両方とも要確認', () => {
  const faces = [sq(0, 0, 0, 4, 4, 1), sq(1, 0, 0, 4, 4, 2)];
  const cls = classifyFaces({ faces });
  assert.equal(cls.get(0).s, 'check');
  assert.equal(cls.get(1).s, 'check');
});

test('拾いの確かさ：outMap で除かれた区画は、その理由で除かれ、相手は巻き込まない', () => {
  const faces = [sq(0, 0, 0, 4, 4, 1), sq(1, 1, 1, 2, 2, 2)];
  const cls = classifyFaces({ faces }, new Map([[0, '表']]));
  assert.deepEqual(cls.get(0), { s: 'out', why: '表' });
  assert.equal(cls.has(1), false);   // 除かれた区画の中にあるだけでは要確認にしない
});

/* プレビューで区画へ寄せるための外接範囲（sw.79） */
test('区画の外接範囲：輪郭の最小・最大を返す', () => {
  assert.deepEqual(faceBBox(sq(3, 2, 5, 4, 3)), [2, 5, 6, 8]);
  assert.deepEqual(faceBBox({ poly: [[0, 0], [-3, 2], [1, -4]] }), [-3, -4, 1, 2]);
});

test('区画の外接範囲：輪郭が無ければ null', () => {
  assert.equal(faceBBox({}), null);
  assert.equal(faceBBox({ poly: [] }), null);
  assert.equal(faceBBox(null), null);
});

/* 工事内容の保存形（sw.80）：部位ごとに品目 id の配列。sw.78/79 の単一選択（文字列）からの移行 */
test('工事内容の移行：文字列で保存された単一選択は、1要素の配列として読める', () => {
  assert.deepEqual(normZoneWork({ floor: 'w-dFloor' }), { floor: ['w-dFloor'] });
  assert.deepEqual(normZoneWork({ floor: 'a', wall: 'b', ceil: 'c' }), { floor: ['a'], wall: ['b'], ceil: ['c'] });
});

test('工事内容の移行：配列はそのまま、空と重複と文字列でない物は落とす', () => {
  assert.deepEqual(normZoneWork({ floor: ['a', 'b'] }), { floor: ['a', 'b'] });
  assert.deepEqual(normZoneWork({ floor: ['a', 'a', '', null, 3, 'b'] }), { floor: ['a', 'b'] });
  assert.deepEqual(normZoneWork({ floor: [] }), {});
  assert.deepEqual(normZoneWork({ floor: '' }), {});
});

test('工事内容の移行：壊れた値・部位以外のキーは持たない', () => {
  assert.deepEqual(normZoneWork(null), {});
  assert.deepEqual(normZoneWork(undefined), {});
  assert.deepEqual(normZoneWork('w-dFloor'), {});
  assert.deepEqual(normZoneWork({ floor: 'a', other: 'x' }), { floor: ['a'] });
});
