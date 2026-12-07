/*
* 家具クラスタ→器具への昇格（js/fixpromote.js）
* --------------------------------------------------------------------
* 便所の器具が「家具」側の線クラスタに振り分けられ、器具として拾われない図面がある
* （大天工業：便所・女子便所・男子便所・湯沸室の衛生器具が器具0件だった。形の読み
* 自体は辞書が当てていた＝拾う層が違うだけ。FIVE_DRAWING_REREVIEW.md §2.2）。
* ここでは、読み取り（エンジン）にも家具検出にも触らず、読み込みの最後に、
* 次のいずれかを満たす家具クラスタだけを器具（src:'promote'）として足す。
* 昇格したクラスタは一覧では家具側に出さず、器具の符は拾った時のクラスタ判定を
* そのまま出す（jbowl の前例）。タイプ補正の対象外（形＋部屋で決めた物を寸法と
* 文脈で上書きしない。jbowl と同じ扱い）。
*
* 次の全てを満たす物。
* 1. 辞書の「素の」形判定（文脈なしの classifyCluster）が単独で確定している
* （verdict 'hit'＝スコア0.90以上・2位との差0.05以上・寸法の安全弁なし、
* かつ自分の辞書の判定ではない）。文脈（衛生アンカー等）で確定に上がった物は
* 対象にしない＝形が独り立ちしていない物は上げない。
* 2. カテゴリが 洋式大便器（→ toilet）か 小便器（→ urinal）。
* 3. 輪郭が「円だけ」ではない（arcShare ≤ 0.9）。洗面台のボウルだけが切り出された
* クラスタは円弧の割合が 1.0 で、便器・小便器の輪郭（壁側の直線＋鉢の曲線）とは
* 形が違う（実測：大天の実物 便器0.64・小便器0.32〜0.33、ボウルだけの抽出は1.0）。
* 4. 部屋の裏付け：中心が、名前が「便所」「湯沸室」を含むゾーンの面から 0.5m 以内
* にあり、他の名前付きゾーンの面よりもその面に近い。壁掛け器具は壁際の帯に
* 面が取れていないことがある（実測：大天の小便器は面から 0.16〜0.20m、
* 他の名前付きゾーンまでは 1.5m 以上）ため、内包ではなく距離で見る。
* 5. 既にある器具の箱と、この中で先に上げた器具の箱の、どちらの向きにも中心が
* 入っていない（数え直しをしない。同じ洗面器の重なったクラスタの二重昇格も防ぐ）。
*
* 次の全てを満たす物 → counter（洗面器）。
* 1. 素の判定が「類似・小便器」で、寸法の安全弁 urinal-size が付いている
* （小便器の寸法帯に収まらない円を辞書が小便器と読み違えた、という署名。
* 実測：大天の6件すべて スコア0.962・2位との差0.009・安全弁あり）。
* 2. 輪郭が円だけ（arcShare ≥ 0.95）で閉じている。
* 3. 大きさが 420〜505mm のほぼ正方形（実測 462×462〜463。通り芯の丸印は
* 600×600 で帯の外。辞書の判定も「机・デスク」で二重に外れる）。
* 4. 部屋の鍵は便器・小便器と同じ（便所・湯沸室の面から 0.5m 以内で一番近い）。
* 三井屋の洗面器3件（壁掛け・水栓付き）は円弧0.38 で条件2を満たさず、
* 大きさ（短辺407）でも帯の外、水回りの名前のゾーン自体が無い（女子トイレ表記）
* ため三重に外れる。
*
* 次の全てを満たす物 → sink（流し台）。
* 1. 素の判定が「不明」（辞書が形を読めていない）。
* 2. 大きさが短辺 439〜451mm・長辺 701〜713mm（実測 445×707）、円弧 0.10〜0.18
* （角丸長方形＋小円。実測 0.14）、閉じている。
* 3. 同じ図面の中に、同じ形条件を満たし大きさが ±3mm 以内で一致する相方が
* 1つ以上ある（同じユニットが階ごとに繰り返し描かれる。実測：大天に5件）。
* 4. 湯沸室の裏付け：中心が湯沸室の面から 0.5m 以内で他の名前付きゾーンより
* 近い、または「湯沸室」の文字から 1.2m 以内（実測：面 0.33〜0.34m／
* 文字 0.57〜0.98m。面が取れていない階では文字が裏付けになる）。
* 裏付けの無い同型1件（執務室の脇・湯沸室の文字まで44m）は上げない。
*
* 次の全てを満たす物 → counter（洗面器、水栓付き壁掛け。sw.66）。
* 1. 素の判定が「確定・洗面器」で、水栓の証拠分岐（js/symdict.js の
* faucetBasinEvidence）経由であること（verdict.faucet === true）。
* その印自体が「素の1位が小便器＋短辺380〜440・長辺470〜530＋円弧0.50以下
* ＋閉＋中心の微小線 coreTiny 40以上（水栓の小円）」を全部満たした証拠。
* 水栓の印が無い素の洗面器の確定は上げない（実測：大天 U147 が確定・洗面器
* 0.953 で実在し、印の無い物まで広げると混ざる）。
* 2. 部屋の鍵（この経路専用）：中心が「便所・湯沸室・トイレ・洗面」を含む
* 名前のゾーンの面から 0.7m 以内で、他の名前付きゾーンの面より近い。
* 三井屋のゾーン名は「女子トイレ・男子トイレ」で、sw.59 の鍵（便所・湯沸室）
* では面が1つも無いため、この経路だけ名前の範囲を広げる。距離の上限も
* 実測に合わせ 0.7m（U5/U6/U7 の実測は女子トイレの面まで 0.52〜0.64m。
* 壁掛け洗面器の中心は洗面所側の帯にあり、便所の面の外に出る。
* 他の名前付きゾーンまでは 8.19m 以上で、「一番近い」の条件が本体）。
* 全図面の走査で水栓の印が付く判定は三井屋 U5/U6/U7 の3件だけ（sw.66 実測）。
* 上げない実例：三井屋 U0（洗面カウンター帯 600×2393。判定は収納の確定で
* 水栓の印が無く、男子トイレまで3.76m・事務所の面の方が近い）、
* ジェイテクト U0（洗面カウンター帯 1180×2982。判定は不明・coreTiny 0、
* 名前付きゾーン自体が無い）。
*
* 検証の要点（sw.59：2026-11-28、sw.61：2026-11-29、5図面の全クラスタ実測。
* 詳細は社内記録 correctness/DAITEN_PROMOTION_RESULTS.md と
* correctness/DAITEN_REST_RESULTS.md）：
* - 形だけでは誤る例（日本モウルドの椅子が小便器に確定 0.975・江南の線の断片が
* 小便器に確定 0.973）は、どちらの図面にも「便所・湯沸室」の名前のゾーンが
* 無く、部屋の鍵で発火しない。形と部屋、両方の鍵が要る。
*
* promoteFixtures({ clusters, verdicts, zones, faces, fixtures, texts})
* clusters: 家具クラスタ [{ b:[x0,y0,x1,y1]（m）, arcShare, closed}]
* verdicts: clusters と同じ並びの素の辞書判定（classifyCluster の戻り）
* zones: [{ name, faces:[区画の i]}]
* faces: [{ i?, poly:[[x,y],...]}]
* fixtures: 既にある器具 [{ b}]
* texts: [{ t, x, y}]（流し台の湯沸室の文字の裏付けに使う。無くてもよい）
* 戻り: [{ j（クラスタの番号）, b, t, category, score}]
*/

