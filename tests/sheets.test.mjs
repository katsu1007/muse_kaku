/* シート別集計（js/sheets.js、sw.87）のテスト。実行：node --test tests/
 * 座標は m、箱は [x0,y0,x1,y1]、シートは {title, box}。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { sheetOfBox, sheetFixtureCounts } from '../js/sheets.js';

/* 三井屋のシート（実測）：プラン③ y -1.556〜2.84、プラン⑤ y -7.01〜-1.556 */
const sheets = [
  { title: 'プラン③', box: [-10.621, -1.556, 9.727, 2.84] },
  { title: 'プラン⑤', box: [-10.621, -7.01, 9.727, -1.556] },
];
const fx = (x, y, t) => ({ b: [x - 0.2, y - 0.2, x + 0.2, y + 0.2], t });

test('sheetOfBox：中心が1つのシートにだけ入る時にその番号', () => {
  assert.equal(sheetOfBox(fx(0, 1).b, sheets), 0);
  assert.equal(sheetOfBox(fx(0, -3).b, sheets), 1);
  assert.equal(sheetOfBox(fx(0, 5).b, sheets), -1);
});

test('sheetOfBox：2つのシートに跨る物はシート外（-1）', () => {
  const overlap = [
    { title: 'A', box: [0, 0, 2, 2] },
    { title: 'B', box: [1, 0, 3, 2] },
  ];
  assert.equal(sheetOfBox([1.2, 0.5, 1.6, 1.5], overlap), -1);
  assert.equal(sheetOfBox([0.2, 0.5, 0.6, 1.5], overlap), 0);
});

test('sheetOfBox：箱・シートが無ければ -1', () => {
  assert.equal(sheetOfBox(null, sheets), -1);
  assert.equal(sheetOfBox(fx(0, 1).b, []), -1);
  assert.equal(sheetOfBox(fx(0, 1).b, [{ title: 'X' }]), -1);
});

test('sheetFixtureCounts：シート別に種類ごとに数え、シート外も分ける', () => {
  const f = [fx(0, 1, 'toilet'), fx(1, 1, 'toilet'), fx(0, -3, 'urinal'), fx(0, 5, 'counter')];
  const effT = ['toilet', 'toilet', 'urinal', 'counter'];
  const r = sheetFixtureCounts(f, effT, sheets);
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].title, 'プラン③');
  assert.deepEqual(r.rows[0].counts, { toilet: 2 });
  assert.equal(r.rows[0].total, 2);
  assert.equal(r.rows[1].title, 'プラン⑤');
  assert.deepEqual(r.rows[1].counts, { urinal: 1 });
  assert.deepEqual(r.unassigned.counts, { counter: 1 });
  assert.equal(r.unassigned.total, 1);
});

test('sheetFixtureCounts：却下（effT が null）の物は数えない', () => {
  const f = [fx(0, 1, 'toilet'), fx(1, 1, 'toilet')];
  const r = sheetFixtureCounts(f, ['toilet', null], sheets);
  assert.equal(r.rows[0].counts.toilet, 1);
  assert.equal(r.rows[0].total, 1);
});

test('sheetFixtureCounts：シートが2つ未満・器具が無い時は null', () => {
  const f = [fx(0, 1, 'toilet')];
  assert.equal(sheetFixtureCounts(f, ['toilet'], [sheets[0]]), null);
  assert.equal(sheetFixtureCounts(f, ['toilet'], []), null);
  assert.equal(sheetFixtureCounts([], [], sheets), null);
});

test('sheetFixtureCounts：器具が無いシートは行に出さない', () => {
  const f = [fx(0, 1, 'toilet')];
  const r = sheetFixtureCounts(f, ['toilet'], sheets);
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].title, 'プラン③');
  assert.equal(r.unassigned.total, 0);
});
