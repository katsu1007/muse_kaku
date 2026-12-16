/* 天井高の波及停止（2026-12-17 村中さんの決め「2」）のテスト。
 * 1室のCH注記が、注記の無いほかの部屋の天井高に入らないことを確かめる。
 * 難しめ図面の形：会議室だけ CH=2,700、他10室は注記なし（特記2,500は読まない＝B案）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { faceHeight } from '../js/drawing.js';
import * as drawing from '../js/drawing.js';

test('波及停止：会議室の2.7mが注記の無い部屋に入らない（標準2.4m）', () => {
  const plan = { faces: [{ i: 0, area: 8.3, ch: 2.7 }, { i: 1, area: 41.06, ch: 0 }, { i: 2, area: 16.74, ch: 0 }] };
  assert.deepEqual(faceHeight(plan, plan.faces[0], null, 2.4), { h: 2.7, src: 'face' });
  assert.deepEqual(faceHeight(plan, plan.faces[1], null, 2.4), { h: 2.4, src: 'def' });
  assert.deepEqual(faceHeight(plan, plan.faces[2], null, 2.4), { h: 2.4, src: 'def' });
});

test('波及停止：面積の大きい面のCHでも、ほかの面は標準のまま', () => {
  const plan = { faces: [{ i: 0, area: 530.9, ch: 2.98 }, { i: 1, area: 20, ch: 0 }] };
  assert.deepEqual(faceHeight(plan, plan.faces[1], null, 2.4), { h: 2.4, src: 'def' });
});

test('波及停止：手入力と自分の注記は今まで通り効く', () => {
  const plan = { faces: [{ i: 0, area: 30, ch: 3.01 }, { i: 1, area: 20, ch: 2.64 }] };
  assert.deepEqual(faceHeight(plan, plan.faces[1], { 1: 2.9 }, 2.4), { h: 2.9, src: 'user' });
  assert.deepEqual(faceHeight(plan, plan.faces[1], null, 2.4), { h: 2.64, src: 'face' });
});

test('波及停止：図面の代表値 planCH はもう無い', () => {
  assert.equal('planCH' in drawing, false);
});
