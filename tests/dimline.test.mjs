/* 寸法線の見分け（js/dimline.js）と、家具の接触判定での無視の組み込み。
 * 決めの出典：work/dimline_2026-12-16/ と work/dimline_general_2026-12-16/ の実測。
 * 線プールからは外さず、集まり分けの橋にしないだけ、を確かめる */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { detectDimLines } from '../js/dimline.js';
import { detectFurniture } from '../js/furndetect.js';
import { computeZones } from '../js/zones.js';

const rect = (x, y, w, h) => [
  [x, y, x + w, y], [x + w, y, x + w, y + h], [x + w, y + h, x, y + h], [x, y + h, x, y]
];

test('A：純数値テキストと長さが一致する水平線を寸法線と判定する', () => {
  const segs = [[0, 0, 1.2, 0], [0, 1, 1.2, 1], [5, 5, 6, 5]];
  const dim = detectDimLines(segs, [{ t: '1200', x: 0.6, y: 0.1 }]);
  assert.deepEqual([...dim], [0]); /* 中点が文字に近い方だけ */
});

test('A：カンマ付き・全角の数値も読む。300mm未満と数値でない文字は対象外', () => {
  const segs = [[0, 0, 3.64, 0], [0, 2, 0.25, 2], [0, 4, 2.7, 4]];
  const dim = detectDimLines(segs, [
    { t: '3,640', x: 1.8, y: 0.1 },
    { t: '250', x: 0.1, y: 2.1 },
    { t: 'CH=2,700', x: 1.3, y: 4.1 },
  ]);
  assert.deepEqual([...dim], [0]);
  const zen = detectDimLines([[0, 0, 1.05, 0]], [{ t: '１，０５０', x: 0.5, y: 0.1 }]);
  assert.deepEqual([...zen], [0]);
});

test('A：中点が文字から0.6mより遠い線は拾わない。寸法文字が無ければ0件', () => {
  const segs = [[0, 0, 1.2, 0]];
  assert.equal(detectDimLines(segs, [{ t: '1200', x: 5, y: 5 }]).size, 0);
  assert.equal(detectDimLines(segs, [{ t: '会議室', x: 0.6, y: 0 }]).size, 0);
  assert.equal(detectDimLines(segs, []).size, 0);
  assert.equal(detectDimLines([], [{ t: '1200', x: 0, y: 0 }]).size, 0);
});

test('B：同一直線上で重なる線（合計寸法の重複）も寸法線にする', () => {
  const segs = [[0, 0, 1.2, 0], [0, 0, 3.6, 0], [0, 0.5, 3.6, 0.5]];
  const dim = detectDimLines(segs, [{ t: '1200', x: 0.6, y: 0.1 }]);
  assert.ok(dim.has(0) && dim.has(1) && !dim.has(2));
});

test('C：端部のティックを拾う。0.1m超で寸法線と平行な線は拾わない（棚の縁対策）', () => {
  const segs = [
    [0, 0, 1.2, 0],          /* 本体 */
    [0, -0.05, 0, 0.05],     /* ティック（垂直・0.1m） */
    [1.2, -0.02, 1.2, 0.28], /* ティック（垂直・0.3m、端点が本体の端の近く） */
    [0, 0.03, 0.4, 0.03],    /* 平行な0.4m線：端点は近いが拾わない（同一直線の許容0.02の外） */
    [3, 3, 3, 3.1],          /* 遠い短線 */
  ];
  const dim = detectDimLines(segs, [{ t: '1200', x: 0.6, y: 0.1 }]);
  assert.ok(dim.has(0) && dim.has(1) && dim.has(2));
  assert.ok(!dim.has(3) && !dim.has(4));
});

test('家具検出：寸法線で壁とつながった机は、寸法線を無視すると候補になる', () => {
  /* 壁（長い線の集まり）＋机1.6×0.8＋机の角から壁への寸法線（長さ1.2m・文字1200） */
  const wall = [...rect(0, 0, 8, 5), [0, 0, 8, 0], [0, 5, 8, 5]];
  const desk = rect(2, 2, 1.6, 0.8);
  const dimLine = [[2, 2, 0.8, 2]]; /* 机の左下の角から左へ1.2m。端は壁の線には届かない */
  const segs = [...wall, ...desk, ...dimLine];
  const texts = [{ t: '1200', x: 1.4, y: 2.1 }];
  const dimSegs = detectDimLines(segs, texts);
  assert.ok(dimSegs.has(segs.length - 1));
  const withDim = detectFurniture(segs, [], [], { dimSegs });
  const deskCand = withDim.find(c => Math.abs(c.b[0] - 2) < 0.01 && Math.abs(c.b[1] - 2) < 0.01);
  assert.ok(deskCand, '寸法線を無視すれば机が候補になる');
  assert.equal(deskCand.long, 1600);
  /* 寸法線自体は家具候補にならない */
  assert.ok(!withDim.some(c => c.long === 1200 && c.short < 100));
});

