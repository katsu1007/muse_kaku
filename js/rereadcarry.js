/* 読み直しで手直しを引き継ぐ（候補2・2026-12-16）。
 *
 * 前は、読み直すと zoneWork（工事選択）・zoneH（天井高）・faceOff・sheetUse・
 * places・lights・walls・固定ゾーン等が警告なしに全部消え、ファイル名が変わると
 * 器具等の判断引き継ぎと手動縮尺まで全部落ちていた。
 *
 * ここは純粋関数だけ置く（画面・保存には触らない）：
 *  - drawingSimilarity：ファイル名でなく中身（線・区画の一致率）で同じ図面か見る
 *  - manualSummary：手直しの件数一覧（確認モーダルの明示用）
 *  - carryManual：場所・形の指紋が合う手直しを新しい図面へ移し、
 *    移せた物／移せなかった物を件数で返す（無言で消える状態を残さない）
 *
 * 対応付けの規律は既存の引き継ぎ（器具・開口・壁種）と同じ安全側：
 * 形の完全一致＋両側一意を基本にし、区画だけは重心と面積の近さ
 * （重心5cm以内・面積差1%以内・両側一意）も許す。曖昧な物は移さず「消えた」側に数える。
 * review の面・ゾーン・仕上げ判断は決め（区画はリセット）どおり移さず、消えた側に数える。
 */

const rmm = v => Math.round(v * 1000);
const polyKey = P => (P || []).map(q => `${rmm(q[0])},${rmm(q[1])}`).join(';');
const segKey = s => {
  const a = `${rmm(s[0])},${rmm(s[1])}`, b = `${rmm(s[2])},${rmm(s[3])}`;
  return a < b ? `${a}|${b}` : `${b}|${a}`;
};
const clone = v => (v == null ? v : JSON.parse(JSON.stringify(v)));

/* 区画の対応付け：古い区画 i → 新しい区画 i（Map）。
 * ①輪郭の完全一致（両側一意）②重心5cm以内＋面積差1%以内（両側一意）の順。 */
export function matchFaces(oldFaces = [], newFaces = []) {
  const map = new Map(), usedNew = new Set();
  const byKey = new Map();
  newFaces.forEach(f => { if (!f || !f.poly) return; const k = polyKey(f.poly); if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(f); });
  const oldKeyCount = new Map();
  oldFaces.forEach(f => { if (!f || !f.poly) return; const k = polyKey(f.poly); oldKeyCount.set(k, (oldKeyCount.get(k) || 0) + 1); });
  oldFaces.forEach(f => {
    if (!f || !f.poly) return;
    const k = polyKey(f.poly), cands = byKey.get(k) || [];
    if (cands.length === 1 && oldKeyCount.get(k) === 1 && !usedNew.has(cands[0].i)) { map.set(f.i, cands[0].i); usedNew.add(cands[0].i); }
  });
  /* 近さでの対応付け：候補が両側とも1つだけの時だけ */
  const near = (a, b) => Math.hypot((a.cx || 0) - (b.cx || 0), (a.cy || 0) - (b.cy || 0)) <= 0.05
    && Math.abs((a.area || 0) - (b.area || 0)) <= Math.max(0.05, Math.max(a.area || 0, b.area || 0) * 0.01);
  const restOld = oldFaces.filter(f => f && !map.has(f.i));
  const restNew = newFaces.filter(f => f && !usedNew.has(f.i));
  restOld.forEach(f => {
    const cands = restNew.filter(g => !usedNew.has(g.i) && near(f, g));
    if (cands.length !== 1) return;
    const rivals = restOld.filter(o => o !== f && !map.has(o.i) && near(o, cands[0]));
    if (rivals.length) return;
    map.set(f.i, cands[0].i); usedNew.add(cands[0].i);
  });
  return map;
}

