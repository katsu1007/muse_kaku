/* 簡易フロー（sw.77）の区画の面積・天井高のテスト。実行：node --test tests/
 * 期待値は手計算。床＝区画の面積、天井＝床と同じ、壁＝周長×天井高（開口は引かない） */
import test from 'node:test';
import assert from 'node:assert/strict';
import { faceAreas, faceHeight, classifyFaces, faceBBox, normZoneWork, clusterSheets } from '../js/drawing.js';

test('区画の面積：床・天井は面積そのもの、壁は周長×天井高', () => {
  const g = faceAreas({ area: 12.5, peri: 14 }, 2.6);
  assert.equal(g.floor, 12.5);
  assert.equal(g.ceil, 12.5);
  assert.equal(g.wall, 36.4);   // 14 × 2.6
  assert.equal(g.perim, 14);
});

test('区画の面積：面積・周長が欠けていても 0 で返す', () => {
  const g = faceAreas({}, 2.4);
  assert.deepEqual(g, { floor: 0, ceil: 0, wall: 0, perim: 0, h: 2.4 });
});

test('天井高の優先順位：手入力 → 区画の注記 → 標準（ほかの区画へ波及しない）', () => {
  const plan = { faces: [{ i: 1, area: 30, ch: 3.0 }, { i: 2, area: 10, ch: 0 }] };
  assert.deepEqual(faceHeight(plan, { i: 2, ch: 0 }, { 2: 2.7 }, 2.4), { h: 2.7, src: 'user' });
  assert.deepEqual(faceHeight(plan, { i: 1, ch: 2.8 }, null, 2.4), { h: 2.8, src: 'face' });
  assert.deepEqual(faceHeight(plan, { i: 2, ch: 0 }, null, 2.4), { h: 2.4, src: 'def' }); // ほかの区画の注記（3.0）は波及しない
  assert.deepEqual(faceHeight({ faces: [{ i: 9, area: 5, ch: 0 }] }, { i: 9, ch: 0 }, null, 2.4), { h: 2.4, src: 'def' });
});

test('天井高：手入力が 0 以下なら使わない', () => {
  const plan = { faces: [{ i: 1, area: 10, ch: 2.5 }] };
  assert.deepEqual(faceHeight(plan, { i: 1, ch: 2.5 }, { 1: 0 }, 2.4), { h: 2.5, src: 'face' });
});

/* 区画の拾いの確かさ（sw.78）：四角を作る道具 */
const sq = (i, x, y, w, h, no) => ({ i, no, area: w * h, peri: 2 * (w + h), poly: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], cx: x + w / 2, cy: y + h / 2 });

test('拾いの確かさ：図面全体を覆う外側の区画（中心を10以上含む）は除く', () => {
  const faces = [sq(0, 0, 0, 40, 30, 1)];
  for (let k = 0; k < 12; k++) faces.push(sq(k + 1, 1 + (k % 4) * 9, 1 + Math.floor(k / 4) * 9, 4, 4, k + 2));
  const cls = classifyFaces({ faces });
  assert.equal(cls.get(0).s, 'out');
  assert.equal(cls.size, 1);   // 中の区画はどれも確か（外側に含まれるだけでは要確認にしない）
});

test('拾いの確かさ：大きな部屋が机の区画を数個含む程度では除かない', () => {
  const faces = [sq(0, 0, 0, 10, 8, 1), sq(1, 1, 1, 2, 1, 2), sq(2, 4, 1, 2, 1, 3), sq(3, 20, 0, 5, 5, 4)];
  const cls = classifyFaces({ faces });
  assert.equal(cls.has(0), false);            // 入れる側の部屋は確か
  assert.equal(cls.get(1).s, 'check');        // 中に入っている机の区画は要確認
  assert.match(cls.get(1).why, /区画 1 の中/);
  assert.equal(cls.get(2).s, 'check');
  assert.equal(cls.has(3), false);
});

test('拾いの確かさ：重なり合う区画は両方とも要確認', () => {
  const faces = [sq(0, 0, 0, 4, 4, 1), sq(1, 3, 0, 4, 4, 2), sq(2, 20, 0, 4, 4, 3)];
  const cls = classifyFaces({ faces });
  assert.equal(cls.get(0).s, 'check');
  assert.equal(cls.get(1).s, 'check');
  assert.equal(cls.has(2), false);
});

test('拾いの確かさ：同じ区画が二重にあると両方とも要確認', () => {
  const faces = [sq(0, 0, 0, 4, 4, 1), sq(1, 0, 0, 4, 4, 2)];
  const cls = classifyFaces({ faces });
  assert.equal(cls.get(0).s, 'check');
  assert.equal(cls.get(1).s, 'check');
});

test('拾いの確かさ：outMap で除かれた区画は、その理由で除かれ、相手は巻き込まない', () => {
  const faces = [sq(0, 0, 0, 4, 4, 1), sq(1, 1, 1, 2, 2, 2)];
  const cls = classifyFaces({ faces }, new Map([[0, '表']]));
  assert.deepEqual(cls.get(0), { s: 'out', why: '表' });
  assert.equal(cls.has(1), false);   // 除かれた区画の中にあるだけでは要確認にしない
});

/* プレビューで区画へ寄せるための外接範囲（sw.79） */
test('区画の外接範囲：輪郭の最小・最大を返す', () => {
  assert.deepEqual(faceBBox(sq(3, 2, 5, 4, 3)), [2, 5, 6, 8]);
  assert.deepEqual(faceBBox({ poly: [[0, 0], [-3, 2], [1, -4]] }), [-3, -4, 1, 2]);
});

