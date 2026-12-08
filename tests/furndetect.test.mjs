/* 家具（机・椅子）の検出：線の集まりの切り出しと、辞書判定のつながりを見る */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectFurniture } from '../js/furndetect.js';
import { classifyCluster, classifySymbol } from '../js/symdict.js';

const rect = (x, y, w, h) => [
  [x, y, x + w, y], [x + w, y, x + w, y + h], [x + w, y + h, x, y + h], [x, y + h, x, y]
];
const line = (x1, y1, x2, y2) => [[x1, y1, x2, y2]];
/* 椅子：外形＋背もたれの線（直線で描かれた椅子） */
const chairLines = (x, y) => [
  ...rect(x, y, 0.48, 0.50),
  ...line(x, y + 0.40, x + 0.48, y + 0.40)
];
/* 椅子：背が円弧（短い線の連なり） */
const chairArc = (x, y) => {
  const s = [...line(x, y, x + 0.48, y), ...line(x, y, x, y + 0.35), ...line(x + 0.48, y, x + 0.48, y + 0.35)];
  const cx = x + 0.24, cy = y + 0.35, r = 0.24;
  let px = cx - r, py = cy;
  for (let k = 1; k <= 8; k++) {
    const a = Math.PI * k / 8, nx = cx - r * Math.cos(a), ny = cy + r * Math.sin(a) * 0.6;
    s.push([px, py, nx, ny]); px = nx; py = ny;
  }
  return s;
};
const verdicts = (segs, fixtures = [], doors = []) =>
  detectFurniture(segs, fixtures, doors).map(c => ({ c, r: classifyCluster(c, []) }));

test('coreTiny：中央の小円（微小線の集まり）を集まり自身の線で数える（sw.62・水栓の材料）', () => {
  /* 壁掛け洗面器の模式形：外形＋吐水口の2線＋中央の小円（48本の微小線） */
  const cx = 0.25, cy = 0.20, r = 0.028, segs = [
    [0, 0, 0.5, 0], [0.5, 0, 0.5, 0.407], [0, 0.407, 0, 0],
    /* 上面は吐水口の付け根に頂点を作って分ける（端点同士でつながる描き方にする） */
    [0, 0.407, 0.24, 0.407], [0.24, 0.407, 0.26, 0.407], [0.26, 0.407, 0.5, 0.407],
    [0.24, 0.407, 0.24, 0.23], [0.26, 0.407, 0.26, 0.23]];
  let px = cx + r, py = cy;
  for (let k = 1; k <= 48; k++) {
    const a = Math.PI * 2 * k / 48, nx = cx + r * Math.cos(a), ny = cy + r * Math.sin(a);
    segs.push([px, py, nx, ny]); px = nx; py = ny;
  }
  const cs = detectFurniture(segs, [], []);
  assert.equal(cs.length, 1);
  assert.equal(cs[0].coreTiny, 48);
  /* 小円の無い椅子は 0 */
  const plain = detectFurniture(chairLines(0, 0), [], []);
  assert.equal(plain[0].coreTiny, 0);
});

test('直線の椅子が「椅子」と判定される', () => {
  const v = verdicts(chairLines(0, 0));
  assert.equal(v.length, 1);
  assert.equal(v[0].r.verdict, 'hit');
  assert.equal(v[0].r.category, '椅子');
});

test('円弧の背の椅子も「椅子」と判定される', () => {
  const v = verdicts(chairArc(0, 0));
  assert.equal(v.length, 1);
  assert.equal(v[0].r.category, '椅子');
});

test('机が「机・デスク」と判定される', () => {
  const segs = [...rect(0, 0, 1.2, 0.7), ...line(0.1, 0.35, 1.1, 0.35)];
  const v = verdicts(segs);
  assert.equal(v.length, 1);
  assert.equal(v[0].r.category, '机・デスク');
});

test('長いベンチデスクは分割線がある時だけ「机・デスク」になる', () => {
  const dashes = [];
  for (let i = 0; i < 6; i++) dashes.push(...line(0.3 + i * 0.85, 0.7, 0.75 + i * 0.85, 0.7));
  const v = verdicts([...rect(0, 0, 5.4, 1.4), ...dashes]);
  assert.equal(v.length, 1);
  assert.equal(v[0].r.category, '机・デスク');
  /* 分割線が無い長い矩形は机と決めない */
  const v2 = verdicts(rect(0, 0, 5.4, 1.4));
  assert.ok(!v2.some(x => x.r.category === '机・デスク' && x.r.verdict === 'hit'));
  /* 寸法だけの判定（器具）ではベンチデスクに当てない */
  const r = classifySymbol({ short: 1400, long: 5400, arcShare: null, closed: null, innerClosed: null, dividers: null });
  assert.notEqual(r.result, '机・デスク');
});

