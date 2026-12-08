/* ゾーンの色塗り zoneEntries：project.js は画面全体のモジュールで node に直接
   読めないため、関数の原文を抜き出して確かめる。抜き出せなければ失敗にする。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../js/project.js'), 'utf8');
const m = src.match(/export function zoneEntries\(d, selId = ''\) \{[\s\S]*?\n\}/);
assert(m, 'zoneEntries の原文が見つからない');
const zoneColor = k => ['#f2789f', '#f2a541', '#7bc950'][k % 3];
const zoneEntries = new Function('zoneColor', `${m[0].replace('export ', '')}; return zoneEntries;`)(zoneColor);

const poly = (x, y) => [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
const faces = [{ i: 1, poly: poly(0, 0) }, { i: 2, poly: poly(2, 0) }, { i: 3, poly: poly(4, 0) }];
const base = { plan: { faces }, zones: [{ id: 'z1', name: 'LDK', x: 1, y: 1, faces: [1, 2] }, { id: 'z2', name: '廊下', x: 5, y: 1, faces: [3] }] };

test('区画ではないにした区画はゾーンの色で塗らない', () => {
  const r = zoneEntries({ ...base, faceOff: { 2: true } });
  assert.equal(r.filter(e => e.poly).length, 2);
  assert.deepEqual(r.filter(e => e.poly).map(e => e.poly[0][0]), [0, 4]);
  assert.equal(r.filter(e => e.label).length, 2); // 残った区画があるゾーンの名前は残る
});

test('ゾーンの区画が全部「区画ではない」なら名前も出さない', () => {
  const r = zoneEntries({ ...base, faceOff: { 1: true, 2: true } });
  assert.equal(r.filter(e => e.poly).length, 1);
  assert.equal(r.filter(e => e.label).length, 1);
  assert.equal(r.find(e => e.label).label, '廊下');
});

test('区画ではないが無い時は今までどおり全部塗る', () => {
  const r = zoneEntries(base);
  assert.equal(r.filter(e => e.poly).length, 3);
  assert.equal(r.filter(e => e.label).length, 2);
});

test('選んだゾーンは残った区画だけ濃く塗る', () => {
  const r = zoneEntries({ ...base, faceOff: { 2: true } }, 'z1');
  assert.equal(r.find(e => e.poly && e.poly[0][0] === 0).op, 0.34);
  assert(!r.some(e => e.poly && e.poly[0][0] === 2));
});
