/* 図面情報（js/drawinfo.js）のテスト。実行：node --test tests/drawinfo.test.mjs
 * 寸法オブジェクト：読み取りエンジンが拾う物は10図面すべて0件（寸法線は普通の線）。
 * DXFファイル内のDIMENSIONエンティティは別に数える（実測：sample3＝25件、sample4＝33件）。
 * JWWは寸法が線と文字で描かれるためDIMENSIONエンティティは形式上0件。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildDrawInfo } from '../js/drawinfo.js';

const base = {
  fileName: 'test.jww',
  fileType: 'jww',
  layers: [{ layer: '壁', n: 120, len: 5000 }, { layer: '建具', n: 30, len: 800 }],
  texts: [{ t: 'LDK', x: 1, y: 2 }, { t: '便所', x: 3, y: 4 }],
  textsRaw: [{ t: 'L' }, { t: 'D' }],
  dims: [],
  dimCheck: null,
  symScale: { factor: 1, source: null, n: 0, spread: null, why: '便器の標本が無い' },
  plan: { segs: [[0, 0, 1, 0], [1, 0, 1, 1]], faces: [{ area: 10 }, { area: 5 }] },
  fixtures: [{ t: 'toilet' }, { t: 'toilet' }],
  furn: [{}, {}, {}],
  analysis: { regions: [{ type: 'table', box: [0, 0, 1, 1] }, { type: 'title', box: [0, 0, 1, 1] }] },
};

/* ===== 空・欠損入力でも落ちない ===== */

test('空の入力でも落ちない（既定値はJWW・0件・根拠なし）', () => {
  const r = buildDrawInfo({});
  assert.equal(r.fileType, 'jww');
  assert.equal(r.layerCount, 0);
  assert.equal(r.segCount, 0);
  assert.equal(r.textCount, 0);
  assert.equal(r.faceCount, 0);
  assert.equal(r.fixtureCount, 0);
  assert.equal(r.furnCount, 0);
  assert.equal(r.dims.count, 0);
  assert.equal(r.scale.source, 'none');
  assert.equal(r.scale.factor, 1);
  assert.equal(r.tables, null);
  assert.ok(r.notes.length > 0);
});

test('引数なし・nullでも落ちない', () => {
  assert.doesNotThrow(() => buildDrawInfo());
  assert.doesNotThrow(() => buildDrawInfo(null));
  assert.doesNotThrow(() => buildDrawInfo('x'));
  assert.equal(buildDrawInfo(null).dims.count, 0);
});

test('途中のフィールドだけ欠けても落ちない', () => {
  const r = buildDrawInfo({ fileName: 'a.dxf', fileType: 'dxf', layers: null, texts: null, plan: null, dims: null, dimCheck: null, symScale: null, fixtures: null, furn: null, analysis: null });
  assert.equal(r.fileType, 'dxf');
  assert.equal(r.layerCount, 0);
  assert.equal(r.segCount, 0);
  assert.equal(r.tables, null);
});

/* ===== JWW（dims 0件） ===== */

test('JWWは寸法オブジェクト0件＋「寸法オブジェクトなし」の注記', () => {
  const r = buildDrawInfo(base);
  assert.equal(r.dims.count, 0);
  assert.equal(r.dims.checked, 0);
  assert.equal(r.dims.median, null);
  assert.ok(r.notes.some(n => n.includes('寸法オブジェクトなし')));
  assert.ok(r.notes.some(n => n.includes('JWW')));
});

test('全線の本数があればそれを線の本数にする（plan.segs より優先）', () => {
  const r = buildDrawInfo({ ...base, allSegCount: 17342 });
  assert.equal(r.segCount, 17342);
  assert.equal(r.planSegCount, 2);
  assert.ok(!r.notes.some(n => n.includes('区画探しの線プール')));
});