test('壁のような長い線の集まりは候補にならない', () => {
  const v = verdicts(rect(0, 0, 10, 0.2));
  assert.equal(v.length, 0);
});

test('ドアの近く（扉＋円弧）は候補にならない', () => {
  const s = [];
  const cx = 0, cy = 0, r = 0.85;
  let px = cx + r, py = cy;
  for (let k = 1; k <= 6; k++) {
    const a = Math.PI / 2 * k / 6, nx = cx + r * Math.cos(a), ny = cy + r * Math.sin(a);
    s.push([px, py, nx, ny]); px = nx; py = ny;
  }
  s.push(...line(cx, cy, cx + r, cy));
  const v = verdicts(s, [], [{ c: [0, 0], m: [0.6, 0.6], r: 0.85 }]);
  assert.equal(v.length, 0);
});

test('通り芯の丸印（円＋中心の十字）は候補にならない', () => {
  const s = [];
  const cx = 0, cy = 0, r = 0.25;
  let px = cx + r, py = cy;
  for (let k = 1; k <= 36; k++) { /* 円弧はエンジンが10°刻みの短い線で渡してくる */
    const a = Math.PI * 2 * k / 36, nx = cx + r * Math.cos(a), ny = cy + r * Math.sin(a);
    s.push([px, py, nx, ny]); px = nx; py = ny;
  }
  s.push(...line(cx - r * 0.9, cy, cx + r * 0.9, cy), ...line(cx, cy - r * 0.9, cx, cy + r * 0.9));
  const v = verdicts(s);
  assert.equal(v.length, 0);
});

test('器具と重なる形は候補にならない（二重に出さない）', () => {
  const v = verdicts(chairLines(0, 0), [{ b: [-0.05, -0.05, 0.55, 0.55] }]);
  assert.equal(v.length, 0);
});

test('机と椅子が並ぶ場面で、それぞれ別に拾える', () => {
  const segs = [
    ...rect(0, 0, 3.0, 1.4),
    ...line(0.2, 0.7, 2.8, 0.7),
    ...chairLines(0.3, 1.55), ...chairLines(1.2, 1.55), ...chairLines(2.1, 1.55),
    ...chairLines(0.3, -1.15), ...chairLines(1.2, -1.15)
  ];
  const v = verdicts(segs);
  const chairs = v.filter(x => x.r.category === '椅子');
  const desks = v.filter(x => x.r.category === '机・デスク');
  assert.equal(chairs.length, 5);
  assert.equal(desks.length, 1);
});

/* ---- 2026-12-02：ドアのそばのかたまり・排水口の印（kaku_generation からの取り込み） ---- */
import { baseFurn } from '../js/furndetect.js';

test('ドアのそば：ドアの部品でできていない物は door の印を付けて残る（ブースの便器・SK の拾い残し対策）', () => {
  const segs = [...rect(0.3, -0.7, 0.4, 0.4), ...line(0.3, -0.4, 0.7, -0.4)];
  const doors = [{ c: [0, 0], r: 0.8, m: [0.57, 0.57] }];
  const out = detectFurniture(segs, [], doors);
  assert.equal(out.length, 1);
  assert.equal(out[0].door, true);
  assert.equal(baseFurn(out).length, 0);
});

test('ドアのそば：ドアの部品（円弧と扉の板）でできた物は今までどおり出さない', () => {
  const segs = [];
  let px = 0.8, py = 0;
  for (let k = 1; k <= 8; k++) {
    const a = Math.PI / 2 * k / 8, nx = 0.8 * Math.cos(a), ny = 0.8 * Math.sin(a);
    segs.push([px, py, nx, ny]); px = nx; py = ny;
  }
  segs.push([0, 0, 0.8, 0]);
  const doors = [{ c: [0, 0], r: 0.8, m: [0.57, 0.57] }];
  const out = detectFurniture(segs, [], doors);
  assert.equal(out.length, 0);
});

test('ドアから遠い物には door の印は付かない', () => {
  const segs = [...rect(5, 5, 0.4, 0.4), ...line(5, 5.3, 5.4, 5.3)];
  const doors = [{ c: [0, 0], r: 0.8, m: [0.57, 0.57] }];
  const out = detectFurniture(segs, [], doors);
  assert.equal(out.length, 1);
  assert.equal(out[0].door, undefined);
  assert.equal(baseFurn(out).length, 1);
});