/* 線の対応付け：古い線の番号 → 新しい線の番号（座標完全一致・両側一意のみ） */
export function matchSegs(oldSegs = [], newSegs = []) {
  const byKey = new Map(), oldCount = new Map();
  newSegs.forEach((s, i) => { if (!s) return; const k = segKey(s); if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(i); });
  oldSegs.forEach(s => { if (!s) return; const k = segKey(s); oldCount.set(k, (oldCount.get(k) || 0) + 1); });
  const map = new Map();
  oldSegs.forEach((s, i) => {
    if (!s) return;
    const k = segKey(s), cands = byKey.get(k) || [];
    if (cands.length === 1 && oldCount.get(k) === 1) map.set(i, cands[0]);
  });
  return map;
}

/* 同じ図面かどうかを中身で見る。線の一致率（小さい方の本数に対する割合）と
 * 区画の対応率を返し、どちらかが半分以上合えば「同じ図面」とみなす。
 * 改訂図面（少し変わった物）は線の大半が残る。別の図面・別の階はまず合わない。
 * 線も区画も無い古い保存では判定できないので same:false（名前一致の時だけ引き継ぐ）。 */
export function drawingSimilarity(oldD, newPlan) {
  const oldSegs = (oldD && oldD.plan && oldD.plan.segs) || [];
  const newSegs = (newPlan && newPlan.segs) || [];
  const oldFaces = (oldD && oldD.plan && oldD.plan.faces) || [];
  const newFaces = (newPlan && newPlan.faces) || [];
  let segRatio = 0, faceRatio = 0;
  if (oldSegs.length && newSegs.length) {
    const newKeys = new Set(newSegs.filter(Boolean).map(segKey));
    let hit = 0; const seen = new Set();
    oldSegs.forEach(s => { if (!s) return; const k = segKey(s); if (seen.has(k)) return; seen.add(k); if (newKeys.has(k)) hit++; });
    segRatio = hit / Math.min(seen.size, newKeys.size);
  }
  if (oldFaces.length && newFaces.length) {
    faceRatio = matchFaces(oldFaces, newFaces).size / Math.min(oldFaces.length, newFaces.length);
  }
  return { segRatio, faceRatio, same: segRatio >= 0.5 || faceRatio >= 0.5 };
}

const countKeys = o => (o && typeof o === 'object' ? Object.keys(o).length : 0);

/* 手直しの件数一覧（確認モーダルと、引き継げなかった時の報告用）。
 * 件数が0の物は出さない。 */
export function manualSummary(d) {
  if (!d) return [];
  const R = d.review || {};
  const items = [
    ['zoneWork', '工事の選択', countKeys(d.zoneWork)],
    ['zoneH', '天井高の手入力', countKeys(d.zoneH)],
    ['faceOff', '「区画ではない」の印', countKeys(d.faceOff)],
    ['faceJoin', '隣の部屋にまとめた区画', countKeys(d.faceJoin)],
    ['faceFix', '区画の辺の手直し', countKeys(d.faceFix)],
    ['sheetUse', '図を使う／使わないの選択', countKeys(d.sheetUse)],
    ['places', '図面に置いた物', (d.places || []).length],
    ['lights', '照明・コンセント・スイッチ', (d.lights || []).length + (d.outlets || []).length + (d.switches || []).length],
    ['walls', '解体・仕上げの壁', (d.walls || []).length],
    ['hatsu', 'カッターの範囲', (d.hatsu || []).length],
    ['fixedZones', '手直ししたゾーン', (d.zones || []).filter(z => z && z.fixed).length],
    ['reviewFace', '区画・ゾーン・仕上げの判断', countKeys(R.faces) + countKeys(R.zones) + countKeys(R.fin)],
    ['scaleUser', '手入力の換算係数', d.scaleUser != null ? 1 : 0],
  ];
  return items.filter(x => x[2] > 0).map(([key, label, count]) => ({ key, label, count }));
}

const sheetKeyOf = b => `${Math.round(b[0] * 10)},${Math.round(b[1] * 10)}`;

/* 手直しを新しい図面（newD）へ移す。newD は plan・zones・analysis が
 * 読み込み直後の状態であること。移した物は newD の各フィールドに入れ、
 * 固定ゾーンは自動ゾーンと合体させる（分け直しと同じ扱い）。
 * 返り値：{ carried:[{label,count}], lost:[{label,count}] }
 * review の面・ゾーン・仕上げ判断と scaleUser はここでは扱わない
 * （前者は決めどおりリセットで lost に数える、後者は呼び出し側が付ける）。 */
