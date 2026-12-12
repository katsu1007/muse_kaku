/* vectorScan（sw.107・js/vectorscan.js）のテスト。
 * 実行：node --test tests/review107.test.mjs
 * 合成の器具（外枠＋内側の楕円＋水栓の線）で測る。形の一致は第二の意見だけ
 * （KAKUの器具の数・見積の数量には使わない）という決めを、合成でも確かめる。
 * 辞書の突き合わせは、箱の寸法で決めるスタブ（classify）で代用する。
 * 実図面での動き（sample3・sample4）は VERIFY_2026-12-12.md を見ること。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measureVectorScan, vectorScanFor } from '../js/vectorscan.js';

/* カウンターの形：外枠＋内側の楕円（ボウル）＋水栓の線。中心 (cx, cy)、寸法 w×h（m） */
const counterSegs = (cx, cy, w = 0.59, h = 0.824) => {
  const segs = [
    [cx - w / 2, cy - h / 2, cx + w / 2, cy - h / 2],
    [cx + w / 2, cy - h / 2, cx + w / 2, cy + h / 2],
    [cx + w / 2, cy + h / 2, cx - w / 2, cy + h / 2],
    [cx - w / 2, cy + h / 2, cx - w / 2, cy - h / 2],
  ];
  const rx = w * 0.28, ry = h * 0.18;
  for (let i = 0; i < 16; i++) {
    const a1 = i * Math.PI / 8, a2 = (i + 1) * Math.PI / 8;
    segs.push([cx + rx * Math.cos(a1), cy + ry * Math.sin(a1), cx + rx * Math.cos(a2), cy + ry * Math.sin(a2)]);
  }
  segs.push([cx - w * 0.1, cy - h / 2, cx - w * 0.1, cy - h * 0.32]);
  return segs;
};
/* ただの四角（内側の線なし）。中心 (cx, cy)、寸法 w×h（m） */
const rectSegs = (cx, cy, w, h) => [
  [cx - w / 2, cy - h / 2, cx + w / 2, cy - h / 2],
  [cx + w / 2, cy - h / 2, cx + w / 2, cy + h / 2],
  [cx + w / 2, cy + h / 2, cx - w / 2, cy + h / 2],
  [cx - w / 2, cy + h / 2, cx - w / 2, cy - h / 2],
];
const boxOf = (cx, cy, w, h) => [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
/* 辞書のスタブ：ヒントの箱の寸法（mm）で種類を返す。無ければ unknown */
const dictBySize = new Map([
  ['590x824', { verdict: 'hit', category: '洗面器', score: 0.95 }],
  ['500x1200', { verdict: 'hit', category: '洗面器', score: 0.95 }],
  ['485x1228', { verdict: 'hit', category: '洗面器', score: 0.97 }],
  ['1012x550', { verdict: 'hit', category: '洗面器', score: 0.93 }],
  ['1200x700', { verdict: 'hit', category: '机・デスク', score: 0.98 }],
  ['700x900', { verdict: 'hit', category: '机・デスク', score: 0.96 }],
  ['300x300', { verdict: 'hit', category: '流し・SK', score: 0.99 }],
]);
const classify = (box, feat, src, hintBox) => {
  const b = hintBox || box;
  const key = `${Math.round(Math.abs(b[2] - b[0]) * 1000)}x${Math.round(Math.abs(b[3] - b[1]) * 1000)}`;
  return dictBySize.get(key) || { verdict: 'unknown', category: null, score: 0 };
};
const typeOf = c => (c === '洗面器' ? 'counter' : c === '机・デスク' ? 'desk' : c === '流し・SK' ? 'sink' : c);

test('同じ形・同じ寸法のカウンターが別の場所にあれば、確認＋拾い漏れの候補になる', () => {
  const vs = measureVectorScan({
    segs: [...counterSegs(0, 0), ...counterSegs(3, 0)],
    seeds: [{ box: boxOf(0, 0, 0.59, 0.824), type: 'counter', index: 0 }],
    clusters: [{ b: boxOf(3, 0, 0.59, 0.824) }],
    classify, typeOf,
  });
  assert.ok(vs);
  assert.equal(vs.counts.confirmed, 1, '種その物が確認されるはず');
  assert.equal(vs.counts.missed, 1, '別の場所の同じ形が拾い漏れの候補になるはず');
  assert.equal(vs.missedAll.length, 1);
  assert.equal(vs.missedAll[0].chamfer, 0, '同じ形はシャンファー距離 0 のはず');
  assert.equal(vs.missedAll[0].dictCategory, '洗面器');
  assert.equal(vs.seeds[0].hitCount, 2);
});

test('寸法の帯：少し違う寸法（485×1228）・回転した寸法（1012×550）は当たる', () => {
  const vs = measureVectorScan({
    segs: [...counterSegs(0, 0, 0.5, 1.2), ...counterSegs(3, 0, 0.485, 1.228), ...counterSegs(6, 0, 1.012, 0.55)],
    seeds: [{ box: boxOf(0, 0, 0.5, 1.2), type: 'counter', index: 0 }],
    clusters: [{ b: boxOf(3, 0, 0.485, 1.228) }, { b: boxOf(6, 0, 1.012, 0.55) }],
    classify, typeOf,
  });
  assert.ok(vs);
  /* 485×1228 は 0.97／1.02倍、1012×550 は回転して 1.10／0.84倍で帯に入る。
   * 種その物は辞書が hit のため確認、ほかの2件は拾い漏れの候補になる */
  assert.equal(vs.counts.confirmed, 1);
  assert.equal(vs.counts.missed, 2, `帯の中の2件が拾い漏れになるはず（${vs.counts.missed}件）`);
  const transforms = vs.seeds[0].hits.map(h => h.transform).sort();
  assert.ok(transforms.some(t => t.startsWith('90') || t.startsWith('270')), `回転した物が90°か270°で当たるはず：${transforms.join(',')}`);
});

test('寸法の帯：帯の外（737×671 は 500×1200 の 0.61倍）は当たらない', () => {
  const vs = measureVectorScan({
    segs: [...counterSegs(0, 0, 0.5, 1.2), ...counterSegs(3, 0, 0.737, 0.671)],
    seeds: [{ box: boxOf(0, 0, 0.5, 1.2), type: 'counter', index: 0 }],
    clusters: [{ b: boxOf(3, 0, 0.737, 0.671) }],
    classify, typeOf,
  });
  assert.ok(vs);
  assert.equal(vs.counts.missed, 0, '帯の外の物は拾い漏れにならないはず');
  assert.equal(vs.seeds[0].hitCount, 1, '種その物だけがヒットのはず');
});

test('辞書の突き合わせ：形が似ていても種類が違う物（机）は通さない', () => {
  const vs = measureVectorScan({
    segs: [...counterSegs(0, 0), ...rectSegs(3, 0, 0.7, 0.9)],
    seeds: [{ box: boxOf(0, 0, 0.59, 0.824), type: 'counter', index: 0 }],
    clusters: [{ b: boxOf(3, 0, 0.7, 0.9) }],
    classify, typeOf,
  }, { debug: true });
  assert.ok(vs);
  assert.equal(vs.counts.missed, 0, '机はカウンターの拾い漏れにならないはず');
  const row = vs.seeds[0].candRows.find(r => r.isFixture === false);
  assert.ok(row, '机の候補の行があるはず');
  assert.equal(row.reject, 'dict', `机は辞書で落ちるはず（${row.reject}）`);
  assert.ok(row.chamfer !== null && row.chamfer <= 0.08, `机のシャンファー ${row.chamfer} は形だけでは通るはず（辞書が落とす）`);
});

test('接戦は確定にしない：種その物の辞書が near なら裏付けあり（supported）で、疑いにしない', () => {
  const nearClassify = (box, feat, src, hintBox) => {
    const b = hintBox || box;
    const key = `${Math.round(Math.abs(b[2] - b[0]) * 1000)}x${Math.round(Math.abs(b[3] - b[1]) * 1000)}`;
    if (key === '590x824') return { verdict: 'near', category: '洗面器', score: 0.98, secondScore: 0.95 };
    return classify(box, feat, src, hintBox);
  };
  const vs = measureVectorScan({
    segs: [...counterSegs(0, 0), ...counterSegs(3, 0)],
    seeds: [{ box: boxOf(0, 0, 0.59, 0.824), type: 'counter', index: 0 }],
    clusters: [{ b: boxOf(3, 0, 0.59, 0.824) }],
    classify: nearClassify, typeOf,
  });
  assert.ok(vs);
  assert.equal(vs.counts.confirmed, 0, '接戦では確認にならないはず');
  assert.equal(vs.counts.suspects, 0, '接戦は疑いにもならないはず');
  assert.equal(vs.counts.supported, 1, '接戦で同じ種類なら裏付けありのはず');
  assert.equal(vs.seeds[0].supportedWhy, 'dict-near');
  /* 別の場所の同じ形は、辞書が near のため拾い漏れにはならない（確かでない物は数えない） */
  assert.equal(vs.counts.missed, 0);
});

test('数えすぎの疑い：形の一致が無く辞書も種類を確かめられない種は疑いになる', () => {
  const vs = measureVectorScan({
    segs: [...rectSegs(0, 0, 1.2, 0.7)],
    seeds: [{ box: boxOf(0, 0, 1.2, 0.7), type: 'counter', index: 0 }],
    clusters: [],
    classify: () => ({ verdict: 'unknown', category: null, score: 0 }),
    typeOf,
  });
  assert.ok(vs);
  assert.equal(vs.counts.confirmed, 0);
  assert.equal(vs.counts.suspects, 1);
  assert.equal(vs.seeds[0].suspectWhy, 'dict-unknown');
});

test('同じ物の2回数え：中心が 0.1m 以内のヒットは1つにまとまる', () => {
  const vs = measureVectorScan({
    segs: [...counterSegs(0, 0), ...counterSegs(0.08, 0)],
    seeds: [{ box: boxOf(0, 0, 0.59, 0.824), type: 'counter', index: 0 }],
    clusters: [{ b: boxOf(0.08, 0, 0.59, 0.824) }],
    classify, typeOf,
  });
  assert.ok(vs);
  assert.equal(vs.counts.merged, 1, `0.08m 離れた2件は1つにまとまるはず（${vs.counts.merged}件）`);
  assert.equal(vs.seeds[0].hitCount, 1);
});

test('測れない種：輪郭が無い箱は noOutline、種類が決まらない種は noKind（疑いではない）', () => {
  const vs = measureVectorScan({
    segs: [...counterSegs(0, 0)],
    seeds: [
      { box: boxOf(0, 0, 0.59, 0.824), type: 'counter', index: 0 },
      { box: boxOf(5, 5, 0.5, 0.5), type: 'counter', index: 1 },
      { box: boxOf(0, 0, 0.59, 0.824), type: 'other', index: 2 },
    ],
    clusters: [],
    classify, typeOf,
  });
  assert.ok(vs);
  assert.equal(vs.counts.noOutline, 1, '線の無い箱は noOutline');
  assert.equal(vs.counts.noKind, 1, '種類 other は noKind');
  assert.equal(vs.counts.suspects, 0, '測れなかった種は疑いにしない');
  assert.equal(vs.seeds[1].unmeasuredWhy, 'noOutline');
  assert.equal(vs.seeds[2].unmeasuredWhy, 'noKind');
});

test('文脈の絞り込み：表の中の拾い漏れ候補は落とす', () => {
  const vs = measureVectorScan({
    segs: [...counterSegs(0, 0), ...counterSegs(3, 0)],
    seeds: [{ box: boxOf(0, 0, 0.59, 0.824), type: 'counter', index: 0 }],
    clusters: [{ b: boxOf(3, 0, 0.59, 0.824) }],
    excludeBoxes: [[2.5, -0.5, 3.5, 0.5]],
    classify, typeOf,
  });
  assert.ok(vs);
  assert.equal(vs.counts.missed, 0, '表の中の候補は拾い漏れにならないはず');
  assert.equal(vs.counts.tableReject, 1);
});

test('文脈の絞り込み：部屋の種類が合わない拾い漏れ候補は落とし、合う部屋は通す', () => {
  const face = (x0, y0, x1, y1, name) => ({ poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], name });
  const base = {
    segs: [...counterSegs(0, 0), ...counterSegs(3, 0)],
    seeds: [{ box: boxOf(0, 0, 0.59, 0.824), type: 'counter', index: 0 }],
    clusters: [{ b: boxOf(3, 0, 0.59, 0.824) }],
    classify, typeOf,
  };
  const office = measureVectorScan({ ...base, faces: [face(2, -1, 4, 1, '事務室')] });
  assert.equal(office.counts.missed, 0, '事務室のカウンターは拾い漏れにならないはず');
  assert.equal(office.counts.roomReject, 1);
  const toilet = measureVectorScan({ ...base, faces: [face(2, -1, 4, 1, 'トイレ')] });
  assert.equal(toilet.counts.missed, 1, 'トイレのカウンターは拾い漏れになるはず');
});

