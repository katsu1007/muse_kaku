/* 簡易フロー（sw.77〜）：開いたら「ファイルを開く」だけの入口と、読み込んだらすぐ出る区画の一覧。
 * 村中さんの指示（2026-12-05）：「まず始めにファイル読み込んで、区画ごとに床面積・壁面積・天井面積を出せるように」。
 * sw.78：村中さんの指摘で、一覧に出す区画を「拾いが確かな物」だけに絞る。図面全体を覆う外側の区画・
 * 表題欄・表は除き（除いた件数は明示）、ほかの区画と重なる物は「要確認」に分ける（合計に入れない）。
 * 区画を選ぶと、その区画の工事内容（床・壁・天井）を単価マスターから選んで覚えられる。
 * sw.79：村中さんの指摘（「プレビューないから、どこの区画の面積か分からない」）で、一覧と工事パネルに
 * 図面のプレビュー（詳細側の planView を再利用）を付け、行⇔区画を結び付けた（選ぶと強調＋寄る）。
 * sw.80：村中さんの訂正（「解体項目を増やしたい」は項目の追加ではなく選び方の話）で、工事内容を
 * 部位ごとに複数選べるようにした（＋で選択欄を増やし、×で消す）。保存形は部位ごとの配列にし、
 * sw.78/79 の単一選択（文字列）は normZoneWork で配列として読み、移行で選択を失わない。
 * 既存の画面（ホーム・案件・詳細のステップ）は消さず、ここから「詳細」へ渡す。
 * CAD の読み込みは詳細と同じ readWithFixtures（器具・ドア・文字まで取る）を使う：表の検出で
 * トイレのブースなどを誤って除かないため、器具・ドアの材料が要る。PDF は今まで通り importDrawing。 */
import { state, registerView, setTop, go, newProject, findProject, touch, opts, render, masterItems, categories } from './app.js';
import { importDrawing, orderFaces, planCH, faceHeight, faceAreas, classifyFaces, faceBBox, normZoneWork } from './drawing.js';
import { planView } from './planview.js';
import { readWithFixtures } from './legacy.js';
import { rescueFixtures, mergeFixtures } from './fixrescue.js';
import { analyzeAll as analyzeFrame } from './reader2/index.js';
import { detectTableAreas } from './zones.js';
import { icon, esc, fmt, toast, modal, $ } from './ui.js';

/* iPhone では accept を付けるとファイルが選べなくなることがあるので付けない（project.js の DWG_ACCEPT と同じ扱い） */
const IOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const ACCEPT = IOS ? '' : '.jww,.jwc,.dxf,.pdf,application/pdf';
const SRC_LABEL = { user: '手入力', face: '図面の注記', plan: '図面の代表値', def: '標準' };
const OUT_LABEL = { frame: '図枠', title: '表題欄', table: '表', sheet: '使わない図', off: '区画ではない' };

/* 区画の拾いの確かさ：詳細側と同じ材料（解析の印＋表の検出＋幾何）で分ける。
 * 戻り値：Map（区画 i → { s: 'out' | 'check', why }）。入っていない区画は確か */
function zoneClassOf(d) {
  const plan = d.plan, outMap = new Map();
  const A = d.analysis;
  if (A && A.marks) Object.keys(A.marks).forEach(k => {
    const m = A.marks[k]; if (!m || m.s !== 'out') return;
    outMap.set(+k, OUT_LABEL[m.type] || '部屋ではない');
  });
  /* 表の検出は、器具・ドア・文字の材料がある時だけ走らせる（材料が無いと、格子状に並んだ
   * トイレのブースを表と誤るため。zones.js の検出は器具・ドアのある区画をマスにしない） */
  const texts = (d.src2 && d.src2.texts) || [], fixtures = d.fixtures || [], doors = d.doors || [];
  if (fixtures.length || doors.length || texts.length) {
    const ex = new Set(outMap.keys());
    try { detectTableAreas({ faces: plan.faces || [], texts, fixtures, doors, excluded: ex }); }
    catch (e) { console.warn('表の検出に失敗', e); }
    ex.forEach(i => { if (!outMap.has(i)) outMap.set(i, '表'); });
  }
  const cls = classifyFaces(plan, outMap);
  /* 解析の「保留」の印（決めきれない区画）は、幾何で確かになった物にも要確認として足す */
  if (A && A.marks) Object.keys(A.marks).forEach(k => {
    const m = A.marks[k]; if (m && m.s === 'hold' && !cls.has(+k)) cls.set(+k, { s: 'check', why: '決めきれない区画です' });
  });
  return cls;
}

