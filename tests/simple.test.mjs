/* 簡易フロー（sw.77）の区画の面積・天井高のテスト。実行：node --test tests/
 * 期待値は手計算。床＝区画の面積、天井＝床と同じ、壁＝周長×天井高（開口は引かない） */
import test from 'node:test';
import assert from 'node:assert/strict';
import { faceAreas, faceHeight } from '../js/drawing.js';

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