test('文脈の絞り込み：辺を共有する隣が3つ以上ある拾い漏れ候補は格子のセルとして落とす', () => {
  const vs = measureVectorScan({
    segs: [...counterSegs(0, 0), ...counterSegs(3, 0)],
    seeds: [{ box: boxOf(0, 0, 0.59, 0.824), type: 'counter', index: 0 }],
    clusters: [
      { b: boxOf(3, 0, 0.59, 0.824) },
      { b: [3.295, -0.412, 3.885, 0.412] },
      { b: [2.41, -0.412, 2.705, 0.412] },
      { b: [2.705, 0.412, 3.295, 1.236] },
    ],
    classify, typeOf,
  });
  assert.ok(vs);
  assert.equal(vs.counts.missed, 0, '格子のセルは拾い漏れにならないはず');
  assert.equal(vs.counts.gridReject, 1);
});

test('拾い漏れの候補は種をまたいで同じ場所を1つにまとめる', () => {
  const vs = measureVectorScan({
    segs: [...counterSegs(0, 0), ...counterSegs(3, 0), ...counterSegs(6, 0)],
    seeds: [
      { box: boxOf(0, 0, 0.59, 0.824), type: 'counter', index: 0 },
      { box: boxOf(6, 0, 0.59, 0.824), type: 'counter', index: 1 },
    ],
    clusters: [{ b: boxOf(3, 0, 0.59, 0.824) }],
    classify, typeOf,
  });
  assert.ok(vs);
  assert.equal(vs.counts.missed, 1, '2つの種が同じ場所を見つけても拾い漏れは1件のはず');
  assert.deepEqual(vs.missedAll[0].seeds, [0, 1]);
});

