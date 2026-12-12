/* 部屋の仕上げを決める（②部屋で区画を選んで部屋にした直後や、部屋のカードから開く）。
 * 床・壁・天井・巾木ごとに 解体／下地／仕上げ を1つずつ選ぶと、③工事の行に入る。
 * 同じ品目の行が既にあればその行の部屋にこの部屋を足す（行を増やさない）。違う品目に変えた時は、前の行からこの部屋を外す。 */
import { masterItems, catalogEntries } from './app.js';
import { uid } from './store.js';
import { lineCodeFor, lineCodeIs, codesOfItem, itemOfCode, CODE_CATS } from './hinban.js';
import { searchCatalog, entryOfCode, tintOfCode, normTint, catMakerName } from './hinbancat.js';
import { modal, esc, yen, toast } from './ui.js';
import { loadPreset, savePreset, clearPreset, presetFinFor, mergeInitial, isEmptyFin } from './finpreset.js';
import { slotOpts, slotLineBasis, slotMatches } from './finslot.js';

export const SLOTS = [
  { k: 'fD', part: '床', role: '解体', measure: 'floor', cats: ['demoF'] },
  { k: 'fB', part: '床', role: '下地', measure: 'floor', cats: ['fbase', 'insul', 'conc', 'tsuka'], manualCats: ['conc', 'tsuka'] },
  { k: 'fF', part: '床', role: '仕上げ', measure: 'floor', cats: ['floor'] },
  { k: 'wD', part: '壁', role: '解体', measure: 'wall', cats: ['demoW'] },
  { k: 'wD2', part: '壁', role: '下の層も解体', measure: 'wall', cats: ['demoW'], layer: 2 },
  { k: 'wB', part: '壁', role: '下地', measure: 'wall', cats: ['board'] },
  { k: 'wF', part: '壁', role: '仕上げ', measure: 'wall', cats: ['wall'] },
  { k: 'cD', part: '天井', role: '解体', measure: 'ceil', cats: ['demoC'] },
  { k: 'cF', part: '天井', role: '仕上げ', measure: 'ceil', cats: ['ceil'] },
  { k: 'bF', part: '巾木', role: '', measure: 'base', cats: ['trim'] }
];
const inSlot = (l, s) => slotMatches(l, s);
const hasRoom = (l, id) => l.basis.rooms === 'all' || (Array.isArray(l.basis.rooms) && l.basis.rooms.includes(id));

/* 今その部屋に入っている品目（枠ごと） */
export function currentFin(p, roomId) {
  const o = {};
  SLOTS.forEach(s => { const l = p.lines.find(l => inSlot(l, s) && hasRoom(l, roomId)); o[s.k] = l ? l.itemId || '' : ''; });
  return o;
}

/* 今その部屋に入っている品番（枠ごと。その枠で部屋が属している行の code） */
export function currentFinCodes(p, roomId) {
  const o = {};
  SLOTS.forEach(s => { const l = p.lines.find(l => inSlot(l, s) && hasRoom(l, roomId)); o[s.k] = l ? String(l.code || '').trim() : ''; });
  return o;
}

/* 品番を選べる枠か（仕上げ材の区分＝床・壁・天井・巾木の仕上げだけ。解体・下地は品番を持たない） */
export const codeSlot = s => s.cats.some(c => CODE_CATS.includes(c));

/* 選んだ品目を入れる（rooms：部屋idの配列。fin：枠ごとの品目id、空ならその枠は外す。
 * codes：枠ごとの品番（仕上げを選ぶ場で選んだ物）。渡された枠は「同じ品目でも品番が違えば別の行」にし、
 * 渡されなかった枠は今まで通り品目だけで行を探す。
 * tints：枠ごとの代表色（カタログで選んだ品番の色。新しく作る行にだけ code と一緒に持たせ、
 * 3Dでその色味に寄せるために使う。今ある行の色は触らない） */