const PROMOTE_CATS = { '洋式大便器': 'toilet', '小便器': 'urinal'};
const WET_ZONE_RE = /便所|湯沸室/;
const YU_ZONE_RE = /湯沸室/;
const WET_DIST_MAX = 0.5;
const ARC_MAX = 0.9;
/* 洗面器（ボウルだけの円） */
const BASIN_ARC_MIN = 0.95;
const BASIN_SIZE_MIN = 420, BASIN_SIZE_MAX = 505, BASIN_SIZE_DIFF = 10;
/* 流し台（読めない双子） */
const SINK_SHORT = [439, 451], SINK_LONG = [701, 713], SINK_ARC = [0.10, 0.18], SINK_TWIN_TOL = 3;
const YU_TEXT_MAX = 1.2;
/* 洗面器（水栓付き壁掛け、sw.66）：この経路専用の部屋の鍵 */
const FAUCET_ZONE_RE = /便所|湯沸室|トイレ|洗面/;
const FAUCET_DIST_MAX = 0.7;
/* SK（掃除流し）＝排水口の小円＋四角い箱（kaku_generation からの取り込み・2026-12-02）。
 * 机まわりの椅子にも同じ大きさ・形の物があるが、排水口の円が無いので分かれる */
const SK_DRAIN_MIN = 12, SK_ARC_MAX = 0.2, SK_SHORT = [420, 560], SK_LONG_MAX = 560, SK_RATIO_MAX = 1.15;

const pip = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > y)!== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c =!c;} return c;};
const dSeg = (px, py, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1]; const L = dx * dx + dy * dy; let t = L? ((px - a[0]) * dx + (py - a[1]) * dy) / L: 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));};
const dPoly = (px, py, P) => { if (pip(px, py, P)) return 0; let m = Infinity; for (let i = 0, j = P.length - 1; i < P.length; j = i++) m = Math.min(m, dSeg(px, py, P[j], P[i])); return m;};
const sizeOf = (b, sc) => { const w = Math.abs(b[2] - b[0]) * 1000 / (sc > 0 ? sc : 1), h = Math.abs(b[3] - b[1]) * 1000 / (sc > 0 ? sc : 1); return [Math.min(w, h), Math.max(w, h)];};

