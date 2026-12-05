/* 簡易フロー（sw.77）：開いたら「ファイルを開く」だけの入口と、読み込んだらすぐ出る区画の一覧。
 * 村中さんの指示（2026-12-05）：「まず始めにファイル読み込んで、区画ごとに床面積・壁面積・天井面積を出せるように」。
 * 既存の画面（ホーム・案件・詳細のステップ）は消さず、ここから「詳細」へ渡す。
 * 読み込みは PDF と同じ軽い経路（js/drawing.js の importDrawing）で、案件には plan だけを持つ図面として覚える。
 * 器具・ゾーン分けなどの詳しい解析は、詳細画面の「読み直す」で今まで通り行える。 */
import { state, registerView, setTop, go, newProject, findProject, touch, opts, render } from './app.js';
import { importDrawing, planCH, faceHeight, faceAreas } from './drawing.js';
import { icon, esc, fmt, toast, $ } from './ui.js';

/* iPhone では accept を付けるとファイルが選べなくなることがあるので付けない（project.js の DWG_ACCEPT と同じ扱い） */
const IOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const ACCEPT = IOS ? '' : '.jww,.jwc,.dxf,.pdf,application/pdf';
const SRC_LABEL = { user: '手入力', face: '図面の注記', plan: '図面の代表値', def: '標準' };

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
    st.innerHTML = '<span class="kspin" aria-hidden="true"></span>図面を読み込んでいます…';
    try {
      const res = await importDrawing(files);
      if (!res.plan || !res.plan.faces.length) { st.textContent = ''; toast(res.message || '部屋の区画が見つかりませんでした', { bad: true, ms: 8000 }); fi.value = ''; return; }
      const p = newProject();
      p.name = (files[0].name || '').replace(/\.[^.]+$/, '');
      p.drawing = { fileName: files.map(f => f.name).join('、'), at: Date.now(), plan: res.plan, fixtures: null, open: null, doors: [], doorPairs: [], fixG: '', fixGd: '', dims: [], dimCheck: null, unitEst: null };
      touch(p);
      go('#/zones/' + encodeURIComponent(p.id));
    } catch (e) {
      st.textContent = '';
      toast('図面を読み込めませんでした：' + e.message, { bad: true, ms: 8000 });
      fi.value = '';
    }
  };
});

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
  const plan = d.plan, defH = opts().ceilH;
  const rows = plan.faces.map(f => {
    const fh = faceHeight(plan, f, d.zoneH, defH);
    return { f, ...fh, ...faceAreas(f, fh.h) };
  });
  const tot = rows.reduce((s, r) => ({ floor: s.floor + r.floor, wall: s.wall + r.wall, ceil: s.ceil + r.ceil }), { floor: 0, wall: 0, ceil: 0 });
  const r2 = v => Math.round(v * 100) / 100;
  el.innerHTML = `
    <div class="card" style="margin-bottom:14px">
      <div class="row" style="gap:10px;flex-wrap:wrap;align-items:flex-start">
        <div style="flex:1;min-width:220px"><h2 style="margin:0 0 4px">${icon('layers').replace('<svg', '<svg style="width:18px;height:18px;vertical-align:-3px"')} ${esc(d.fileName || p.name || '図面')}</h2>
          <div class="sub" style="margin:0">区画 ${rows.length} 個${planCH(plan) ? `・図面の天井高 ${planCH(plan)}m` : ''}。壁の面積は「周りの長さ × 天井高」で、ドア・窓は引いていません（引くのは詳細の部屋計算です）。</div></div>
        <a class="btn primary" href="#/p/${encodeURIComponent(p.id)}/2">${icon('next')}詳細（仕上げ・見積）</a>
        <a class="btn" href="#/">別のファイルを開く</a>
      </div>
      <div class="ztot">
        <span class="rt"><i>床 合計</i><b>${fmt(r2(tot.floor))}</b><u>㎡</u></span>
        <span class="rt"><i>壁 合計</i><b>${fmt(r2(tot.wall))}</b><u>㎡</u></span>
        <span class="rt"><i>天井 合計</i><b>${fmt(r2(tot.ceil))}</b><u>㎡</u></span>
      </div>
    </div>
    <div class="tablewrap"><table class="list zlist">
      <thead><tr><th>区画</th><th class="r">床 ㎡</th><th class="r">壁 ㎡</th><th class="r">天井 ㎡</th><th class="r">天井高 m</th><th class="r hide-m">周りの長さ m</th></tr></thead>
      <tbody>${rows.map(r => `<tr>
        <td class="pname"><b>${esc(r.f.name || `区画 ${r.f.no || ''}`)}</b>${r.f.name ? `<small>区画 ${r.f.no || ''}</small>` : ''}</td>
        <td class="r num">${fmt(r.floor)}</td>
        <td class="r num">${fmt(r.wall)}</td>
        <td class="r num">${fmt(r.ceil)}</td>
        <td class="r"><div class="unitwrap" style="justify-content:flex-end"><input class="in num zhin" inputmode="decimal" type="number" step="0.01" min="0" data-face="${r.f.i}" value="${r.h}" aria-label="天井高"><span>m</span></div><small class="muted" style="display:block;text-align:right">${SRC_LABEL[r.src]}</small></td>
        <td class="r num hide-m">${fmt(r.perim)}</td>
      </tr>`).join('')}</tbody>
    </table></div>
    <p class="small muted" style="margin-top:10px">天井高は区画ごとに直せます（直した値はこの案件に覚えます）。天井の面積は床と同じです。</p>`;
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
});