export function applyFin(p, rooms, fin, codes, tints) {
  const all = p.rooms.map(r => r.id), M = masterItems();
  SLOTS.forEach(s => {
    const want = fin[s.k] || '';
    const chosen = codes ? codes[s.k] : undefined;
    const match = l => l.itemId === want && lineCodeIs(l, chosen);
    p.lines.filter(l => inSlot(l, s)).forEach(l => {
      if (want && match(l)) return;
      if (l.basis.rooms === 'all') { if (rooms.some(id => all.includes(id))) l.basis.rooms = all.filter(id => !rooms.includes(id)); }
      else l.basis.rooms = l.basis.rooms.filter(id => !rooms.includes(id));
    });
    if (want) {
      let l = p.lines.find(l => inSlot(l, s) && match(l));
      if (l) { if (l.basis.rooms !== 'all') l.basis.rooms = [...new Set([...l.basis.rooms, ...rooms])]; }
      else {
        const it = M.find(i => i.id === want); if (!it) return;
        /* 品番は新しく作る行にだけ写す（今ある行の品番は触らない）。選んだ品番があればそれを、無ければマスターの先頭の品番 */
        const code = lineCodeFor(it, chosen);
        const tint = code && tints ? normTint(tints[s.k]) : '';
        const bs = slotLineBasis(s, it);
        p.lines.push({ id: uid('l'), itemId: it.id, name: it.name, spec: [it.spec, s.layer > 1 ? '（下の層）' : ''].filter(Boolean).join(' '), unit: it.unit, kind: it.kind || 'mat', price: it.price || '', cost: '', loss: '', sheet: it.sheet || 0, cat: it.cat, qty: '', ...(bs.slot ? { slot: bs.slot } : {}), basis: { measure: bs.measure, rooms: [...rooms] }, ...(code ? { code } : {}), ...(tint ? { tint } : {}), ...(s.layer > 1 ? { layer: s.layer } : {}) });
      }
    }
  });
  /* 部屋が1つも無くなった枠の行は消す（この画面で作った・部屋を外しただけの行） */
  p.lines = p.lines.filter(l => !(SLOTS.some(s => inSlot(l, s)) && Array.isArray(l.basis.rooms) && !l.basis.rooms.length));
  /* 床の仕上げを選ぶと、その部屋に床の仕上げタグが付く（設計4）。
   * タグは人の選択（出どころ 'human'・状態 'confirmed'）。床の仕上げを外したら
   * タグも外す。タグの名前は選んだ品目の名前（品番はタグ名にはしない）。
   * 仕上表から読んだ提案はここでは付けない（room.finishTag は人のタグだけ。
   * 表の提案は表示の時に legendLinks から作るため、読み直しでリセットされる） */
  const fF = fin['fF'] || '';
  rooms.forEach(id => {
    const r = p.rooms.find(x => x.id === id); if (!r) return;
    if (fF) { const it = M.find(i => i.id === fF); if (it) r.finishTag = { name: it.name, src: 'human', state: 'confirmed' }; }
    else if (r.finishTag && r.finishTag.src === 'human') delete r.finishTag;
  });
}