export function promoteFixtures({ clusters = [], verdicts = [], zones = [], faces = [], fixtures = [], texts = [], scale = 1} = {}) {
const sc = (scale > 0 && isFinite(scale)) ? scale : 1;
const faceZone = new Map();
for (const z of zones || []) for (const i of (z && z.faces) || []) if (!faceZone.has(i)) faceZone.set(i, z);
const wetPolys = [], yuPolys = [], toiletPolys = [], otherPolys = [];
const faucetWetPolys = [], faucetOtherPolys = [];
(faces || []).forEach((f, fi) => {
if (!f ||!f.poly || f.poly.length < 3) return;
const z = faceZone.get(f.i!= null? f.i: fi);
if (!z ||!z.name) return;
if (YU_ZONE_RE.test(z.name)) { yuPolys.push(f.poly); wetPolys.push(f.poly);}
else if (WET_ZONE_RE.test(z.name)) { toiletPolys.push(f.poly); wetPolys.push(f.poly);}
else otherPolys.push(f.poly);
if (FAUCET_ZONE_RE.test(z.name)) faucetWetPolys.push(f.poly);
else faucetOtherPolys.push(f.poly);
});
const yuTexts = (texts || []).filter(t => t && YU_ZONE_RE.test(t.t || '') && isFinite(t.x) && isFinite(t.y));
/* 流し台の形条件（相方探しのために先に全クラスタ分を出す） */
const sinkShape = (clusters || []).map((x, j) => {
if (!x ||!x.b) return false;
const v = verdicts && verdicts[j];
if (!v || v.mine || v.verdict!== 'unknown') return false;
if (x.arcShare == null || x.arcShare < SINK_ARC[0] || x.arcShare > SINK_ARC[1]) return false;
if (x.closed!== true) return false;
const [s, l] = sizeOf(x.b, sc);
return s >= SINK_SHORT[0] && s <= SINK_SHORT[1] && l >= SINK_LONG[0] && l <= SINK_LONG[1];
});
const out = [];
/* 数え直しをしない（kaku_generation で直した所の移植）：もうある器具と、この中で先に上げた
 * 器具の箱の、どちらの向きにも中心が入る物は上げない。先に上げた箱も taken に入れる
 * （push 経由で上げる）ので、同じ洗面器の重なったクラスタが二重に上がらない */
const taken = (fixtures || []).filter(f => f && f.b).map(f => f.b);
const inBox = (b, x, y) => x >= Math.min(b[0], b[2]) && x <= Math.max(b[0], b[2]) && y >= Math.min(b[1], b[3]) && y <= Math.max(b[1], b[3]);
const push = o => { out.push(o); taken.push(o.b); };
(clusters || []).forEach((x, j) => {
if (!x ||!x.b) return;
const v = verdicts && verdicts[j];
if (!v || v.mine) return;
const cx = (x.b[0] + x.b[2]) / 2, cy = (x.b[1] + x.b[3]) / 2;
if (taken.some(b => inBox(b, cx, cy) || inBox(x.b, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2))) return;
let dWet = Infinity, dOther = Infinity, dYu = Infinity, dToilet = Infinity;
const dists = () => {
if (dWet!== Infinity ||!wetPolys.length &&!otherPolys.length &&!yuPolys.length) return;
for (const P of wetPolys) dWet = Math.min(dWet, dPoly(cx, cy, P));
for (const P of otherPolys) dOther = Math.min(dOther, dPoly(cx, cy, P));
for (const P of yuPolys) dYu = Math.min(dYu, dPoly(cx, cy, P));
for (const P of toiletPolys) dToilet = Math.min(dToilet, dPoly(cx, cy, P));
};
/* 便器・小便器（sw.59） */
if (v.verdict === 'hit' &&!v.sizeVeto) {
const t = PROMOTE_CATS[v.category];
if (t && x.arcShare!= null && x.arcShare <= ARC_MAX) {
dists();
if (dWet <= WET_DIST_MAX && dWet < dOther) { push({ j, b: x.b, t, category: v.category, score: v.score}); return;}
}
}
/* 洗面器＝ボウルだけの円（sw.61） */
if (v.verdict === 'near' && v.category === '小便器' && v.sizeVeto === 'urinal-size'
&& x.arcShare!= null && x.arcShare >= BASIN_ARC_MIN && x.closed === true) {
const [s, l] = sizeOf(x.b, sc);
if (s >= BASIN_SIZE_MIN && l <= BASIN_SIZE_MAX && l - s <= BASIN_SIZE_DIFF) {
dists();
if (dWet <= WET_DIST_MAX && dWet < dOther) { push({ j, b: x.b, t: 'counter', category: '洗面器', score: v.score}); return;}
}
}
/* 洗面器＝水栓付き壁掛け（sw.66）：水栓の証拠分岐で決着した確定だけを上げる。
 * 部屋の鍵はこの経路専用（トイレ・洗面の名前も対象、距離 0.7m）。
 * sw.87：単独の鉢に水栓があるだけではカウンター（2つのボウルが1つの枠に
 * 入った物）とは決められないため、手洗器（sink）として上げる。カウンターに
 * するには枠の判定（KF_tubs／bath-bowls の枠条件）が要る。実測：この経路は
 * 全10図面で三井屋の女子手洗い3件（500×407）にだけ発火する */
if (v.verdict === 'hit' && v.category === '洗面器' && v.faucet === true) {
let dW = Infinity, dO = Infinity;
for (const P of faucetWetPolys) dW = Math.min(dW, dPoly(cx, cy, P));
for (const P of faucetOtherPolys) dO = Math.min(dO, dPoly(cx, cy, P));
if (dW <= FAUCET_DIST_MAX && dW < dO) { push({ j, b: x.b, t: 'sink', category: '洗面器', score: v.score}); return;}
}
/* SK（掃除流し）＝排水口の小円がある四角い箱（kaku_generation からの取り込み・2026-12-02）。
 * 部屋の鍵はかけない（SK のある小部屋は区画の名前が付かないことがある）。形の材料は排水口の印
 * （js/furndetect.js の drain：中心の輪に乗る微小線の数）＋閉じた箱＋円弧が少ない＋ほぼ正方形。
 * 大天の実測：机の上の椅子は排水口 0 で発火せず、SK 候補は排水口 30 で発火する */
if ((+x.drain || 0) >= SK_DRAIN_MIN && x.closed === true
&& x.arcShare!= null && x.arcShare <= SK_ARC_MAX) {
const [s, l] = sizeOf(x.b, sc);
if (s >= SK_SHORT[0] && s <= SK_SHORT[1] && l <= SK_LONG_MAX && l / Math.max(1, s) <= SK_RATIO_MAX) {
push({ j, b: x.b, t: 'slop', category: 'SK', score: 1});
return;
}
}
/* 流し台＝読めない双子（sw.61） */
if (sinkShape[j]) {
const [s, l] = sizeOf(x.b, sc);
const twin = (clusters || []).some((y, k) => {
if (k === j ||!sinkShape[k]) return false;
const [s2, l2] = sizeOf(y.b, sc);
return Math.abs(s2 - s) <= SINK_TWIN_TOL && Math.abs(l2 - l) <= SINK_TWIN_TOL;
});
if (twin) {
dists();
const dOtherNamed = Math.min(dToilet, dOther);
let ok = dYu <= WET_DIST_MAX && dYu < dOtherNamed;
if (!ok && yuTexts.length) {
let dT = Infinity;
for (const t of yuTexts) dT = Math.min(dT, Math.hypot(cx - t.x, cy - t.y));
ok = dT <= YU_TEXT_MAX;
}
if (ok) push({ j, b: x.b, t: 'sink', category: '流し台', score: v.score});
}
}
});
/* 流し台の写し（kaku_generation からの取り込み・2026-12-02）：湯沸室の鍵で上がった流し台と、寸法（±3mm）と
 * 線の数がぴったり同じかたまりは、同じ流し台の写しとして上げる（大天の2階の流し台。3階・4階は湯沸室の
 * 鍵で上がり、2階だけ鍵の外にいた）。ただし、水まわりでない名前の区画の中にある物は上げない
 * （事務室の中の同寸法の双子を上げないため） */
const promotedSinks = out.filter(o => o.t === 'sink');
if (promotedSinks.length) {
(clusters || []).forEach((x, j) => {
if (!x ||!x.b ||!sinkShape[j]) return;
if (out.some(o => o.j === j)) return;
const cx = (x.b[0] + x.b[2]) / 2, cy = (x.b[1] + x.b[3]) / 2;
if (taken.some(b => inBox(b, cx, cy) || inBox(x.b, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2))) return;
const [s, l] = sizeOf(x.b, sc);
const same = promotedSinks.some(o => {
const y = clusters[o.j];
if (!y || (y.n || 0)!== (x.n || 0)) return false;
const [s2, l2] = sizeOf(y.b, sc);
return Math.abs(s2 - s) <= SINK_TWIN_TOL && Math.abs(l2 - l) <= SINK_TWIN_TOL;
});
if (!same) return;
if (otherPolys.some(P => dPoly(cx, cy, P) <= 0)) return;
push({ j, b: x.b, t: 'sink', category: '流し台', score: (verdicts && verdicts[j] && verdicts[j].score) || 0});
});
}
return out;
}
