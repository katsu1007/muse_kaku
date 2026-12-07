/* 床・下地の枠の決まり（js/finslot.js）：コンクリート系・床束・大引を欄に出し、
 * m³・本の物は数量を手で入れる行にすること。実行：node --test tests/
 * 期待値はマスターの値と手計算。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { slotOpts, slotLineBasis, slotMatches } from '../js/finslot.js';
import { netQty, lineQty, lineBasis, isRoomBased } from '../js/calc.js';

/* マスターの抜粋（id・cat・measure・unit・price は master-data.js と同じ値） */
const M = [
  { id: 'fb-ply12', cat: 'fbase', measure: 'floor', unit: '㎡', price: 954 },
  { id: 'fb-mortar', cat: 'fbase', measure: 'floor', unit: '㎡', price: 600 },
  { id: 'in-bsheet', cat: 'insul', measure: 'floor', unit: '㎡', price: 1500 },
  { id: 'in-gw100', cat: 'insul', measure: 'manual', unit: '㎡', price: 1238 },
  { id: 'cc-rmc', cat: 'conc', measure: 'manual', unit: 'm³', price: 26000 },
  { id: 'cc-mesh', cat: 'conc', measure: 'manual', unit: '㎡', price: 655 },
  { id: 'cc-rc40', cat: 'conc', measure: 'manual', unit: 'm³', price: 2000 },
  { id: 'ts-xs', cat: 'tsuka', measure: 'manual', unit: '本', price: 1506 },
  { id: 'ts-ohbiki', cat: 'tsuka', measure: 'manual', unit: '本', price: 2500 },
  { id: 'w-dFloor', cat: 'demoF', measure: 'floor', unit: '㎡', price: 1300 },
  { id: 'b-gb95', cat: 'board', measure: 'wall', unit: '㎡', price: 260 },
];
const FB = { k: 'fB', part: '床', role: '下地', measure: 'floor', cats: ['fbase', 'insul', 'conc', 'tsuka'], manualCats: ['conc', 'tsuka'] };
const WB = { k: 'wB', part: '壁', role: '下地', measure: 'wall', cats: ['board'] };
const ids = xs => xs.map(i => i.id);

test('床・下地の欄：合板・モルタル・床防水シートに加え、コンクリート系3つと床束・大引が出る', () => {
  const got = ids(slotOpts(M, FB));
  for (const id of ['fb-ply12', 'fb-mortar', 'in-bsheet', 'cc-rmc', 'cc-mesh', 'cc-rc40', 'ts-xs', 'ts-ohbiki']) assert.ok(got.includes(id), id);
  assert.ok(!got.includes('w-dFloor'), '床の解体は下地の欄に出ない');
});

test('床・下地の欄：insul の手で数量を入れる物（グラスウール）は出ない（今回の対象は conc・tsuka だけ）', () => {
  assert.ok(!ids(slotOpts(M, FB)).includes('in-gw100'));
});

test('ほかの枠：壁・下地にはコンクリート系は出ない', () => {
  const got = ids(slotOpts(M, WB));
  assert.deepEqual(got, ['b-gb95']);
});

test('行の basis：生コン・砕石・プラ束・大引は manual＋枠の印、合板は今までどおり floor', () => {
  const byId = id => M.find(i => i.id === id);
  assert.deepEqual(slotLineBasis(FB, byId('cc-rmc')), { measure: 'manual', slot: 'fB' });
  assert.deepEqual(slotLineBasis(FB, byId('cc-rc40')), { measure: 'manual', slot: 'fB' });
  assert.deepEqual(slotLineBasis(FB, byId('ts-xs')), { measure: 'manual', slot: 'fB' });
  assert.deepEqual(slotLineBasis(FB, byId('ts-ohbiki')), { measure: 'manual', slot: 'fB' });
  assert.deepEqual(slotLineBasis(FB, byId('fb-ply12')), { measure: 'floor', slot: '' });
  /* ワイヤーメッシュは ㎡ だがマスターの measure は manual なので、手で入れる（㎡単価への勝手な換算はしない） */
  assert.deepEqual(slotLineBasis(FB, byId('cc-mesh')), { measure: 'manual', slot: 'fB' });
  /* manualCats の無い枠では、手で数量を入れる品目でも floor のまま（今までどおり） */
  assert.deepEqual(slotLineBasis(WB, { cat: 'board', measure: 'manual' }), { measure: 'wall', slot: '' });
});

test('枠への属し方：手で数量を入れる行は slot の印で枠に属し、印が無いと属さない', () => {
  const manualLine = { basis: { measure: 'manual', rooms: ['r1'] }, cat: 'conc', slot: 'fB' };
  assert.equal(slotMatches(manualLine, FB), true);
  assert.equal(slotMatches({ ...manualLine, slot: undefined }, FB), false);
  assert.equal(slotMatches({ basis: { measure: 'floor', rooms: ['r1'] }, cat: 'fbase' }, FB), true);
  assert.equal(slotMatches({ basis: { measure: 'floor', rooms: ['r1'] }, cat: 'wall' }, FB), false);
  assert.equal(slotMatches({ basis: { measure: 'manual', rooms: ['r1'] }, cat: 'conc', slot: 'fB', layer: 2 }, FB), false);
});

test('数量の出し方：生コン（m³）の行は手で入れた数量だけ、合板の行は部屋の面積から出る', () => {
  const rooms = [{ id: 'r1', name: '事務室', w: 4, d: 3, h: 2.4, qty: 1, doors: 0, winCount: 0 }];
  const conc = { itemId: 'cc-rmc', name: '生コン', unit: 'm³', kind: 'mat', price: 26000, qty: 2.5, cat: 'conc', slot: 'fB', basis: { measure: 'manual', rooms: ['r1'] } };
  assert.equal(isRoomBased(conc), false);
  assert.equal(netQty(conc, rooms), 2.5);            // 面積 12㎡ ではなく手で入れた 2.5m³
  assert.equal(lineQty(conc, rooms, { loss: 0 }), 2.5);
  assert.equal(lineBasis(conc, rooms, { loss: 0 }).type, 'manual');
  const ply = { itemId: 'fb-ply12', name: '構造用合板', unit: '㎡', kind: 'mat', price: 954, qty: '', cat: 'fbase', basis: { measure: 'floor', rooms: ['r1'] } };
  assert.equal(isRoomBased(ply), true);
  assert.equal(netQty(ply, rooms), 12);              // 4×3
  assert.equal(lineBasis(ply, rooms, { loss: 0 }).type, 'room');
});

test('roomfin のソース：fB の枠に conc・tsuka と manualCats があり、finslot を使っている', () => {
  const src = fs.readFileSync(new URL('../js/roomfin.js', import.meta.url), 'utf8');
  assert.ok(src.includes("cats: ['fbase', 'insul', 'conc', 'tsuka'], manualCats: ['conc', 'tsuka']"));
  assert.ok(src.includes("from './finslot.js'"));
  assert.ok(src.includes('slotLineBasis(s, it)'));
});
