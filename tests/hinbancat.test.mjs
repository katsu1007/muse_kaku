import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normCatEntry, catKey, normTint, builtinCatalog, mergeCatalog, searchCatalog, entryOfCode, tintOfCode } from '../js/hinbancat.js';

test('品番キー：ハイフン・空白・大小をそろえる（全角も）', () => {
  assert.equal(catKey('AB-1234'), 'AB1234');
  assert.equal(catKey(' ab 1234 '), 'AB1234');
  assert.equal(catKey('ａｂ１２３４'), 'AB1234');
});

test('代表色：#rrggbb にそろえ、それ以外は空', () => {
  assert.equal(normTint('#AABBCC'), '#aabbcc');
  assert.equal(normTint('112233'), '#112233');
  assert.equal(normTint('#fff'), '');
  assert.equal(normTint('赤'), '');
  assert.equal(normTint(''), '');
});

test('項目の形：並び・オブジェクトどちらでもそろい、品番が無ければ捨てる', () => {
  const a = normCatEntry(['test', 'TEST', 'TST-0001', '', '', '巾92cm', '', '#AABBCC']);
  assert.equal(a.code, 'TST-0001');
  assert.equal(a.tint, '#aabbcc');
  const b = normCatEntry({ mk: 'test', series: 'TS', code: 'TS0002', price: '1,000円/m', tint: '変な値' });
  assert.equal(b.code, 'TS0002');
  assert.equal(b.tint, '');
  assert.equal(normCatEntry(['test', 'TEST', '']), null);
  assert.equal(normCatEntry(null), null);
});

test('合わせる：同じメーカー＋品番は利用者の分が勝つ', () => {
  const merged = mergeCatalog(
    [['test', 'TEST', 'TST-0001', '組み込み', '', '', '', '#111111']],
    [{ mk: 'test', series: 'TEST', code: 'TST0001', name: '自分の分', tint: '#222222' }]
  );
  assert.equal(merged.length, 1);
  assert.equal(merged[0].name, '自分の分');
  assert.equal(merged[0].tint, '#222222');
});

/* テスト用の架空カタログ（実在メーカーの品番は使わない） */
const fakeCat = () => [
  ['test', 'TEST', 'TST-0001', 'テスト壁紙', '', '', '', '#112233'],
  ['test', 'TEST', 'TST-0002', 'テスト壁紙2', '', '', '', '#445566'],
  ['test2', 'TS', 'TS-1001', 'テスト床材', '', '', '', ''],
].map(normCatEntry).filter(Boolean);

test('検索：品番（ハイフン無しも）・品名・シリーズ', () => {
  const cat = fakeCat();
  assert.ok(searchCatalog(cat, 'TST-0001').some(e => e.code === 'TST-0001'));
  assert.ok(searchCatalog(cat, 'TST0001').some(e => e.code === 'TST-0001'));
  assert.ok(searchCatalog(cat, 'テスト壁紙').length >= 2);
  assert.ok(searchCatalog(cat, 'TEST', 100).length >= 2);
  assert.equal(searchCatalog(cat, '').length, 0);
  assert.equal(searchCatalog(cat, 'そんな品番はない').length, 0);
});

test('代表色を引く：ある品番は色、無い品番は空', () => {
  const cat = fakeCat();
  assert.equal(tintOfCode(cat, 'TST-0001'), '#112233');
  assert.equal(tintOfCode(cat, '存在しない品番'), '');
  assert.equal(entryOfCode(cat, 'TST-0001').series, 'TEST');
});

test('組み込みカタログは空：メーカーのデータは同梱しない', () => {
  assert.deepEqual(builtinCatalog(), []);
  assert.equal(searchCatalog(builtinCatalog(), 'TST-0001').length, 0);
  assert.equal(tintOfCode(builtinCatalog(), 'TST-0001'), '');
});

test('仕上げ選択と3Dへの配線（ソースで照合）', () => {
  const rf = readFileSync(new URL('../js/roomfin.js', import.meta.url), 'utf8');
  assert.match(rf, /searchCatalog/, 'roomfin にカタログ検索が無い');
  assert.match(rf, /applyFin\(p, rooms, fin, codes, getCodeTints\(\)\)/, 'applyFin に代表色が渡っていない');
  assert.match(rf, /tint \? \{ tint \} : \{\}/, '行に代表色を持たせていない');
  const v3 = readFileSync(new URL('../js/view3d.js', import.meta.url), 'utf8');
  assert.match(v3, /o\.tints = tints/, '3D へ代表色が渡っていない');
  const old3d = readFileSync(new URL('../old/index.html', import.meta.url), 'utf8');
  assert.match(old3d, /rm\.tints/, '3D 本体が代表色を読んでいない');
});