test('区画の外接範囲：輪郭が無ければ null', () => {
  assert.equal(faceBBox({}), null);
  assert.equal(faceBBox({ poly: [] }), null);
  assert.equal(faceBBox(null), null);
});

/* 工事内容の保存形（sw.80）：部位ごとに品目 id の配列。sw.78/79 の単一選択（文字列）からの移行 */
test('工事内容の移行：文字列で保存された単一選択は、1要素の配列として読める', () => {
  assert.deepEqual(normZoneWork({ floor: 'w-dFloor' }), { floor: ['w-dFloor'] });
  assert.deepEqual(normZoneWork({ floor: 'a', wall: 'b', ceil: 'c' }), { floor: ['a'], wall: ['b'], ceil: ['c'] });
});

test('工事内容の移行：配列はそのまま、空と重複と文字列でない物は落とす', () => {
  assert.deepEqual(normZoneWork({ floor: ['a', 'b'] }), { floor: ['a', 'b'] });
  assert.deepEqual(normZoneWork({ floor: ['a', 'a', '', null, 3, 'b'] }), { floor: ['a', 'b'] });
  assert.deepEqual(normZoneWork({ floor: [] }), {});
  assert.deepEqual(normZoneWork({ floor: '' }), {});
});

test('工事内容の移行：壊れた値・部位以外のキーは持たない', () => {
  assert.deepEqual(normZoneWork(null), {});
  assert.deepEqual(normZoneWork(undefined), {});
  assert.deepEqual(normZoneWork('w-dFloor'), {});
  assert.deepEqual(normZoneWork({ floor: 'a', other: 'x' }), { floor: ['a'] });
});

/* 図枠が取れない図面の図の候補（sw.84）：階ごとの図が横に並ぶ形（ジェイテクトの実測の並び） */
const row3 = (x0, dx) => [0, 1, 2].map(r => [0, 1].map(c => sq(0, x0 + c * 2.2, r * 3, 2, 2.6))).flat().map((f, k) => ({ ...f, i: x0 * 100 + k }));

test('図の候補：横に離れた3つの集まりを、上の段から左→右の順で図にする', () => {
  const faces = [...row3(-44, 0), ...row3(-37, 0), ...row3(-30, 0)];   // 集まり同士のすき間は約3.4m
  const S = clusterSheets({ faces, titles: [] });
  assert.equal(S.length, 3);
  assert.ok(S[0].box[0] < S[1].box[0] && S[1].box[0] < S[2].box[0]);
  /* 広げた箱同士は重ならない（境の取り合いにならない） */
  assert.ok(S[0].box[2] < S[1].box[0] && S[1].box[2] < S[2].box[0]);
  assert.ok(S.every(x => x.use && x.band && x.key));
});

test('図の候補：大きい文字（■ 1 F ■）が一番近い図の名前になる', () => {
  const faces = [...row3(-44, 0), ...row3(-37, 0), ...row3(-30, 0)];
  const titles = [{ t: '■ 3 F ■', x: -29, y: -1.2 }, { t: '■ 1 F ■', x: -43, y: -1.2 }, { t: '■ 2 F ■', x: -36, y: -1.2 }];
  const S = clusterSheets({ faces, titles });
  assert.deepEqual(S.map(x => x.title), ['1F', '2F', '3F']);
});

test('図の候補：集まりが1つだけなら分けない', () => {
  assert.deepEqual(clusterSheets({ faces: row3(-44, 0), titles: [] }), []);
  assert.deepEqual(clusterSheets({ faces: [], titles: [] }), []);
  assert.deepEqual(clusterSheets(null), []);
});

test('図の候補：斜めに離れた集まり（箱は x で重なるが y で 0.6m 離れる）は分かれる', () => {
  const up = [0, 1].map(r => [0, 1].map(c => sq(0, c * 2.2, 6 + r * 2.8, 2, 2.6))).flat().map((f, k) => ({ ...f, i: 100 + k }));      // 箱 [0,6,4.2,11.4]
  const dn = [0, 1].map(r => [0, 1].map(c => sq(0, 3 + c * 2.2, r * 2.8, 2, 2.6))).flat().map((f, k) => ({ ...f, i: 200 + k }));        // 箱 [3,0,7.2,5.4]
  const S = clusterSheets({ faces: [...up, ...dn], titles: [] });
  assert.equal(S.length, 2);
  assert.ok(S[0].box[1] > S[1].box[3]);   // 広げた箱同士も重ならない
});

test('図の候補：すき間が 0.1m 以下の集まりは分けない', () => {
  const faces = [...row3(0, 0), ...row3(4.48, 0)];   // 箱同士のすき間は約 0.08m（壁の厚み程度）
  assert.deepEqual(clusterSheets({ faces, titles: [] }), []);
});

test('図の候補：全体を覆う区画があっても、覆う区画を材料にせず図に分ける', () => {
  const faces = [...row3(-44, 0), ...row3(-37, 0), ...row3(-30, 0), sq(999, -46, -2, 24, 13, 99)];
  const S = clusterSheets({ faces, titles: [] });
  assert.equal(S.length, 3);
});

test('図の候補：区画2つだけの小さい集まりは図にしない', () => {
  const faces = [...row3(-44, 0), ...row3(-37, 0), sq(901, 0, 0, 2, 2), sq(902, 2.2, 0, 2, 2)];
  const S = clusterSheets({ faces, titles: [] });
  assert.equal(S.length, 2);
});