test('測る物が無い時は null（線なし・種なし）', () => {
  assert.equal(measureVectorScan({ segs: [], seeds: [{ box: boxOf(0, 0, 0.59, 0.824), type: 'counter' }] }), null);
  assert.equal(measureVectorScan({ segs: counterSegs(0, 0), seeds: [] }), null);
  assert.equal(measureVectorScan({}), null);
});

test('vectorScanFor：読み込み時の d.vectorScan があればそれを返し、無ければ null（作り直さない）', () => {
  const cached = { counts: { seeds: 3 } };
  assert.equal(vectorScanFor({ vectorScan: cached }), cached);
  assert.equal(vectorScanFor({ plan: { segs: counterSegs(0, 0) } }), null);
  assert.equal(vectorScanFor(null), null);
});

/* ===== vectorScanRowsHtml の抜き出し（review106 の magicFillRowsHtml と同じ方式） ===== */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const here = dirname(fileURLToPath(import.meta.url));
const projSrc = readFileSync(join(here, '../js/project.js'), 'utf8');
const vsStart = projSrc.indexOf('function vectorScanRowsHtml(d) {');
assert(vsStart >= 0, 'vectorScanRowsHtml の原文が見つからない');
const vsEnd = projSrc.indexOf('\n/* 取り込み時の診断表示', vsStart);
assert(vsEnd > vsStart, 'vectorScanRowsHtml の終わりが見つからない');
const vectorScanRowsHtml = new Function('esc', 'vectorScanFor', 'FIX_NAMES',
  projSrc.slice(vsStart, vsEnd).replace(/\s+$/, '') + '; return vectorScanRowsHtml;')(
  /* js/ui.js の esc と同じ（& < > " ' を逃がす） */
  s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  vectorScanFor,
  { counter: 'カウンター', sink: '流し・SK', toilet: '洋式大便器' });