let lastFin = null, lastCodes = null;
export function openRoomFin(p, rooms, { title, onDone, usePreset } = {}) {
  const M = masterItems();
  /* 自社の標準の仕上げ（プリセット）：新しい部屋の時だけ、空の枠の初期値として入れる。今入っている物は上書きしない */
  const preset = loadPreset(), pFin = presetFinFor(preset, M);
  let first = currentFin(p, rooms[0]);
  let fromPreset = false;
  if (usePreset && pFin) { const before = first; first = mergeInitial(first, pFin); fromPreset = SLOTS.some(s => first[s.k] && !before[s.k]); }
  const opts = s => slotOpts(M, s);
  const row = s => {
    const lab = `<label class="f">${s.role || '品目'}<select class="in" data-slot="${s.k}"><option value="">${/解体/.test(s.role) ? '解体しない' : 'なし'}</option>${opts(s).map(i => `<option value="${esc(i.id)}" ${first[s.k] === i.id ? 'selected' : ''}>${esc(i.name)}${i.spec ? ' ' + esc(i.spec) : ''}（${yen(i.price)}/${esc(i.unit)}）</option>`).join('')}</select></label>`;
    /* 仕上げの枠には品番の選択も出す（材料を選んでいなくても出る。カタログで品番を選ぶと、その品番の材料が仕上げに付く） */
    const hint = s.k === 'fB' ? `<div class="small muted" data-manual-hint="fB" style="display:none">数量は③工事で手で入れます（m³・本は面積から自動では出ません）</div>` : '';
    return codeSlot(s) ? `<div>${lab}<div data-codebox="${s.k}"></div></div>` : lab + hint;
  };
  const parts = ['床', '壁', '天井', '巾木'];
  const names = rooms.map(id => (p.rooms.find(r => r.id === id) || {}).name).filter(Boolean);
  const m = modal({
    title: title || '部屋の仕上げを決める', wide: true,
    body: `<p class="small muted" style="margin-top:0">${esc(names.slice(0, 4).join('・'))}${names.length > 4 ? ` ほか${names.length - 4}部屋` : ''}。選んだ物は③工事に入り、数量は部屋の面積・長さから自動で出ます。仕上げの材料は、品番（色・柄）も選べます。</p>
      ${lastFin ? `<button class="btn sm" data-same style="margin-bottom:8px">前の部屋と同じにする</button>` : ''}
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:8px">${pFin ? `<button class="btn sm" data-preset-use>標準の仕上げを入れる</button>` : ''}<button class="btn sm" data-preset-save>${preset ? 'この仕上げで標準を上書き' : 'この仕上げを標準にする'}</button>${preset ? `<button class="btn sm ghost danger" data-preset-clear>標準を消す</button>` : ''}</div>
      ${fromPreset ? `<p class="small muted" style="margin-top:0">自社の「標準の仕上げ」を入れてあります。そのまま変えられます。</p>` : ''}
      ${parts.map(pt => `<div style="margin-bottom:10px"><b>${pt}</b><div class="grid g3" style="margin-top:4px">${SLOTS.filter(s => s.part === pt).map(row).join('')}</div></div>`).join('')}`,
    foot: `<button class="btn" data-later>あとで決める</button><button class="btn primary" data-ok>決定</button>`
  });
  const get = () => { const o = {}; m.el.querySelectorAll('[data-slot]').forEach(e => { o[e.dataset.slot] = e.value; }); return o; };
  /* 品番の選択（枠ごと）：pick＝登録品番・カタログから選んだ物、free＝この部屋だけの入力（入力があれば優先）。
   * tint＝選んだ品番の代表色（カタログにある時だけ。3Dでその色味に寄せるために使う）。
   * user＝この画面で入れた品番か（材料を変えた時に残す目印。最初から入っていた品番・登録品番の先頭は user ではない） */
  const CAT = catalogEntries();
  const curCodes = currentFinCodes(p, rooms[0]);
  const codeSel = {};
  const paintCode = k => {
    const box = m.el.querySelector(`[data-codebox="${k}"]`); if (!box) return;
    const sel = m.el.querySelector(`[data-slot="${k}"]`);
    const it = sel ? M.find(i => i.id === sel.value) : null;
    const reg = it ? codesOfItem(it) : [];
    const cs = codeSel[k] || (codeSel[k] = { pick: '', free: '', tint: '', user: false });
    box.innerHTML = `<div style="margin-top:2px">
      ${reg.length ? `<div class="row" style="gap:4px;flex-wrap:wrap">${reg.map(c => `<button type="button" class="btn sm ${!cs.free && cs.pick === c ? 'primary' : 'ghost'}" data-code-pick="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      <input class="in" data-code-free value="${esc(cs.free)}" placeholder="品番を入力（この部屋だけ）" aria-label="品番（この部屋だけ）" autocapitalize="characters" autocomplete="off" style="margin-top:4px;min-height:38px;font-size:13px">
      <div data-swatch style="margin-top:4px;${cs.tint ? '' : 'display:none'}"><span style="display:inline-block;width:14px;height:14px;border-radius:3px;border:1px solid var(--line);vertical-align:-2px;background:${esc(cs.tint || 'transparent')}" data-swatch-chip></span> <span class="small muted">代表色 <span data-swatch-code>${esc(cs.tint || '')}</span>（3Dの「仕上げで色分け」で、この色味に寄ります）</span></div>
      <input class="in" data-cat-q placeholder="カタログで探す（品番・品名・シリーズ）" aria-label="品番カタログで探す" autocapitalize="characters" autocomplete="off" style="margin-top:4px;min-height:38px;font-size:13px">
      <div data-cat-res style="margin-top:4px"></div>
      <div class="small muted" style="margin-top:2px">${it ? (reg.length ? '品番はボタンで選べます。下に入力すると、この部屋だけその品番になります（マスターには足しません）。' : 'この材料に品番は登録されていません。下に入力すると、この部屋だけその品番になります（マスターには足しません）。') + 'カタログで探して選ぶこともできます。' : '材料を選んでいない時は、品番だけ先に入れられます。下の「カタログで探す」で品番を選ぶと、その品番の材料が仕上げに付きます。'}</div></div>`;
    const inp = box.querySelector('[data-code-free]');
    inp.oninput = () => {
      cs.free = inp.value;
      if (String(inp.value || '').trim()) cs.user = true;
      cs.tint = tintOfCode(CAT, String(cs.free || '').trim() || cs.pick);
      box.querySelectorAll('[data-code-pick]').forEach(b => { b.className = 'btn sm ghost'; });
      const sw = box.querySelector('[data-swatch]');
      if (sw) { sw.style.display = cs.tint ? '' : 'none'; const chip = box.querySelector('[data-swatch-chip]'); if (chip) chip.style.background = cs.tint || 'transparent'; const sc = box.querySelector('[data-swatch-code]'); if (sc) sc.textContent = cs.tint; }
    };
    box.querySelectorAll('[data-code-pick]').forEach(b => { b.onclick = () => { cs.pick = b.dataset.codePick; cs.free = ''; cs.tint = tintOfCode(CAT, cs.pick); cs.user = true; paintCode(k); }; });
    /* カタログ検索：打つたびに結果の所だけ描き直す（入力欄はそのまま） */
    const cq = box.querySelector('[data-cat-q]'), cres = box.querySelector('[data-cat-res]');
    cq.oninput = () => {
      const hits = searchCatalog(CAT, cq.value, 12);
      cres.innerHTML = hits.length ? `<div style="display:grid;gap:4px">${hits.map(e => `<button type="button" class="btn sm ghost" data-cat-pick="${esc(e.code)}" style="text-align:left;min-height:38px">${e.tint ? `<span style="display:inline-block;width:12px;height:12px;border-radius:3px;border:1px solid var(--line);vertical-align:-1px;background:${esc(e.tint)}"></span> ` : ''}<b>${esc(e.code)}</b> <span class="small">${esc(catMakerName(e.mk))} ${esc(e.series)}${e.name ? ' ' + esc(e.name) : ''}${e.price ? ' ・ ' + esc(e.price) : ''}</span></button>`).join('')}</div>` : (cq.value.trim() ? (CAT.length ? '<div class="small muted">カタログに見つかりませんでした</div>' : '<div class="small muted">品番カタログは空です。お手持ちの品番データをCSVで取り込めます（単価マスターの「品番カタログ」から）。</div>') : '');
      cres.querySelectorAll('[data-cat-pick]').forEach(b => { b.onclick = () => {
        const e = entryOfCode(CAT, b.dataset.catPick); if (!e) return;
        /* カタログで品番を選んだら、その品番の材料が仕上げに付く（品番の登録がある材料を探す）。
         * 材料が決められない品番は、その枠の自由入力として残し、捨てない */
        const slot = SLOTS.find(s => s.k === k);
        const found = slot ? itemOfCode(opts(slot), e.code) : null;
        cs.pick = ''; cs.free = ''; cs.tint = e.tint; cs.user = true;
        if (found) {
          const selEl = m.el.querySelector(`[data-slot="${k}"]`);
          if (selEl) selEl.value = found.id;
          cs.pick = e.code;
          paintCode(k);
          toast(`品番 ${e.code} を選びました（${found.name}）`);
        } else {
          const any = itemOfCode(M, e.code);
          cs.free = e.code;
          paintCode(k);
          toast(any ? `品番 ${e.code} は「${any.name}」の品番です。この枠には付けられないので、品番だけ入れました` : `品番 ${e.code} を入れました。材料が決められないので、材料を選んでください`);
        }
      }; });
    };
  };
  /* 品番の選び直し（材料を変えた時など）。keepUser の時だけ、この画面で入れた品番を残す
   * （カタログで品番を先に入れてから材料を変えた時に、品番を捨てないため） */
  const setCodeSel = (k, codeStr, keepUser) => {
    const sel = m.el.querySelector(`[data-slot="${k}"]`);
    const it = sel ? M.find(i => i.id === sel.value) : null;
    const reg = it ? codesOfItem(it) : [];
    let pick = '', free = '', user = false;
    const c = String(codeStr || '').trim();
    const prev = codeSel[k];
    const prevCode = prev ? (String(prev.free || '').trim() || prev.pick || '') : '';
    if (c) { if (reg.includes(c)) pick = c; else free = c; }
    else if (keepUser && prev && prev.user && prevCode) { if (reg.includes(prevCode)) pick = prevCode; else free = prevCode; user = true; }
    else if (reg.length) pick = reg[0];
    codeSel[k] = { pick, free, tint: tintOfCode(CAT, free || pick), user };
    paintCode(k);
  };
  const refreshCodes = fromLast => { SLOTS.filter(codeSlot).forEach(s => { const sel = m.el.querySelector(`[data-slot="${s.k}"]`); setCodeSel(s.k, fromLast && lastCodes ? (lastCodes[s.k] || '') : (sel && sel.value === first[s.k] ? curCodes[s.k] : '')); }); };
  /* 床・下地で手で数量を入れる品目（m³・本）を選んだ時は、そのことを出す */
  const paintManualHint = () => { const h = m.el.querySelector('[data-manual-hint="fB"]'); if (!h) return; const sel = m.el.querySelector('[data-slot="fB"]'); const it = sel ? M.find(i => i.id === sel.value) : null; h.style.display = it && it.measure === 'manual' ? '' : 'none'; };
  SLOTS.filter(codeSlot).forEach(s => setCodeSel(s.k, curCodes[s.k]));
  paintManualHint();
  m.el.querySelectorAll('[data-slot]').forEach(sel => sel.addEventListener('change', () => { const k = sel.dataset.slot; if (m.el.querySelector(`[data-codebox="${k}"]`)) setCodeSel(k, sel.value === first[k] ? curCodes[k] : '', true); if (k === 'fB') paintManualHint(); }));
  const getCodes = () => { const o = {}; SLOTS.filter(codeSlot).forEach(s => { const cs = codeSel[s.k]; o[s.k] = cs ? (String(cs.free || '').trim() || cs.pick || '') : ''; }); return o; };
  /* 枠ごとの代表色（選んだ品番にカタログの代表色があれば、それを3Dへ渡す） */
  const getCodeTints = () => { const o = {}; SLOTS.filter(codeSlot).forEach(s => { const cs = codeSel[s.k]; const code = cs ? (String(cs.free || '').trim() || cs.pick || '') : ''; o[s.k] = cs ? (normTint(cs.tint) || tintOfCode(CAT, code)) : ''; }); return o; };
  const same = m.el.querySelector('[data-same]');
  if (same) same.onclick = () => { m.el.querySelectorAll('[data-slot]').forEach(e => { e.value = lastFin[e.dataset.slot] || ''; }); refreshCodes(true); paintManualHint(); toast('前の部屋と同じにしました。決定で入ります'); };
  const pUse = m.el.querySelector('[data-preset-use]');
  if (pUse) pUse.onclick = () => { const f = presetFinFor(loadPreset(), M); if (!f) { toast('標準の仕上げがありません', { bad: true }); return; } m.el.querySelectorAll('[data-slot]').forEach(e => { e.value = f[e.dataset.slot] || ''; }); refreshCodes(false); paintManualHint(); toast('標準の仕上げを入れました。決定で入ります'); };
  const pSave = m.el.querySelector('[data-preset-save]');
  if (pSave) pSave.onclick = () => {
    const fin = get();
    if (isEmptyFin(fin)) { toast('何も選ばれていないので、標準にはできません', { bad: true }); return; }
    if (savePreset(fin)) { toast('標準の仕上げにしました。次に部屋を作る時から、最初から入ります'); pSave.textContent = 'この仕上げで標準を上書き'; }
    else toast('標準を保存できませんでした', { bad: true });
  };
  const pClear = m.el.querySelector('[data-preset-clear]');
  if (pClear) pClear.onclick = () => { clearPreset(); toast('標準の仕上げを消しました'); pClear.remove(); if (pUse) pUse.remove(); pSave.textContent = 'この仕上げを標準にする'; };
  m.el.querySelector('[data-later]').onclick = () => m.close();
  m.el.querySelector('[data-ok]').onclick = () => {
    const fin = get(), codes = getCodes(); lastFin = fin; lastCodes = codes; applyFin(p, rooms, fin, codes, getCodeTints()); m.el.remove();
    const n = Object.values(fin).filter(Boolean).length;
    toast(n ? `仕上げを ${n} つ決めました（③工事に入りました）` : '仕上げを外しました');
    onDone && onDone();
  };
}
