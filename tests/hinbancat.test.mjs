import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normCatEntry, catKey, normTint, builtinCatalog, mergeCatalog, searchCatalog, entryOfCode, tintOfCode } from '../js/hinbancat.js';

test('品番キー：ハイフン・空白・大小をそろえる（全角も）', () => {
  assert.equal(catKey('SP-2801'), 'SP2801');
  assert.equal(catKey(' sp 2801 '), 'SP2801');
  assert.equal(catKey('ｓｐ２８０１'), 'SP2801');
});

test('代表色：#rrggbb にそろえ、それ以外は空', () => {
  assert.equal(normTint('#EAE8E5'), '#eae8e5');
  assert.equal(normTint('939190'), '#939190');
  assert.equal(normTint('#fff'), '');
  assert.equal(normTint('赤'), '');
  assert.equal(normTint(''), '');
});

test('項目の形：並び・オブジェクトどちらでもそろい、品番が無ければ捨てる', () => {
  const a = normCatEntry(['sangetsu', 'SP', 'SP2501', '', '', '巾92cm', '', '#EAE8E5']);
  assert.equal(a.code, 'SP2501');
  assert.equal(a.tint, '#eae8e5');
  const b = normCatEntry({ mk: 'toli', series: 'GA-400', code: 'GA4001', price: '5,400円/㎡', tint: '変な値' });
  assert.equal(b.code, 'GA4001');
  assert.equal(b.tint, '');
  assert.equal(normCatEntry(['sangetsu', 'SP', '']), null);
  assert.equal(normCatEntry(null), null);
});

test('合わせる：同じメーカー＋品番は利用者の分が勝つ', () => {
  const merged = mergeCatalog(
    [['sangetsu', 'SP', 'SP-2501', '組み込み', '', '', '', '#111111']],
    [{ mk: 'sangetsu', series: 'SP', code: 'SP2501', name: '自分の分', tint: '#222222' }]
  );
  assert.equal(merged.length, 1);
  assert.equal(merged[0].name, '自分の分');
  assert.equal(merged[0].tint, '#222222');
});

test('検索：品番（ハイフン無しも）・品名・シリーズ・メーカー名', () => {
  const cat = builtinCatalog();
  assert.ok(searchCatalog(cat, 'SP2501').some(e => e.code === 'SP2501'));
  assert.ok(searchCatalog(cat, 'SP-2501').some(e => e.code === 'SP2501'));
  assert.ok(searchCatalog(cat, 'HARLEQUIN').length > 0);
  assert.ok(searchCatalog(cat, 'GA-400', 100).length >= 50);
  assert.equal(searchCatalog(cat, '').length, 0);
  assert.equal(searchCatalog(cat, 'そんな品番はない').length, 0);
});

test('代表色を引く：ある品番は色、無い品番は空', () => {
  const cat = builtinCatalog();
  assert.match(tintOfCode(cat, 'GA4001'), /^#[0-9a-f]{6}$/);
  assert.equal(tintOfCode(cat, '存在しない品番'), '');
  assert.equal(entryOfCode(cat, 'SP2501').series, 'SP');
});

test('組み込みカタログの健全性：件数・品番・代表色の形・重なり無し', () => {
  const cat = builtinCatalog();
  assert.ok(cat.length >= 2500, `件数が少なすぎる: ${cat.length}`);
  const seen = new Set();
  for (const e of cat) {
    assert.ok(e.code, '品番が空の項目がある');
    assert.ok(e.mk && e.series, `メーカー/シリーズが空: ${e.code}`);
    assert.ok(e.tint === '' || /^#[0-9a-f]{6}$/.test(e.tint), `代表色の形が違う: ${e.code} ${e.tint}`);
    const k = e.mk + '|' + catKey(e.code);
    assert.ok(!seen.has(k), `重なり: ${k}`);
    seen.add(k);
  }
  /* 実測で確かめた代表例 */
  const sp = entryOfCode(cat, 'SP2501');
  assert.ok(sp && sp.series === 'SP');
  const fe = entryOfCode(cat, 'FE78071');
  assert.equal(fe.price, '1,000円/m');
  const ga = entryOfCode(cat, 'GA4001');
  assert.equal(ga.series, 'GA-400');
  assert.equal(ga.price, '5,400円/㎡');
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