const fakeScan = (over = {}) => ({
  counts: {
    seeds: 3, withTemplate: 2, noOutline: 1, noKind: 0,
    confirmed: 1, supported: 1, suspects: 1, missed: 1, ...over.counts,
  },
  missedAll: over.missedAll ?? [{
    centre: [3, 0], box: [2.705, -0.412, 3.295, 0.412], sizeMm: [590, 824],
    chamfer: 0, dictCategory: '洗面器', dictScore: 0.95, room: 'トイレ', textHit: false,
    seed: 0, key: 'counter', seeds: [0], keys: ['counter'],
  }],
  seeds: over.seeds ?? [
    { index: 0, type: 'counter', key: 'counter', sizeMm: [590, 824], confirmed: true, supported: false, suspect: false, suspectWhy: null },
    { index: 1, type: 'counter', key: 'counter', sizeMm: [500, 1200], confirmed: false, supported: true, supportedWhy: 'shape-elsewhere', suspect: false, suspectWhy: null },
    { index: 2, type: 'counter', key: 'counter', sizeMm: [1793, 550], confirmed: false, supported: false, suspect: true, suspectWhy: 'dict-unknown', selfDict: null },
  ],
  notes: [],
});

test('vectorScanRowsHtml：要約＋拾い漏れの候補・数えすぎの疑いを出す', () => {
  const html = vectorScanRowsHtml({ vectorScan: fakeScan() });
  assert.match(html, /形の一致の答え合わせ：<b>3件<\/b>の器具を種にしました/);
  assert.match(html, /確認 1・裏付けあり 1・数えすぎの疑い 1・拾い漏れの候補 1件/);
  /* 拾い漏れの行には種類・寸法・部屋名・シャンファー距離が出る */
  assert.match(html, /洗面器/);
  assert.match(html, /590×824mm/);
  assert.match(html, /トイレ/);
  assert.match(html, /シャンファー 0/);
  /* 数えすぎの疑いの行には種類・寸法・理由が出る */
  assert.match(html, /1793×550mm/);
  assert.match(html, /形の一致が無く、辞書でも種類が確かめられませんでした/);
  /* KAKUの数は変えていないことが書いてある */
  assert.match(html, /KAKUの器具の数・見積の数量は変えていません/);
  /* 確認・裏付けありの種は行にならない（件数だけ） */
  assert.doesNotMatch(html, /500×1200mm/);
});