test('排水口の印：中心の輪に微小線が集まる物には drain が付く（SK の材料）', () => {
  const segs = [...rect(0, 0, 0.47, 0.504)];
  const cx = 0.235, cy = 0.252;
  for (let k = 0; k < 30; k++) {
    const a = k / 30 * Math.PI * 2, x = cx + 0.04 * Math.cos(a), y = cy + 0.04 * Math.sin(a);
    segs.push([x, y, x + 0.004, y + 0.003]);
  }
  const out = detectFurniture(segs, [], []);
  const withDrain = out.filter(c => (c.drain || 0) >= 8);
  assert.ok(withDrain.length >= 1);
});

test('排水口の印：ただの四角には drain は付かない', () => {
  const out = detectFurniture(rect(0, 0, 0.47, 0.504), [], []);
  assert.ok(out.every(c => c.drain === undefined));
});

/* ---- sw.90：長い線でつながった塊の分け直し（split。400本超の塊だけ） ---- */
const rot45 = (segs, cx, cy) => {
  const c = Math.SQRT1_2, s = Math.SQRT1_2;
  return segs.map(([x1, y1, x2, y2]) => {
    const r = (x, y) => { const dx = x - cx, dy = y - cy; return [cx + dx * c - dy * s, cy + dx * s + dy * c]; };
    const [ax, ay] = r(x1, y1), [bx, by] = r(x2, y2);
    return [ax, ay, bx, by];
  });
};

test('split：400本超の塊も長い線を外して分け直す（会議室の中央2脚・601本の合体）', () => {
  /* 1脚250本の短い線で描いた円形の椅子2脚＋1.2mの継ぎ目線＝501本の塊。
   * 継ぎ目線の両端は両方の椅子の輪郭の頂点と座標一致する（実図面の A と同じ形）。
   * 分け直しは400本超の塊だけにする（小さい塊に掛けると机の自分の長い辺が外れる）。 */
  const circ = (cx, cy, r, n) => {
    const s = [];
    let px = cx + r, py = cy;
    for (let k = 1; k <= n; k++) {
      const a = Math.PI * 2 * k / n, nx = cx + r * Math.cos(a), ny = cy + r * Math.sin(a);
      s.push([px, py, nx, ny]); px = nx; py = ny;
    }
    return s;
  };
  const segs = [...circ(0, 0, 0.25, 250), ...circ(1.7, 0, 0.25, 250), [0.25, 0, 1.45, 0]];
  const out = detectFurniture(segs, [], []);
  assert.equal(out.length, 2);
  assert.ok(out.every(c => c.n <= 400));
  /* 分け直しで出た候補には split の印が付く */
  assert.ok(out.every(c => c.split === true));
  /* 普通の候補には印は付かない */
  const plain = detectFurniture(chairLines(0, 0), [], []);
  assert.equal(plain.length, 1);
  assert.equal(plain[0].split, undefined);
});

test('split：長い線だけの机は分け直さない（元の机が残る）', () => {
  const segs = [...rect(0, 0, 1.2, 0.7), ...line(0.1, 0.35, 1.1, 0.35)];
  const v = verdicts(segs);
  assert.equal(v.length, 1);
  assert.equal(v[0].r.category, '机・デスク');
});

/* 向き付き外形は 2026-12-07 の測定で見送り：向き付きの寸法に直すと回転した椅子が
 * 洗面器（449×601・0.989）・流し（820×857・0.992）に化け、机の破片が収納に化けた。
 * 辞書側で内側の閉形（innerClosed）を渡せるようになってから再検討する。
 * 記録 work/chairfix/CHAIR_DESK_FIX_2026-12-07.md。rot45 は将来の測定用に残す。 */

/* innerClosed を家具経路に渡す案は 2026-12-07 の測定で見送り：渡すと needs_features の
 * 洗面器・小便器パターンが発火し、日本モウルドで洗面器 hit 0→14件・江南で小便器 near
 * 6→34件に増えた。内形の証拠は器具経路だけが持つ。記録 work/chairfix/CHAIR_DESK_FIX_2026-12-07.md。
 * 代わりに、分け直しで出た候補は split の印を付け、衛生器具の確定は類似に落とす（下の symdict 側）。 */