/* 分類 → プレビュー（planView）の印。詳細側と同じ見た目にする：部屋ではない区画は字も塗りも出さず、
 * 要確認は点線の警告枠。選んだ区画は planView 側で印より先に強調される */
function zoneMarks(cls) {
  const marks = {};
  cls.forEach((c, i) => { marks[i] = c.s === 'out' ? { s: 'out', hide: true } : { s: 'hold' }; });
  return marks;
}

/* 一覧で選んでいる区画と、プレビューの拡大・位置（描き直しをまたいで覚える。案件が変わったら忘れる） */
let zsel = { pid: null, i: null };
let zpvView = null, zpvKeep = null;

/* ---------- 入口：ファイルを開く ---------- */
registerView('start', async el => {
  setTop('KAKU');
  const last = state.projects.find(p => p.drawing && p.drawing.plan);
  el.innerHTML = `
    <div class="startwrap">
      <div class="startlogo">K</div>
      <h2 class="starttitle">図面から、面積を拾う</h2>
      <p class="muted startlead">図面ファイル（JWW・DXF・PDF）を開くと、区画ごとの<br>床・壁・天井の面積がすぐに出ます。</p>
      <label class="btn primary startbtn">${icon('up')}図面ファイルを開く<input type="file" id="startFile" accept="${ACCEPT}" hidden></label>
      <div class="small muted" id="startStatus" style="min-height:20px"></div>
      ${last ? `<a class="btn" href="#/zones/${encodeURIComponent(last.id)}">${icon('layers')}前回の図面の区画を見る（${esc(last.name || '名前のない案件')}）</a>` : ''}
      <div class="startlinks">
        <a href="#/projects">案件の一覧</a><span>・</span><a href="#/home">ホーム</a><span>・</span><a href="#/master">単価マスター</a><span>・</span><a href="#/settings">設定</a>
      </div>
      <p class="small muted">仕上げ・見積・印刷は、区画の一覧から「詳細」で行えます。</p>
    </div>`;
  const fi = $('#startFile', el), st = $('#startStatus', el);
  fi.onchange = async () => {
    const files = [...fi.files]; if (!files.length) return;
    const img = files.find(f => /^image\//.test(f.type)) && !files.find(f => /\.(jww|jwc|dxf|pdf)$/i.test(f.name));
    if (img) { toast('写真・画像は、詳細画面の「寸法・なぞって間取りを作る」で使えます。案件の一覧から新しい案件を作ってください', { ms: 8000 }); fi.value = ''; return; }
    const cad = files.find(f => /\.(jww|jwc|dxf)$/i.test(f.name));
    st.innerHTML = '<span class="kspin" aria-hidden="true"></span>図面を読み込んでいます…';
    try {
      let p = null;
      if (cad) {
        /* 詳細と同じ読み取り（器具・ドア・文字まで）。拾いの確かさを分ける材料になる */
        const res = await readWithFixtures(cad, { step: msg => { st.innerHTML = `<span class="kspin" aria-hidden="true"></span>${esc(msg)}…`; } });
        if (!res.plan || !res.plan.faces.length) { st.textContent = ''; toast(res.message || '部屋の区画が見つかりませんでした', { bad: true, ms: 8000 }); fi.value = ''; return; }
        orderFaces(res.plan); res.plan.order = 2;
        /* 器具の救済（詳細側と同じ）：壁のレイヤーに埋もれた器具を拾い直す。表の検出で
         * ブースを守る材料にもなるので、解析の前に行う */
        let allFixtures = res.fixtures || null;
        if (res.rescue && res.rescue.ents && res.rescue.ents.length) {
          try {
            const rescued = rescueFixtures(res.rescue.ents, res.plan, res.rescue.rot || 0, res.fixtures || [], res.rescue.roles || {});
            if (rescued.length) allFixtures = mergeFixtures(res.fixtures || [], rescued);
          } catch (e) { console.warn('器具の救済に失敗', e); }
        }
        /* 案件は読み込みが成功してから作る（失敗した時に空の案件を残さない） */
        p = newProject();
        p.name = (cad.name || '').replace(/\.[^.]+$/, '');
        p.drawing = { fileName: cad.name, at: Date.now(), plan: res.plan, fixtures: allFixtures, open: res.open || null, doors: res.doorList || [], doorPairs: [], fixG: res.fixG || '', fixGd: res.fixGd || '', dims: [], dimCheck: null, unitEst: (res.plan && res.plan.unitEst) || null };
        /* 解析の材料（文字・長い線・ドア）は、詳細側と同じ形で覚えておく */
        p.drawing.src2 = { texts: res.texts || [], rawTexts: res.rawTexts || null, segs: (res.longSegs && res.longSegs.length) ? res.longSegs : [], doors: res.doorList || [] };
        /* 新しい読み取り（js/reader2）：図枠・表・表題欄の印。拾いの確かさを分けるのに使う */
        try { p.drawing.analysis = analyzeFrame({ segs: (res.longSegs && res.longSegs.length) ? res.longSegs : res.plan.segs, faces: res.plan.faces, texts: res.texts || [], fixtures: allFixtures || [], doors: res.doorList || [] }); }
        catch (e) { console.warn('新しい読み取りの解析に失敗', e); }
      } else {
        const res = await importDrawing(files);
        if (!res.plan || !res.plan.faces.length) { st.textContent = ''; toast(res.message || '部屋の区画が見つかりませんでした', { bad: true, ms: 8000 }); fi.value = ''; return; }
        p = newProject();
        p.name = (files[0].name || '').replace(/\.[^.]+$/, '');
        p.drawing = { fileName: files.map(f => f.name).join('、'), at: Date.now(), plan: res.plan, fixtures: null, open: null, doors: [], doorPairs: [], fixG: '', fixGd: '', dims: [], dimCheck: null, unitEst: null };
      }
      touch(p);
      go('#/zones/' + encodeURIComponent(p.id));
    } catch (e) {
      st.textContent = '';
      toast('図面を読み込めませんでした：' + e.message, { bad: true, ms: 8000 });
      fi.value = '';
    }
  };
});

/* ---------- 区画→工事内容の選択 ---------- */
const WORK_PARTS = [['floor', '床'], ['wall', '壁'], ['ceil', '天井']];
function openZoneWork(p, faceI) {
  const d = p.drawing, plan = d.plan, f = (plan.faces || []).find(x => x.i === faceI);
  if (!f) return;
  const fh = faceHeight(plan, f, d.zoneH, opts().ceilH), ar = faceAreas(f, fh.h);
  const M = masterItems(), CATS = categories();
  /* 保存済みの選択（sw.78/79 の文字列の形も、normZoneWork で配列にそろえて読む。移行で失わない） */
  const cur = normZoneWork((d.zoneWork || {})[faceI]);
  const selHtml = (part, val) => {
    const items = M.filter(i => i.measure === part);
    const groups = CATS.map(([k, name]) => {
      const its = items.filter(i => i.cat === k); if (!its.length) return '';
      return `<optgroup label="${esc(name)}">${its.map(i => `<option value="${esc(i.id)}"${i.id === val ? ' selected' : ''}>${esc(i.name)}${i.spec ? ` ${esc(i.spec)}` : ''}</option>`).join('')}</optgroup>`;
    }).join('');
    return `<select class="in zwsel" style="flex:1;min-width:0"><option value="">（選ばない）</option>${groups}</select>`;
  };
  const rowHtml = (part, val) => `<div class="row zwrow" style="gap:8px;margin-bottom:6px;align-items:center">${selHtml(part, val)}<button class="btn zwdel" style="flex:none;padding:2px 10px" title="この工事を消す" aria-label="この工事を消す">×</button></div>`;
  const qty = { floor: ar.floor, wall: ar.wall, ceil: ar.ceil };
  const m = modal({
    title: `${f.name || `区画 ${f.no || ''}`} の工事`,
    body: `
      <div id="zwPv" style="margin-bottom:12px"></div>
      <div class="sub" style="margin-bottom:12px">床 ${fmt(ar.floor)} ㎡・壁 ${fmt(ar.wall)} ㎡・天井 ${fmt(ar.ceil)} ㎡（天井高 ${fh.h}m）</div>
      <div id="zwWork">
      ${WORK_PARTS.map(([part, label]) => `<div class="zwpart" data-part="${part}" style="margin-bottom:14px">
        <div class="row" style="gap:8px;align-items:center;margin-bottom:6px"><b style="width:76px;flex:none;white-space:nowrap">${label}の工事</b><span class="small muted" style="white-space:nowrap">数量は1項目ごとに ${fmt(qty[part])} ㎡</span></div>
        <div class="zwrows">${(cur[part] && cur[part].length ? cur[part] : ['']).map(v => rowHtml(part, v)).join('')}</div>
        <button class="btn zwadd" data-part="${part}">＋ ${label}の工事を増やす</button>
      </div>`).join('')}
      </div>
      <p class="small muted" style="margin:4px 0 0">選んだ工事はこの区画に覚えます。1つの部位に複数の工事を選べます（＋で増やし、×で消します）。数量は1項目ごとに、その部位の面積です。見積への反映は「詳細（仕上げ・見積）」で行います。</p>`,
    foot: `<button class="btn primary" data-close>閉じる</button>`,
    onClose: () => { state.keepScroll = true; render(); }
  });
  /* 対象の区画が光ったプレビューを、パネルの上に差し込む（どの区画の工事か迷わないため）。
   * 描画は詳細側の planView をそのまま使う。選んだ区画へ寄せて出す */
  const pvBox = m.el.querySelector('#zwPv');
  if (pvBox) {
    try {
      const marks = zoneMarks(zoneClassOf(d));
      const view = planView(pvBox, plan, { selected: () => new Set([faceI]), marks: () => marks });
      const bb = faceBBox(f); if (bb) view.zoomTo(bb);
    } catch (e) { console.warn('工事パネルのプレビューに失敗', e); pvBox.remove(); }
  }
  /* 選択の保存：パネル内の選択欄を部位ごとに集めて、配列の形で覚える（後から足した行も拾えるよう、
   * まとめて workBox 側で受ける）。閉じる時に一覧へ反映される（onClose の render） */
  const workBox = m.el.querySelector('#zwWork');
  const saveWork = () => {
    const z = {};
    workBox.querySelectorAll('.zwpart').forEach(partEl => {
      const ids = [...partEl.querySelectorAll('.zwsel')].map(s => s.value).filter(Boolean);
      if (ids.length) z[partEl.dataset.part] = ids;
    });
    const zw = { ...(d.zoneWork || {}) }, zn = normZoneWork(z);
    if (Object.keys(zn).length) zw[faceI] = zn; else delete zw[faceI];
    d.zoneWork = zw;
    touch(p);
  };
  workBox.addEventListener('change', e => {
    const sel = e.target.closest('.zwsel'); if (!sel) return;
    /* 同じ部位で同じ工事を2つ選んだら2つ目を戻す（数量が二重に数えられるため） */
    if (sel.value) {
      const dup = [...sel.closest('.zwpart').querySelectorAll('.zwsel')].some(s => s !== sel && s.value === sel.value);
      if (dup) { sel.value = ''; toast('その工事は、もう選んであります'); }
    }
    saveWork();
  });
  workBox.addEventListener('click', e => {
    const add = e.target.closest('.zwadd');
    if (add) {
      const rows = add.closest('.zwpart').querySelector('.zwrows');
      rows.insertAdjacentHTML('beforeend', rowHtml(add.dataset.part, ''));
      const sel = rows.lastElementChild.querySelector('.zwsel'); if (sel) sel.focus();
      return;
    }
    const del = e.target.closest('.zwdel');
    if (del) {
      const partEl = del.closest('.zwpart');
      del.closest('.zwrow').remove();
      /* 行が全部無くなったら、空の選択欄を1つ戻す */
      if (!partEl.querySelector('.zwrow')) partEl.querySelector('.zwrows').insertAdjacentHTML('beforeend', rowHtml(partEl.dataset.part, ''));
      saveWork();
    }
  });
}

/* ---------- 区画の一覧：床・壁・天井 ---------- */
registerView('zones', async (el, route) => {
  const p = findProject(route.id);
  if (!p) { setTop('区画の面積'); el.innerHTML = `<div class="empty"><b>案件が見つかりません</b><a class="btn" href="#/">入口に戻る</a></div>`; return; }
  setTop('区画の面積');
  const d = p.drawing;
  if (!d || !d.plan || !(d.plan.faces || []).length) {
    el.innerHTML = `<div class="empty"><b>まだ図面が入っていません</b><p class="muted">図面ファイルを開くと、区画の一覧が出ます。</p><a class="btn primary" href="#/">ファイルを開く</a></div>`;
    return;
  }
  const plan = d.plan, defH = opts().ceilH, M = masterItems();
  /* プレビューの拡大・位置と、選んでいる区画は描き直しをまたいで覚える（案件が変わったら忘れる） */
  if (zsel.pid !== p.id) { zsel = { pid: p.id, i: null }; zpvView = null; zpvKeep = null; }
  else if (zpvView) { try { zpvKeep = zpvView.keep(); } catch (e) { zpvKeep = null; } }
  const cls = zoneClassOf(d);
  const rows = plan.faces.map(f => {
    const fh = faceHeight(plan, f, d.zoneH, defH);
    return { f, ...fh, ...faceAreas(f, fh.h), c: cls.get(f.i) || null };
  });
  const okRows = rows.filter(r => !r.c), chkRows = rows.filter(r => r.c && r.c.s === 'check'), outRows = rows.filter(r => r.c && r.c.s === 'out');
  const tot = okRows.reduce((s, r) => ({ floor: s.floor + r.floor, wall: s.wall + r.wall, ceil: s.ceil + r.ceil }), { floor: 0, wall: 0, ceil: 0 });
  const r2 = v => Math.round(v * 100) / 100;
  const workLine = f => {
    /* 保存形は部位ごとの配列（sw.78/79 の文字列も normZoneWork でそろえる）。一覧では名前を
     * 3つまで出し、残りは「他N件」とする（全部は工事パネルでたどれる） */
    const z = normZoneWork(d.zoneWork && d.zoneWork[f.i]);
    const flat = [];
    WORK_PARTS.forEach(([k, l]) => (z[k] || []).forEach(id => { const it = M.find(i => i.id === id); if (it) flat.push(`${l}：${it.name}`); }));
    if (!flat.length) return '';
    const shown = flat.slice(0, 3), rest = flat.length - shown.length;
    return `<small class="zwork">${esc(shown.join('／'))}${rest > 0 ? `／他${rest}件` : ''}</small>`;
  };
  const rowHtml = (r, muted) => { const rc = [muted ? 'zmuted' : '', zsel.i === r.f.i ? 'zselrow' : ''].filter(Boolean).join(' '); return `<tr data-zrow="${r.f.i}"${rc ? ` class="${rc}"` : ''}>
        <td class="pname zopen" data-zopen="${r.f.i}" title="工事を選ぶ"><b>${esc(r.f.name || `区画 ${r.f.no || ''}`)}</b>${r.f.name ? `<small>区画 ${r.f.no || ''}</small>` : ''}${workLine(r.f)}${r.c ? `<small class="zwhy">${esc(r.c.why)}</small>` : ''}</td>
        <td class="r num">${fmt(r.floor)}</td>
        <td class="r num">${fmt(r.wall)}</td>
        <td class="r num">${fmt(r.ceil)}</td>
        <td class="r"><div class="unitwrap" style="justify-content:flex-end"><input class="in num zhin" inputmode="decimal" type="number" step="0.01" min="0" data-face="${r.f.i}" value="${r.h}" aria-label="天井高"><span>m</span></div><small class="muted" style="display:block;text-align:right">${SRC_LABEL[r.src]}</small></td>
        <td class="r num hide-m">${fmt(r.perim)}</td>
      </tr>`; };
  const thead = `<thead><tr><th>区画（タップで工事を選ぶ）</th><th class="r">床 ㎡</th><th class="r">壁 ㎡</th><th class="r">天井 ㎡</th><th class="r">天井高 m</th><th class="r hide-m">周りの長さ m</th></tr></thead>`;
  el.innerHTML = `
    <div class="card" style="margin-bottom:14px">
      <div class="row" style="gap:10px;flex-wrap:wrap;align-items:flex-start">
        <div style="flex:1;min-width:220px"><h2 style="margin:0 0 4px">${icon('layers').replace('<svg', '<svg style="width:18px;height:18px;vertical-align:-3px"')} ${esc(d.fileName || p.name || '図面')}</h2>
          <div class="sub" style="margin:0">区画 ${okRows.length} 個${chkRows.length ? `・要確認 ${chkRows.length} 件` : ''}${planCH(plan) ? `・図面の天井高 ${planCH(plan)}m` : ''}。合計は、拾いが確かな区画だけの合計です。壁の面積は「周りの長さ × 天井高」で、ドア・窓は引いていません（引くのは詳細の部屋計算です）。</div></div>
        <a class="btn primary" href="#/p/${encodeURIComponent(p.id)}/2">${icon('next')}詳細（仕上げ・見積）</a>
        <a class="btn" href="#/">別のファイルを開く</a>
      </div>
      <div class="ztot">
        <span class="rt"><i>床 合計</i><b>${fmt(r2(tot.floor))}</b><u>㎡</u></span>
        <span class="rt"><i>壁 合計</i><b>${fmt(r2(tot.wall))}</b><u>㎡</u></span>
        <span class="rt"><i>天井 合計</i><b>${fmt(r2(tot.ceil))}</b><u>㎡</u></span>
      </div>
      ${outRows.length ? `<p class="small muted" style="margin:10px 0 0">図面の外枠・表など ${outRows.length} 件は、部屋ではないので除いてあります。</p>` : ''}
    </div>
    <div class="card" style="margin-bottom:14px">
      <div id="zonePv"></div>
      <p class="small muted" style="margin:8px 0 0">図面のプレビューです。一覧の行を選ぶと、その区画がここで光って近づきます。プレビューの区画をタップしても、一覧の行が選ばれます。要確認の区画は、点線の枠で出ます。</p>
    </div>
    <div class="tablewrap"><table class="list zlist">
      ${thead}
      <tbody>${okRows.map(r => rowHtml(r, false)).join('')}</tbody>
    </table></div>
    ${chkRows.length ? `
    <h3 style="margin:20px 0 6px">要確認の区画（${chkRows.length} 件）</h3>
    <p class="small muted" style="margin:0 0 8px">拾いが確かでない区画です。ほかの区画と重なっているため、そのまま足すと二重に数えます。合計には入れていません。行を選ぶと、上のプレビューで場所が分かります（点線の枠の所です）。</p>
    <div class="tablewrap"><table class="list zlist">
      ${thead}
      <tbody>${chkRows.map(r => rowHtml(r, true)).join('')}</tbody>
    </table></div>` : ''}
    <p class="small muted" style="margin-top:10px">天井高は区画ごとに直せます（直した値はこの案件に覚えます）。天井の面積は床と同じです。区画をタップすると、その区画の工事内容を選べます（1つの部位に複数も選べます）。</p>`;
  el.querySelectorAll('.zhin').forEach(inp => {
    inp.onchange = () => {
      const v = parseFloat(inp.value);
      const zh = { ...(d.zoneH || {}) };
      if (v > 0) zh[inp.dataset.face] = Math.round(v * 1000) / 1000; else delete zh[inp.dataset.face];
      d.zoneH = zh;
      touch(p);
      state.keepScroll = true;   // 一覧の下の方を直しても、先頭に戻らないように
      render();
    };
  });
  el.querySelectorAll('[data-zopen]').forEach(td => {
    td.onclick = () => openZoneWork(p, +td.dataset.zopen);
  });
  /* ---- プレビューと行の結び付け（sw.79） ---- */
  const pvBox = $('#zonePv', el);
  zpvView = null;
  if (pvBox) {
    const marks = zoneMarks(cls);
    const selectZone = (i, fromPv, toPv) => {
      zsel = { pid: p.id, i };
      el.querySelectorAll('[data-zrow]').forEach(tr => tr.classList.toggle('zselrow', +tr.dataset.zrow === i));
      if (zpvView) {
        zpvView.paint();
        const f = plan.faces.find(x => x.i === i), bb = f && faceBBox(f);
        if (bb) zpvView.zoomTo(bb);
      }
      /* 選んだ物が見える所まで画面を寄せる：プレビューから選んだら行へ、行から選んだらプレビューへ。
       * 名前をタップした時は工事パネル（そちらにもプレビューがある）が出るので、後ろの一覧は動かさない */
      if (fromPv) { const tr = el.querySelector(`[data-zrow="${i}"]`); if (tr) tr.scrollIntoView({ block: 'nearest' }); }
      else if (toPv) pvBox.scrollIntoView({ block: 'nearest' });
    };
    el.querySelectorAll('[data-zrow]').forEach(tr => {
      tr.addEventListener('click', e => { if (e.target.closest('input, select, a, button')) return; selectZone(+tr.dataset.zrow, false, !e.target.closest('[data-zopen]')); });
    });
    try {
      zpvView = planView(pvBox, plan, {
        keep: zpvKeep,
        selected: () => new Set(zsel.i != null ? [zsel.i] : []),
        marks: () => marks,
        onTap: i => { if (typeof i !== 'number') return; const c = cls.get(i); if (c && c.s === 'out') return; selectZone(i, true); }
      });
    } catch (e) { console.warn('区画のプレビューに失敗', e); pvBox.closest('.card').remove(); }
  }
});