export function carryManual(oldD, newD) {
  const carried = [], lost = [];
  const add = (list, label, n) => { if (n > 0) list.push({ label, count: n }); };
  if (!oldD || !newD || !newD.plan) return { carried, lost };
  const oldFaces = (oldD.plan && oldD.plan.faces) || [];
  const newFaces = newD.plan.faces || [];
  const faceMap = matchFaces(oldFaces, newFaces);
  const segMap = matchSegs((oldD.plan && oldD.plan.segs) || [], newD.plan.segs || []);

  /* 区画番号をキーにする物（工事選択・天井高・区画ではない） */
  const carryByFace = (field, label) => {
    const src = oldD[field] || {}, keys = Object.keys(src);
    if (!keys.length) return;
    const out = {}; let ok = 0;
    keys.forEach(k => { const ni = faceMap.get(Number(k)); if (ni != null) { out[ni] = clone(src[k]); ok++; } });
    if (ok) newD[field] = out;
    add(carried, label, ok); add(lost, label, keys.length - ok);
  };
  carryByFace('zoneWork', '工事の選択');
  carryByFace('zoneH', '天井高の手入力');
  carryByFace('faceOff', '「区画ではない」の印');

  /* 隣の部屋にまとめた区画（両側とも対応が付く時だけ） */
  {
    const src = oldD.faceJoin || {}, keys = Object.keys(src);
    if (keys.length) {
      const out = {}; let ok = 0;
      keys.forEach(k => { const a = faceMap.get(Number(k)), b = faceMap.get(Number(src[k])); if (a != null && b != null && a !== b) { out[a] = b; ok++; } });
      if (ok) newD.faceJoin = out;
      add(carried, '隣の部屋にまとめた区画', ok); add(lost, '隣の部屋にまとめた区画', keys.length - ok);
    }
  }

  /* 区画の辺の手直し：直す前の輪郭（oPoly）が新しい区画と合う物だけ、
   * 直した輪郭を新しい区画へ当て直す */
  {
    const src = oldD.faceFix || {}, keys = Object.keys(src);
    if (keys.length) {
      const byPoly = new Map();
      newFaces.forEach(f => { if (f && f.poly) { const k = polyKey(f.poly); if (!byPoly.has(k)) byPoly.set(k, []); byPoly.get(k).push(f); } });
      const out = {}; let ok = 0;
      keys.forEach(k => {
        const rec = src[k]; if (!rec || !rec.poly) return;
        const cands = (rec.oPoly ? byPoly.get(polyKey(rec.oPoly)) : null) || byPoly.get(polyKey(rec.poly)) || [];
        if (cands.length !== 1) return;
        const f = cands[0];
        f.poly = clone(rec.poly); if (rec.area != null) f.area = rec.area;
        out[f.i] = clone(rec); ok++;
      });
      if (ok) newD.faceFix = out;
      add(carried, '区画の辺の手直し', ok); add(lost, '区画の辺の手直し', keys.length - ok);
    }
  }

  /* 図を使う／使わない：図枠の位置キーが新しい図にもある物だけ */
  {
    const src = oldD.sheetUse || {}, keys = Object.keys(src);
    if (keys.length) {
      const newKeys = new Set(((newD.analysis && newD.analysis.sheets) || []).filter(x => x && x.box).map(x => sheetKeyOf(x.box)));
      const out = {}; let ok = 0;
      keys.forEach(k => { if (newKeys.has(k)) { out[k] = src[k]; ok++; } });
      if (ok) newD.sheetUse = out;
      add(carried, '図を使う／使わないの選択', ok); add(lost, '図を使う／使わないの選択', keys.length - ok);
    }
  }

  /* 図面に置いた物：点の位置で覚えているのでそのまま移す。
   * 区画・線の番号は対応が付く分だけ付け替える（点が残れば数は合う） */
  if ((oldD.places || []).length) {
    let ok = 0, ng = 0;
    const out = [];
    oldD.places.forEach(q => {
      if (!q) return;
      const hasPts = q.where === 'pt' ? !!q.p : (q.pts || []).length > 0;
      if (!hasPts) { ng++; return; }
      const nq = clone(q);
      if (Array.isArray(nq.faces)) nq.faces = nq.faces.map(i => faceMap.get(i)).filter(i => i != null);
      if (Array.isArray(nq.segs)) nq.segs = nq.segs.map(i => segMap.get(i)).filter(i => i != null);
      out.push(nq); ok++;
    });
    if (out.length) newD.places = out;
    add(carried, '図面に置いた物', ok); add(lost, '図面に置いた物', ng);
  }

  /* 照明・コンセント・スイッチと、つなぎ替え（位置と id で覚えている） */
  {
    const n = (oldD.lights || []).length + (oldD.outlets || []).length + (oldD.switches || []).length;
    if (n) {
      ['lights', 'outlets', 'switches'].forEach(k => { if ((oldD[k] || []).length) newD[k] = clone(oldD[k]); });
      const ids = new Set([...(newD.lights || []), ...(newD.switches || [])].map(x => x && x.id));
      if (oldD.link && Object.keys(oldD.link).length) {
        const link = {}, via = {};
        Object.entries(oldD.link).forEach(([k, v]) => {
          if (!ids.has(k)) return;
          if (v !== 'none' && !ids.has(v)) return;
          link[k] = v; if (oldD.linkVia && oldD.linkVia[k]) via[k] = oldD.linkVia[k];
        });
        if (Object.keys(link).length) { newD.link = link; if (Object.keys(via).length) newD.linkVia = via; }
      }
      add(carried, '照明・コンセント・スイッチ', n);
    }
  }

  /* 解体・仕上げの壁：長さ・高さは壁自身が持っているのでそのまま移し、
   * 線の番号は対応が付く分だけ付け替える（付かない線は描画から外れる） */
  if ((oldD.walls || []).length) {
    newD.walls = oldD.walls.map(w => {
      const nw = clone(w);
      if (Array.isArray(nw.segs)) nw.segs = nw.segs.map(i => segMap.get(i)).filter(i => i != null);
      return nw;
    });
    add(carried, '解体・仕上げの壁', oldD.walls.length);
  }

  /* カッター・分電盤・3Dの窓・配線の設定：位置・設定そのまま */
  if ((oldD.hatsu || []).length) { newD.hatsu = clone(oldD.hatsu); add(carried, 'カッターの範囲', oldD.hatsu.length); }
  if ((oldD.panels || []).length) newD.panels = clone(oldD.panels);
  else if (oldD.panel) newD.panel = clone(oldD.panel);
  if ((oldD.win3d || []).length) newD.win3d = clone(oldD.win3d);
  if (oldD.wireSet) newD.wireSet = clone(oldD.wireSet);
  if (oldD.wireExtra != null) newD.wireExtra = oldD.wireExtra;

  /* 手直ししたゾーン：区画の対応が付いた分だけ残し、自動ゾーンと合体させる
   * （分け直しの時と同じ扱い：固定ゾーンの区画は自動側から外す） */
  {
    const fixed = (oldD.zones || []).filter(z => z && z.fixed);
    if (fixed.length) {
      const kept = [];
      fixed.forEach(z => {
        const faces = [...new Set((z.faces || []).map(i => faceMap.get(i)).filter(i => i != null))];
        if (!faces.length) return;
        kept.push({ ...clone(z), faces, fixed: true });
      });
      if (kept.length) {
        const usedF = new Set(kept.flatMap(z => z.faces));
        const auto = (newD.zones || [])
          .map(z => ({ ...z, faces: (z.faces || []).filter(i => !usedF.has(i)) }))
          .filter(z => z.faces.length || (z.area || 0) >= 20);
        newD.zones = [...kept, ...auto];
      }
      add(carried, '手直ししたゾーン', kept.length);
      add(lost, '手直ししたゾーン', fixed.length - kept.length);
    }
  }

  /* 区画・ゾーン・仕上げの判断は決めどおりリセット（消えた側に数えて明示する） */
  {
    const R = oldD.review || {};
    add(lost, '区画・ゾーン・仕上げの判断', countKeys(R.faces) + countKeys(R.zones) + countKeys(R.fin));
  }

  return { carried, lost };
}