test('split：分け直しの破片の衛生器具の確定は類似に落とす（大天 400×460 の実測値）', () => {
  /* 大天の休憩 corner で洗面器 hit 0.922 になった物の特徴そのまま */
  const cand = { b: [0, 0, 0.4, 0.46], short: 400, long: 460, arcShare: 0.16, closed: true, dividers: 4, n: 49, coreTiny: 0, cornerArc: 0.14, medRel: 0.013 };
  const base = classifyCluster(cand, [], null, 1, false);
  assert.equal(base.category, '洗面器');
  assert.equal(base.verdict, 'hit');
  const split = classifyCluster({ ...cand, split: true }, [], null, 1, false);
  assert.equal(split.category, '洗面器');
  assert.equal(split.verdict, 'near');
  assert.equal(split.splitFrag, true);
  /* 衛生以外はそのまま（椅子は確定のまま） */
  const chair = verdicts(chairLines(0, 0))[0];
  const chairSplit = classifyCluster({ ...chair.c, split: true }, [], null, 1, false);
  assert.equal(chairSplit.category, '椅子');
  assert.equal(chairSplit.verdict, 'hit');
});

/* 便器・小便器の列を包む集まりは家具ではない（試作2・2026-12-08） */
const boothRowSegs = () => {
  const s = [];
  for (const [x, y] of [[0, 0], [1.4, 0], [2.8, 0]]) s.push(...rect(x, y, 0.55, 0.67));
  s.push(...line(0.55, 0.67, 1.4, 0.67), ...line(1.95, 0.67, 2.8, 0.67));
  s.push(...line(3.35, 0.67, 4.5, 0.67), ...line(4.5, 0.67, 4.5, 0));
  return s;
};
const boothFixtures = (t) => [
  { t, b: [0, 0, 0.55, 0.67] },
  { t, b: [1.4, 0, 1.95, 0.67] },
  { t, b: [2.8, 0, 3.35, 0.67] },
];

test('便器ブースの列：便器3個を包む集まりは家具に出さない（三井屋 U14・U15）', () => {
  const got = detectFurniture(boothRowSegs(), boothFixtures('toilet'), []);
  assert.equal(got.length, 0);
});

test('便器ブースの列：小便器3個を包む集まりも家具に出さない', () => {
  const got = detectFurniture(boothRowSegs(), boothFixtures('urinal'), []);
  assert.equal(got.length, 0);
});

test('便器ブースの列：種類が洗面器なら落とさない（器具の種類で絞る）', () => {
  const got = detectFurniture(boothRowSegs(), boothFixtures('sink'), []);
  assert.equal(got.length, 1);
  assert.equal(got[0].long, 4500);
});

test('便器ブースの列：種類が分からない器具なら落とさない（一律に消さない）', () => {
  const unknown = boothFixtures('unknown');
  const noType = boothFixtures('toilet').map(({ b }) => ({ b }));
  assert.equal(detectFurniture(boothRowSegs(), unknown, []).length, 1);
  assert.equal(detectFurniture(boothRowSegs(), noType, []).length, 1);
  assert.equal(detectFurniture(boothRowSegs(), [], []).length, 1);
});

test('洗面器が2つ載るカウンターは残る（sink は数えない）', () => {
  const s = [...rect(0, 0, 1.4, 0.45)];
  for (const cx of [0.35, 1.05]) {
    const r = 0.15, cy = 0.225;
    let px = cx + r, py = cy;
    for (let k = 1; k <= 12; k++) {
      const a = Math.PI * 2 * k / 12, nx = cx + r * Math.cos(a), ny = cy + r * Math.sin(a);
      s.push([px, py, nx, ny]); px = nx; py = ny;
    }
  }
  const fixtures = [
    { t: 'sink', b: [0.2, 0.075, 0.5, 0.375] },
    { t: 'sink', b: [0.9, 0.075, 1.2, 0.375] },
  ];
  const got = detectFurniture(s, fixtures, []);
  const counter = got.find(c => c.long === 1400 && c.short === 450);
  assert.ok(counter, 'counter cluster should survive');
});

test('本物のベンチ机は残る（便器が無ければ落とさない）', () => {
  const s = [...rect(0, 0, 3.0, 0.8), ...line(1.0, 0.05, 1.0, 0.75), ...line(2.0, 0.05, 2.0, 0.75)];
  const got = verdicts(s, [], []);
  assert.equal(got.length, 1);
  assert.equal(got[0].r.verdict, 'hit');
  assert.equal(got[0].r.category, '机・デスク');
});

test('本物の椅子は残る（便器が無ければ落とさない）', () => {
  const got = verdicts(chairLines(0, 0), [], []);
  assert.equal(got.length, 1);
  assert.equal(got[0].r.category, '椅子');
});

test('便器ブースの列：便器が2個だけなら残す（3個以上で落とす）', () => {
  const two = boothFixtures('toilet').slice(0, 2);
  const got = detectFurniture(boothRowSegs(), two, []);
  assert.equal(got.length, 1);
  assert.equal(got[0].long, 4500);
});