test('全線の本数が無ければ plan.segs に落ちて注記を残す', () => {
  const r = buildDrawInfo(base);
  assert.equal(r.segCount, 2);
  assert.equal(r.planSegCount, 2);
  assert.ok(r.notes.some(n => n.includes('区画探しの線プール')));
});

test('全線の本数が0・負・NaNの時は plan.segs に落ちる', () => {
  assert.equal(buildDrawInfo({ ...base, allSegCount: 0 }).segCount, 2);
  assert.equal(buildDrawInfo({ ...base, allSegCount: -5 }).segCount, 2);
  assert.equal(buildDrawInfo({ ...base, allSegCount: NaN }).segCount, 2);
});

test('JWWでも線・面・器具・家具・文字の件数は数える', () => {
  const r = buildDrawInfo(base);
  assert.equal(r.segCount, 2);
  assert.equal(r.faceCount, 2);
  assert.equal(r.fixtureCount, 2);
  assert.equal(r.furnCount, 3);
  assert.equal(r.textCount, 2);
  assert.equal(r.textJoined, 'LDK便所');
  assert.equal(r.layerCount, 2);
  assert.deepEqual(r.layers[0], { layer: '壁', n: 120, len: 5000 });
  assert.equal(r.tables, 1);
});

/* ===== DXF（dimsあり） ===== */

const dxfDims = [
  { type: 'linear', value: 1000, text: '1000', p1: { x: 0, y: 0 }, p2: { x: 1000, y: 0 } },
  { type: 'linear', value: 2000, text: '2000', p1: { x: 0, y: 0 }, p2: { x: 2000, y: 0 } },
  { type: 'aligned', value: 1500, text: '1500', p1: { x: 0, y: 0 }, p2: { x: 1500, y: 0 } },
];

test('DXFはdims.lengthが寸法オブジェクトの件数', () => {
  const r = buildDrawInfo({ ...base, fileType: 'dxf', dims: dxfDims, dimCheck: { n: 3, median: 1, outliers: [], edited: [] }, symScale: { factor: 1, source: 'dims', n: 3, spread: 0 } });
  assert.equal(r.dims.count, 3);
  assert.equal(r.dims.checked, 3);
  assert.equal(r.dims.median, 1);
  assert.equal(r.dims.outliers, 0);
  assert.ok(!r.notes.some(n => n.includes('寸法オブジェクトなし')));
});

test('DXFで外れた寸法がある時はoutliersの件数を出す', () => {
  const r = buildDrawInfo({ ...base, fileType: 'dxf', dims: dxfDims, dimCheck: { n: 3, median: 1, outliers: [dxfDims[0]], edited: [] } });
  assert.equal(r.dims.outliers, 1);
});

test('DXFでも寸法が無ければ0件＋注記', () => {
  const r = buildDrawInfo({ ...base, fileType: 'dxf', dims: [], dimCheck: null });
  assert.equal(r.dims.count, 0);
  assert.ok(r.notes.some(n => n.includes('DIMENSION')));
});

/* ===== 縮尺の出所（dims / symbols / なし） ===== */

test('縮尺の出所がdimsの時はsource=dims', () => {
  const r = buildDrawInfo({ ...base, symScale: { factor: 0.5, source: 'dims', n: 12, spread: 0 } });
  assert.equal(r.scale.source, 'dims');
  assert.equal(r.scale.factor, 0.5);
  assert.equal(r.scale.n, 12);
});

test('縮尺の出所がsymbolsの時はsource=symbols＋未検証の注記', () => {
  const r = buildDrawInfo({ ...base, symScale: { factor: 2, source: 'symbols', n: 6, spread: 0.01 } });
  assert.equal(r.scale.source, 'symbols');
  assert.equal(r.scale.factor, 2);
  assert.ok(r.notes.some(n => n.includes('推定')));
});