test('vectorScanRowsHtml：辞書で別の種類と判定された疑いは、その種類を出す', () => {
  const html = vectorScanRowsHtml({
    vectorScan: fakeScan({
      seeds: [
        { index: 0, type: 'counter', key: 'counter', sizeMm: [600, 707], confirmed: false, supported: false, suspect: true, suspectWhy: 'dict-hit-other', selfDict: { verdict: 'hit', category: 'キッチン・洗濯設備', score: 0.95 } },
      ],
      missedAll: [],
      counts: { seeds: 1, withTemplate: 1, noOutline: 0, noKind: 0, confirmed: 0, supported: 0, suspects: 1, missed: 0 },
    }),
  });
  assert.match(html, /辞書では別の種類（キッチン・洗濯設備）と判定されました/);
});

test('vectorScanRowsHtml：vectorScan が無い古い保存では何も出さない', () => {
  assert.equal(vectorScanRowsHtml({}), '');
  assert.equal(vectorScanRowsHtml({ vectorScan: null }), '');
});

test('vectorScanRowsHtml：表示は esc() 済み（部屋名・種類の < を逃がす）', () => {
  const html = vectorScanRowsHtml({
    vectorScan: fakeScan({
      missedAll: [{
        centre: [3, 0], box: [2.705, -0.412, 3.295, 0.412], sizeMm: [590, 824],
        chamfer: 0, dictCategory: '洗面器<script>', dictScore: 0.95, room: 'トイレ<x>', textHit: false,
        seed: 0, key: 'counter', seeds: [0], keys: ['counter'],
      }],
    }),
  });
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /トイレ&lt;x&gt;/);
});