test('家具検出：長辺が寸法線と重なるカウンターは候補に残る（江南 986×6490 型）', () => {
  /* カウンター 0.986×6.49。長辺2本（x=0 と x=0.334）が寸法線「6,490」「6,350」。
   * 寸法線を線ごと除くと上下の辺だけが残って候補が消えた（2026-12-16 実測） */
  const segs = [
    [0, 0, 0.986, 0], [0, 6.49, 0.986, 6.49],          /* 上下の辺 */
    [0, 0, 0, 6.49],                                     /* 長辺＝寸法線 6,490 */
    [0.334, 0.14, 0.986, 0.14], [0.334, 0, 0.334, 0.14], /* 段差 */
    [0.334, 6.49, 0.986, 6.49],
    [0.334, 0.14, 0.334, 6.49],                          /* 内側の長辺＝寸法線 6,350 */
  ];
  const texts = [{ t: '6,490', x: -0.02, y: 3.2 }, { t: '6,350', x: 0.31, y: 3.3 }];
  const dimSegs = detectDimLines(segs, texts);
  assert.ok(dimSegs.has(2) && dimSegs.has(6));
  const furn = detectFurniture(segs, [], [], { dimSegs });
  const cand = furn.find(c => c.long === 6490 && c.short === 986);
  assert.ok(cand, 'カウンターが候補に残る');
});

test('家具検出：候補の中の寸法線は dividers に数える（日本モウルド 930×2648 型）', () => {
  /* 机 0.93×2.648 の中に、端点が机の線に触れない寸法線が1本ある。
   * 寸法線を線ごと除くと dividers が1→0になって机 hit が落ちた（2026-12-16 実測） */
  const desk = rect(0, 0, 2.648, 0.93);
  const dimLine = [[0.5, 0.465, 1.7, 0.465]]; /* 長さ1.2m・文字1200。端点は机の辺に触れない */
  const segs = [...desk, ...dimLine];
  const dimSegs = detectDimLines(segs, [{ t: '1200', x: 1.1, y: 0.55 }]);
  assert.ok(dimSegs.has(segs.length - 1));
  const furn = detectFurniture(segs, [], [], { dimSegs });
  const cand = furn.find(c => c.long === 2648 && c.short === 930);
  assert.ok(cand, '机が候補になる');
  assert.ok(cand.dividers >= 1, '中の寸法線が dividers に数えられる');
});

test('ゾーン：従来の壁格子にいた寸法線は壁として残り、領域を分ける', () => {
  /* 外枠 12×5 を寸法線（x=4 の仕切り、長さ5m・文字5000）が分ける。
   * 寸法線を壁格子から外すと領域が合体して名前が全体に広がった
   * （日本モウルドの巨大ゾーン化、2026-12-16 実測） */
  const wall = rect(0, 0, 12, 5);
  /* 仕切りの寸法線。端点が壁の線の端点とつながるよう、上下の辺に沿う線も置く
   * （実図面ではティックや補助線経由で壁の集まりに入っていた） */
  const partition = [[4, 0, 4, 5], [0, 0, 4, 0], [0, 5, 4, 5]];
  const segs = [...wall, ...partition];
  const faces = [
    { i: 1, poly: [[0, 0], [4, 0], [4, 5], [0, 5]], cx: 2, cy: 2.5, area: 20 },
    { i: 2, poly: [[4, 0], [12, 0], [12, 5], [4, 5]], cx: 8, cy: 2.5, area: 40 },
  ];
  const zones = computeZones({ segs, faces, texts: [{ t: '5000', x: 4.1, y: 2.5 }, { t: '会議室', x: 2, y: 2.5 }] });
  const named = zones.find(z => z.name === '会議室');
  assert.ok(named, '会議室ゾーンがある');
  assert.deepEqual(named.faces, [1], '会議室は左の区画だけ（右を吸わない）');
});

test('ゾーン：寸法線は橋にしないが、壁の線としては残る（diag に件数）', () => {
  const wall = rect(0, 0, 8, 5);
  const desk = rect(2, 2, 1.6, 0.8);
  const dimLine = [[2, 2, 0.8, 2]];
  const segs = [...wall, ...desk, ...dimLine];
  const faces = [{ i: 1, poly: [[0, 0], [8, 0], [8, 5], [0, 5]], cx: 4, cy: 2.5 }];
  const diag = [];
  const zones = computeZones({ segs, faces, texts: [{ t: '1200', x: 1.4, y: 2.1 }, { t: '会議室', x: 4, y: 4 }], diag });
  assert.ok(diag.some(d => d.dimLines === 1));
  assert.ok(zones.length >= 1);
});

test('エンジン：rgDimLines が両エンジンに同一で入っている', () => {
  const js = fs.readFileSync(new URL('../js/kaku-engine.html', import.meta.url), 'utf8');
  const old = fs.readFileSync(new URL('../old/index.html', import.meta.url), 'utf8');
  const m = old.match(/const INLINE_ENGINE_B64='([^']+)'/);
  const emb = Buffer.from(m[1], 'base64').toString('utf8');
  const grab = s => {
    const a = s.indexOf('function rgDimLines(ids){');
    const b = s.indexOf('function rgSingleLines(){');
    assert.ok(a >= 0 && b > a, 'rgDimLines が見つからない');
    return s.slice(a, b);
  };
  assert.equal(grab(js), grab(emb));
  for (const s of [js, emb]) {
    assert.ok(s.includes('const dim=rgDimLines(ids);'));
    /* B案（2026-12-16）：相方判定では寸法線を無視しない（三井屋v2の男女合体対策）。
       両端接続の残しでは無視を維持する */
    assert.ok(s.includes('tl+=L[k];if(paired[k]){pl+=L[k];continue}'));
    assert.ok(!s.includes('if(dim.has(ids[k]))continue;if(paired[k])'));
    assert.ok(s.includes('if(keep[k]||dim.has(ids[k])||!(L[k]>0.02)||L[k]>1.2)continue;'));
    assert.ok(s.includes('if(j===k||!keep[j]||dim.has(ids[j]))continue;'));
  }
});