test('縮尺の根拠が無い時はsource=none・factor=1＋仮置きの注記', () => {
  const r = buildDrawInfo({ ...base, symScale: { factor: 1, source: null, n: 0, spread: null, why: '便器の標本が無い' } });
  assert.equal(r.scale.source, 'none');
  assert.equal(r.scale.factor, 1);
  assert.equal(r.scale.why, '便器の標本が無い');
  assert.ok(r.notes.some(n => n.includes('仮置き')));
});

test('手入力の時はsource=user', () => {
  const r = buildDrawInfo({ ...base, symScale: { factor: 0.02, source: 'user', n: 0, spread: null } });
  assert.equal(r.scale.source, 'user');
  assert.equal(r.scale.factor, 0.02);
});

/* ===== 表示関数 infoBlock（zoneentries.test.mjs と同じ抜き出し方式） ===== */

const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../js/project.js'), 'utf8');
const m = src.match(/function infoBlock\(d\) \{[\s\S]*?\n\}/);
assert(m, 'infoBlock の原文が見つからない');
/* infoBlock は表示OFFグループの行を groupDiagInfoLine に任せているため、
 * 抜き出しの評価スコープに groupDiagInfoLine も一緒に入れる */
const mG = src.match(/function groupDiagInfoLine\(d\) \{[\s\S]*?\n\}/);
assert(mG, 'groupDiagInfoLine の原文が見つからない');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtFactor = v => String(Number(v.toPrecision(3)));
const infoBlock = new Function('esc', 'fmtFactor', `${mG[0]}; ${m[0]}; return infoBlock;`)(esc, fmtFactor);

test('infoBlock：drawInfoが無ければ空文字（古い保存では出さない）', () => {
  assert.equal(infoBlock({}), '');
  assert.equal(infoBlock(null), '');
  assert.equal(infoBlock({ plan: {} }), '');
});

test('infoBlock：JWWは「寸法オブジェクトなし」と出す', () => {
  const h = infoBlock({ drawInfo: buildDrawInfo(base) });
  assert.ok(h.includes('JWW'));
  assert.ok(h.includes('寸法オブジェクトなし'));
  assert.ok(h.includes('線 2本'));
  assert.ok(h.includes('レイヤー 2件'));
  assert.ok(h.includes('文字 2件'));
  assert.ok(h.includes('表 1件'));
  assert.ok(h.includes('縮尺の根拠がありません'));
});

test('infoBlock：DXFの寸法ありは件数と答え合わせを出す', () => {
  const h = infoBlock({ drawInfo: buildDrawInfo({ ...base, fileType: 'dxf', dims: dxfDims, dimCheck: { n: 3, median: 1, outliers: [], edited: [] }, symScale: { factor: 1, source: 'dims', n: 3, spread: 0 } }) });
  assert.ok(h.includes('DXF'));
  assert.ok(h.includes('寸法オブジェクト 3件'));
  assert.ok(h.includes('寸法3件で照合'));
});

test('infoBlock：symbols由来は「推定」と出し、寸法の答え合わせとは言わない', () => {
  const h = infoBlock({ drawInfo: buildDrawInfo({ ...base, symScale: { factor: 2, source: 'symbols', n: 6, spread: 0.01 } }) });
  assert.ok(h.includes('便器6件の大きさから推定'));
  assert.ok(!h.includes('寸法6件で照合'));
});

test('infoBlock：groupDiagがあれば表示OFFグループの行を出す。無ければ出さない', () => {
  const h = infoBlock({ drawInfo: buildDrawInfo(base), groupDiag: { offGroups: [{ gi: 1, layer: '0-1', textCount: 327, segCount: 693, segLen: 100, roomNames: ['社長室', '総務部'], roomNameCount: 14, tableLabel: '収納量表', tableHints: [], furnNames: [], furnCount: 8 }], diagnostics: [], notes: [] } });
  assert.ok(h.includes('表示OFFのグループ 327文字・部屋名14種'));
  const h2 = infoBlock({ drawInfo: buildDrawInfo(base) });
  assert.ok(!h2.includes('表示OFFのグループ'));
});
