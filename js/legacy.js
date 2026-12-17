/* 器具とドア・開口の読み取り。
 * 前のKAKU（old/）の読み取りの部分を、画面に出さずに裏で動かして結果だけもらう。
 * 読み取りの精度を変えないため、前のKAKUのコードには手を入れない（テスト図面22枚と実図面で同じ結果になることを確かめてある）。
 * 前のKAKUの保存場所には、作業用の案件と図面を残さない（読み終わったら消す）。 */
import { stitchTexts } from './textstitch.js';
import { pairDoorArcs, widenDoorRuns } from './doorpair.js';

let readerPromise = null;
export function getReader() {
  if (readerPromise) return readerPromise;
  readerPromise = new Promise((resolve, reject) => {
    const f = document.createElement('iframe');
    f.title = '器具の読み取り'; f.setAttribute('aria-hidden', 'true');
    f.style.cssText = 'position:absolute;left:-9999px;top:0;width:1200px;height:800px;border:0;visibility:hidden';
    f.src = './old/index.html?reader=1';
    document.body.appendChild(f);
    let n = 0;
    const t = setInterval(() => {
      try {
        const W = f.contentWindow;
        const ef = W && W.document && W.document.getElementById('engineFrame');
        if (ef && ef.contentWindow && ef.contentWindow.KakuEngine && typeof W.runDrawingImport === 'function') { clearInterval(t); resolve(W); return; }
      } catch (e) { clearInterval(t); readerPromise = null; reject(new Error('器具の読み取りの部品を開けませんでした：' + e.message)); return; }
      if (++n > 300) { clearInterval(t); readerPromise = null; reject(new Error('器具の読み取りの部品が起動しませんでした')); }
    }, 100);
  });
  return readerPromise;
}

const wait = (fn, ms) => new Promise(res => { const t0 = Date.now(); const t = setInterval(() => { let v; try { v = fn(); } catch (e) { v = null; } if (v || Date.now() - t0 > ms) { clearInterval(t); res(v); } }, 100); });

/* JWW・DXF を読んで、図面（区画）・器具・ドア・開口を返す。
 * 前のKAKUの変数（KAKU_plan・current・data など）は let で宣言されていて window から見えないので、
 * 前のKAKUの中で式を評価して読み書きする（W.eval） */
export async function readWithFixtures(file, opt = {}) {
  /* 進み具合を画面に出す（opt.step）。出した後、画面が描き直せるように少しだけ待つ */
  const step = async msg => { if (!opt.step) return; try { opt.step(msg); } catch (e) { /* 表示だけなので続ける */ }
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); };
  await step('読み取りの準備をしています');
  const W = await getReader();
  const G = code => W.eval(code);
  const before = G('data.map(p=>p.id)');
  G('newProject()');
  const tmpId = G('current&&current.id');
  try {
    const tab = W.document.querySelector('.tab[data-tab=drawing]'); if (tab) tab.click();
    const dt = new W.DataTransfer();
    dt.items.add(new W.File([await file.arrayBuffer()], file.name, { type: file.type || 'application/octet-stream' }));
    W.document.getElementById('file').files = dt.files;
    await step('線を読んで、部屋の区画を探しています');
    G('KAKU_plan=null;KAKU_fix=null;runDrawingImport()');
    const ok = await wait(() => G('KAKU_plan'), 90000);
    if (!ok) throw new Error('図面を読めませんでした（時間切れ）');
    await wait(() => G('KAKU_fix'), 8000);
    await step('器具・ドア・開口を調べています');
    const R = G(`(()=>{const P=KAKU_plan,F=KAKU_fix,q=v=>Math.round(v*1000)/1000;
      const plan={segs:P.segs.map(s=>s.map(q)),dsegs:(P.dsegs||[]).map(s=>s.map(q)),gsegs:(P.gsegs||[]).map(s=>s.map(q)),
        faces:P.faces.map(f=>({i:f.i,name:f.name||'',area:f.area,peri:f.peri,ch:f.ch||0,poly:f.poly.map(p=>[q(p[0]),q(p[1])]),amb:f.amb||undefined})),titles:(P.titles||[]).slice(0,40),unitEst:P.unitEst||null};
      let fixtures=[],open={};
      if(F&&F.fx){fixtures=F.fx.map(x=>{let o=null;try{o=KF_OUT[x.t]?KF_outPt(x):null}catch(e){}return{t:x.t,b:KF_gbox(x.b).map(q),back:KF_gback(x.back)||'',out:o?o.map(q):null}});
        const O=(typeof KX_openScan==='function'&&KX_openScan())||{};
        Object.keys(O).forEach(k=>{open[k]=O[k].map(r=>({ty:r.ty,len:Math.round(r.len*100)/100,a:r.a.map(q),b:r.b.map(q),n:r.n.map(q)}))})}
      return JSON.stringify({plan,fixtures,open,doors:F&&F.doors?F.doors.length:0,doorList:(F&&F.doors||[]).filter(d=>d&&d.c).map(d=>({c:d.c.map(q),m:(d.m||d.c).map(q),r:+d.r||0.8})),fixG:F&&F.g||'',fixGd:F&&F.gd||''})})()`);
    const out = JSON.parse(R);
    /* 取り込み時の診断表示（js/groupdiag.js）の材料：読み込みの各段階で起きた
     * 問題を短い文で集める（表示だけ。健康な図面では空のまま）。 */
    out.diag = [];
    /* 画面に出す線：読み取りの部品は線が9,000本を超えると「何本かおきに1本」に間引いて渡してくる（壁が途切れて見える・タップできない）。
     * 読み取りに使った線を全部もらって入れ替える。開口（扉の無い開口）の計算は前のKAKUの中で今まで通り間引いた線のまま行うので、数字は変わらない */
    try {
      const E = W.document.getElementById('engineFrame').contentWindow;
      const all = JSON.parse(E.eval(`(()=>{if(!RG||!RG.faces||!RG.faces.length)return'null';const M=rgM(),on=new Set(RG.groups.filter(g=>g.on).map(g=>g.key)),q=v=>Math.round(v*1000)/1000,o=[];
        RG.segs.forEach((s,i)=>{if(!on.has(gkey(s))&&!(RG.gridRescue&&RG.gridRescue.has(i)))return;if(RG.autoHatch&&RG.hatch&&RG.hatch.has(i))return;const a=KAKU_rerot([s[1]*M,s[2]*M],M),b=KAKU_rerot([s[3]*M,s[4]*M],M);o.push([q(a[0]),q(a[1]),q(b[0]),q(b[1])])});
        return JSON.stringify(o)})()`));
      if (Array.isArray(all) && all.length > out.plan.segs.length) { out.plan.segsThin = out.plan.segs.length; out.plan.segs = all; }
    } catch (e) { console.warn('図面の線を全部もらえませんでした（間引いた線で続けます）', e); }
    /* 図面の文字（新しい読み取り js/reader2 が使う）。読み取りの部品の中身を「読むだけ」で、今の読み取りの結果は変えない。取れなくても読み込みは続ける */
    try {
      const E = W.document.getElementById('engineFrame').contentWindow;
      out.texts = JSON.parse(E.eval(`JSON.stringify((RG.texts||[]).map(t=>{const M=rgM(),p=KAKU_rerot([t.x*M,t.y*M],M);return{t:String(t.t||'').trim(),x:Math.round(p[0]*1000)/1000,y:Math.round(p[1]*1000)/1000}}).filter(t=>t.t).slice(0,4000))`));
    } catch (e) { out.texts = []; out.diag.push('文字の取り出しに失敗'); }
    /* 図面の長い縦・横の線（1m以上。図枠を探すのに使う）。画面に出す線（plan.segs）は数が多い図面では間引いてあるので、間引く前の線から取る */
    try {
      const E = W.document.getElementById('engineFrame').contentWindow;
      out.longSegs = JSON.parse(E.eval(`(()=>{const M=rgM(),o=[];RG.segs.forEach(s=>{const a=KAKU_rerot([s[1]*M,s[2]*M],M),b=KAKU_rerot([s[3]*M,s[4]*M],M),dx=Math.abs(b[0]-a[0]),dy=Math.abs(b[1]-a[1]);if(Math.max(dx,dy)<1||Math.min(dx,dy)>0.01)return;o.push([a[0],a[1],b[0],b[1]].map(v=>Math.round(v*1000)/1000))});return JSON.stringify(o.slice(0,60000))})()`));
    } catch (e) { out.longSegs = []; }
    /* 器具の形の材料：線のグループのON/OFFに関係なく、図面の線を全部もらう。
     * 器具のレイヤーは区画探しのグループから外れていることがあり（点線名でもない
     * グループは plan.segs にも plan.dsegs にも残らない）、plan の線だけでは器具の
     * 輪郭が無い図面がある（ジェイテクト高等学園がそうだった）。ハッチングの線は
     * 形ではないので除く。使うのは js/fixshape.js の特徴取り出しだけで、線そのものは
     * 案件に覚えない（特徴だけを器具に付け足す）。多すぎる図面では無しにして、
     * 呼び出し側は plan の線で代用する */
    /* 線の説明の割合（js/coverage.js）のレイヤー別集計の材料：allSegs と同じ順序・
     * 同じハッチ除外条件のレイヤー名配列も一緒にもらう。既存の出力は変えない */
    try {
      const E = W.document.getElementById('engineFrame').contentWindow;
      const allSL = JSON.parse(E.eval(`(()=>{if(!RG||!RG.segs)return'null';const M=rgM(),q=v=>Math.round(v*1000)/1000,o=[],ly=[];RG.segs.forEach((s,i)=>{if(RG.autoHatch&&RG.hatch&&RG.hatch.has(i))return;const a=KAKU_rerot([s[1]*M,s[2]*M],M),b=KAKU_rerot([s[3]*M,s[4]*M],M);o.push([q(a[0]),q(a[1]),q(b[0]),q(b[1])]);ly.push(String(s[0]||''))});return JSON.stringify({segs:o,layers:ly})})()`));
      if (allSL && Array.isArray(allSL.segs) && allSL.segs.length && allSL.segs.length <= 150000) { out.allSegs = allSL.segs; if (Array.isArray(allSL.layers) && allSL.layers.length === allSL.segs.length) out.allSegLayers = allSL.layers; }
    } catch (e) { console.warn('器具の形の材料を取れませんでした', e); out.diag.push('全線の取り出しに失敗'); }
    /* 表示OFFのグループの文字（js/groupdiag.js）の材料：JWWのレイヤグループ
     * （glay）ごとに、表示OFF（J.gst===0）の物の文字を数える。エンジンの
     * RG.texts には表示ONの物の文字しか無いため（sample10は448件＝group0だけ）、
     * OFFの文字はエンジンの jwwRead でファイルそのものから数える（ezjww相当の
     * 信号を KAKU 自身の読み取りで取る。ezjwwのバンドルはしない）。
     * ブロックの中身は親のグループを引き継ぐ（KE_parseJWW の walk と同じ）。
     * DXFにはグループが無いので JWW だけ。取れなくても読み込みは続ける。
     * texts は4000件で切るが、counts は切る前の正確な件数（表示の件数用）。
     * geom は OFFグループの図形の件数（sen＝線・enko＝円・円弧。ブロックの中身も
     * 親のグループで数える。RG.segs には OFFグループの線が入らないため、線の本数は
     * groupStats では取れず、ここで数える。sample10 group1は705件） */
    out.glayDiag = null;
    if (!/\.dxf$/i.test(file.name || '')) {
      try {
        const E2 = W.document.getElementById('engineFrame').contentWindow;
        E2.__kxBuf = await file.arrayBuffer();
        const gd = JSON.parse(E2.eval(`(()=>{const J=jwwRead(window.__kxBuf);if(!J||!J.items)return null;
          const names=(J.glayName||[]),st=(J.gst||[]),lists={};(J.lists||[]).forEach(l=>{lists[l.num]=l});
          const texts=[],counts={},geom={};let maxG=names.length-1;
          const walk=(arr,gIn,depth)=>arr.forEach(o=>{const g=gIn!=null?gIn:(o.glay||0);if(g>maxG)maxG=g;
            if(o.t==='moji'&&o.s&&String(o.s).trim()&&st[g]===0){counts[g]=(counts[g]||0)+1;if(texts.length<4000)texts.push({t:String(o.s).trim(),g})}
            if((o.t==='sen'||o.t==='enko')&&st[g]===0){geom[g]=(geom[g]||0)+1}
            if(o.t==='block'&&depth<8){const L=lists[o.num];if(L)walk(L.items||[],g,depth+1)}});
          walk(J.items||[],null,0);
          const groups=[];for(let i=0;i<=maxG;i++)groups.push({layer:String(names[i]||('グループ-'+(i+1))),on:st[i]!==0});
          return JSON.stringify({groups,texts,counts,geom})})()`));
        if (gd && Array.isArray(gd.groups)) out.glayDiag = gd;
      } catch (e) { console.warn('表示OFFグループの文字を取れませんでした', e); out.glayDiag = null; }
    }
    /* 電気の拾いの材料：レイヤー名つきの線（電気系レイヤーの物だけ）と、全レイヤーの本数・長さ・外形。
     * 読み取りには使わない（js/eleccount.js が、電気の図だと分かった面の中でだけ数える）。
     * 線そのものは案件に覚えず、数えた結果（drawing.elec）だけを覚える。
     * レイヤー名の正規表現は js/eleccount.js の ELEC_LAYER_RE と同じ物を使うこと */
    out.lyr = null;
    try {
      const E = W.document.getElementById('engineFrame').contentWindow;
      const lyr = JSON.parse(E.eval(`(()=>{if(!RG||!RG.segs)return'null';const M=rgM(),q=v=>Math.round(v*1000)/1000,st={},o=[];const RE=/ELEC|LITE|LIGHT|POWR|POWER|SWITCH|FIXT|ALRM|FIRE|電気|照明|電源|感知|防災|スイッチ|コンセント/i;
        RG.segs.forEach((s,i)=>{if(RG.autoHatch&&RG.hatch&&RG.hatch.has(i))return;const ly=String(s[0]||'');const a=KAKU_rerot([s[1]*M,s[2]*M],M),b=KAKU_rerot([s[3]*M,s[4]*M],M);const t=st[ly]||(st[ly]={n:0,len:0,x0:Infinity,y0:Infinity,x1:-Infinity,y1:-Infinity});t.n++;t.len+=Math.hypot(b[0]-a[0],b[1]-a[1]);t.x0=Math.min(t.x0,a[0],b[0]);t.y0=Math.min(t.y0,a[1],b[1]);t.x1=Math.max(t.x1,a[0],b[0]);t.y1=Math.max(t.y1,a[1],b[1]);
          if(RE.test(ly)&&o.length<60000)o.push([ly,q(a[0]),q(a[1]),q(b[0]),q(b[1])])});
        return JSON.stringify({stats:Object.entries(st).map(([layer,v])=>({layer,n:v.n,len:Math.round(v.len*100)/100,box:[q(v.x0),q(v.y0),q(v.x1),q(v.y1)]})),segs:o})})()`));
      if (lyr) out.lyr = lyr;
    } catch (e) { console.warn('電気の材料を取れませんでした', e); out.diag.push('レイヤー集計の取り出しに失敗'); }
    /* 器具の救済の材料：壁のレイヤー（長い直線が長さの6割以上）なのに扉の円弧もあるレイヤーは、壁も器具も同じレイヤーに描く図面の物。
     * 読み取り（KF_build）は壁のレイヤーを丸ごと外すので、そのレイヤーの器具が消えてしまう。ここでは材料（そのレイヤーの図形と
     * レイヤーの役割）だけをもらって、器具の判定はアプリ側（js/fixrescue.js）に任せる。取れなくても読み込みは続ける */
    out.rescue = null;
    try {
      await step('器具の取りこぼしが無いか調べています');
      G(`window.__kxRescue='__pending';window.__kxDoorArcs='__pending';(async()=>{try{
        const inp=document.getElementById('file'),file=inp&&inp.files&&inp.files[0];
        if(!file){window.__kxRescue='null';window.__kxDoorArcs='null';return}
        const nm=(file.name||'').toLowerCase();let R=null;
        if(/\\.dxf$/.test(nm)){const buf=await file.arrayBuffer();let str;try{str=new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch(e){str=new TextDecoder('shift_jis').decode(buf)}R=KE_parseDXF(str)}
        else{const buf=await file.arrayBuffer();R=await KE_parseJWW(buf,{blocks:true})}
        if(!R||!R.ents||!R.ents.length){window.__kxRescue='null';window.__kxDoorArcs='null';return}
        KE_scaleUnits(R);const fac=1/1000;let rot=0;try{rot=(KAKU_fix&&KAKU_fix.rot)||0}catch(e){}
        if(!rot){try{rot=KF_angle(KAKU_plan)||0}catch(e){}}
        if(rot){const T=p=>{const q=KF_L([p[0]/1000,p[1]/1000],rot);return[q[0]*1000,q[1]*1000]};R.ents.forEach(e=>{['a','b','c','p'].forEach(k=>{if(e[k]&&e[k].length===2)e[k]=T(e[k])});if(e.pts)e.pts=e.pts.map(T);if(e.ell)e.ell=e.ell.map(T)})}
        let roles={};try{const c=KE_classify(R.ents,R.ltab||{});Object.keys(c).forEach(k=>roles[k]=c[k].role)}catch(e){}
        const P=KF_P();let X0=Infinity,Y0=Infinity,X1=-Infinity,Y1=-Infinity;
        P.segs.forEach(s=>{X0=Math.min(X0,s[0],s[2]);X1=Math.max(X1,s[0],s[2]);Y0=Math.min(Y0,s[1],s[3]);Y1=Math.max(Y1,s[1],s[3])});
        X0-=.3;Y0-=.3;X1+=.3;Y1+=.3;
        const L=[],st={},doorLy=new Set(),doorArcs=[];const q3=v=>Math.round(v*1000)/1000;
        R.ents.forEach(e=>{if(e.k==='text'||e.k==='insert'||e.k==='solid')return;let pts=null,cv=0;
          if(e.k==='line')pts=[e.a,e.b];
          else if(e.k==='poly')pts=e.closed&&e.pts.length>2?[...e.pts,e.pts[0]]:e.pts;
          else if(e.k==='arc'){pts=e.pts||[];if(e.r*fac>=.45&&e.r*fac<=1.25&&Math.abs(Math.abs(e.sweep||0)-90)<25&&!KF_SKIP.test(e.ly||''))doorLy.add(e.ly||'')}
          else if(e.k==='circle'&&e.ell)pts=e.ell;
          else if(e.k==='circle'){const cc=e.c,r=e.r*fac;if(!(r>0))return;const nn=r<.05?8:16;pts=Array.from({length:nn+1},(_,k)=>[cc[0]+e.r*Math.cos(k*2*Math.PI/nn),cc[1]+e.r*Math.sin(k*2*Math.PI/nn)])}
          if(!pts||pts.length<2)return;
          const m=pts.map(p=>[p[0]*fac,p[1]*fac]);
          if(e.k==='line'){if(KF_bent(m))cv=1}else if(e.k==='poly'){if(e.bul||KF_bent(m)>=4)cv=1}else cv=1;
          let b=[Infinity,Infinity,-Infinity,-Infinity];m.forEach(p=>{b=[Math.min(b[0],p[0]),Math.min(b[1],p[1]),Math.max(b[2],p[0]),Math.max(b[3],p[1])]});
          if(b[0]<X0||b[2]>X1||b[1]<Y0||b[3]>Y1)return;
          const s=st[e.ly||'']||(st[e.ly||'']={t:0,l:0,n:0});
          for(let k=1;k<m.length;k++){const d=Math.hypot(m[k][0]-m[k-1][0],m[k][1]-m[k-1][1]);s.t+=d;if(d>=1.2&&!cv){s.l+=d;s.n++}}
          /* ドア円弧のペア化（js/doorpair.js）の材料：読み取りのドア検出（半径0.45〜1.25）より
           * 広い範囲の円弧を、中心・半径・端点（m）で集める。使うのはペア化だけで、救済には影響しない */
          if(e.k==='arc'){const rr=e.r*fac,sww=Math.abs(e.sweep||0);if(rr>=.30&&rr<=1.45&&sww>=65&&sww<=115&&!KF_SKIP.test(e.ly||'')&&e.c&&m.length>=2)doorArcs.push({c:[q3(e.c[0]*fac),q3(e.c[1]*fac)],r:q3(rr),a:[q3(m[0][0]),q3(m[0][1])],b:[q3(m[m.length-1][0]),q3(m[m.length-1][1])]})}
          L.push(e)});
        window.__kxDoorArcs=JSON.stringify(doorArcs);
        const FURN=/家具|什器|備品|データ|デスク|FURN|DATA/i;
        const cand=new Set(Object.keys(st).filter(ly=>{const s=st[ly];return s.n>=6&&s.t>0&&s.l/s.t>=.6&&doorLy.has(ly)&&!KF_SKIP.test(ly)&&!FURN.test(ly)}));
        if(!cand.size){window.__kxRescue='null';return}
        const q=v=>v;
        const ents=L.filter(e=>cand.has(e.ly||'')).map(e=>{const o={k:e.k,ly:e.ly||''};
          if(e.k==='line'){o.a=e.a.map(q);o.b=e.b.map(q)}
          else if(e.k==='poly'){o.pts=e.pts.map(p=>p.map(q));o.closed=!!e.closed;if(e.bul)o.bul=true}
          else if(e.k==='arc'){o.pts=(e.pts||[]).map(p=>p.map(q));if(e.c)o.c=e.c.map(q);o.r=e.r;o.sweep=e.sweep}
          else if(e.k==='circle'){if(e.c)o.c=e.c.map(q);o.r=e.r;if(e.ell)o.ell=e.ell.map(p=>p.map(q))}
          return o});
        window.__kxRescue=JSON.stringify({ents,roles,rot});
      }catch(e){window.__kxRescue='null';window.__kxDoorArcs='null'}})()`);
      const rj = await wait(() => { const v = G('window.__kxRescue'); return (typeof v === 'string' && v !== '__pending') ? v : null; }, 90000);
      if (rj && rj !== 'null') { try { out.rescue = JSON.parse(rj); } catch (e) { out.rescue = null; } }
    } catch (e) { console.warn('器具の救済の材料を取れませんでした', e); out.rescue = null; out.diag.push('器具の救済の材料の取り出しに失敗'); }
    /* ドア円弧のペア化（親子ドア・両開き）：救済の材料取りのついでに集めた円弧からペアを作り、
     * openScan のドアランをペア全幅に広げる（js/doorpair.js）。小さい扉（375〜400mm）は
     * 読み取りのドア検出の半径下限（0.45m）未満で doorList に入らず、親子ドアが片開きとして
     * 引かれていたのを直す。材料が取れない・ペアが無ければ従来通り（out.open は不変） */
    out.doorPairs = [];
    try {
      const aj = G('window.__kxDoorArcs');
      const arcs = (typeof aj === 'string' && aj !== '__pending' && aj !== 'null') ? JSON.parse(aj) : null;
      if (arcs && arcs.length) {
        const pairs = pairDoorArcs(arcs);
        if (pairs.length) {
          out.doorPairs = pairs.map(p => ({ kind: p.kind, w: p.w, big: { c: p.big.c, r: p.big.r }, small: { c: p.small.c, r: p.small.r }, mid: p.mid }));
          out.open = widenDoorRuns(out.open, out.doorPairs).open;
        }
      }
    } catch (e) { console.warn('ドアのペア化に失敗', e); out.diag.push('ドアのペア化に失敗'); }
    /* 新しい読み取り・段階3：線のまとまりの「使う・使わない」を選び直して、同じ区画探しをもう一度回す。
     * opt.regroup(out, raw) が「使わないにするまとまりの番号」を返した時だけ回す。回した後は元の選び方に戻して探し直すので、今の読み取りの結果は変わらない。
     * 開口（ドア・扉の無い開口）は、前のKAKUの調べ方に、探し直した区画を一時的に渡して出す */
    if (opt.regroup) {
      await step('新しい読み取り（試し）の区画を探しています');
      try {
        const E = W.document.getElementById('engineFrame').contentWindow;
        const raw = JSON.parse(E.eval(`(()=>{const M=rgM(),ix=new Map(RG.groups.map((g,i)=>[g.key,i])),q=v=>Math.round(v*1000)/1000;
          return JSON.stringify({groups:RG.groups.map(g=>({layer:g.layer,on:!!g.on})),segs:RG.segs.map(s=>{const a=KAKU_rerot([s[1]*M,s[2]*M],M),b=KAKU_rerot([s[3]*M,s[4]*M],M),i=ix.get(gkey(s));return [q(a[0]),q(a[1]),q(b[0]),q(b[1]),i==null?-1:i]})})})()`));
        const off = (opt.regroup(out, raw) || []).filter(i => raw.groups[i] && raw.groups[i].on);
        /* 壁らしくない1本線（机・椅子・テーブル・器具など）も外す（rgSingleLines。2本線の壁の図面だけ）。外した本数は out.single に */
        E.__kxOff = off;
        const n1 = E.eval(`(()=>{const keep=RG.groups.map(g=>g.on);let n=0;try{window.__kxOff.forEach(i=>{RG.groups[i].on=false});
          const so=(typeof rgSingleLines==='function')?rgSingleLines():new Set();n=so.size;
          if(!window.__kxOff.length&&!n){window.__kxP2=null;return 0}
          RG.segOff=so;rgCompute();window.__kxP2=KakuEngine.plan()}finally{delete RG.segOff;RG.groups.forEach((g,i)=>{g.on=keep[i]});if(n||window.__kxOff.length)rgCompute()}return n})()`);
        out.single = +n1 || 0;
        if (off.length || out.single) {
          const P2 = E.__kxP2; E.__kxP2 = null;
          if (P2 && P2.faces && P2.faces.length) {
            W.__kxP2 = P2;
            const R2 = JSON.parse(G(`(()=>{const keep=KAKU_plan,P=window.__kxP2,q=v=>Math.round(v*1000)/1000,open={};let O={};
              try{KAKU_plan=P;O=(typeof KX_openScan==='function'&&KX_openScan())||{}}finally{KAKU_plan=keep}
              Object.keys(O).forEach(k=>{open[k]=O[k].map(r=>({ty:r.ty,len:Math.round(r.len*100)/100,a:r.a.map(q),b:r.b.map(q),n:r.n.map(q)}))});
              return JSON.stringify({open,faces:P.faces.map(f=>({i:f.i,name:f.name||'',area:f.area,peri:f.peri,ch:f.ch||0,poly:f.poly.map(p=>[q(p[0]),q(p[1])]),amb:f.amb||undefined}))})})()`));
            W.__kxP2 = null;
            out.v2 = { faces: R2.faces, open: (out.doorPairs && out.doorPairs.length) ? widenDoorRuns(R2.open, out.doorPairs).open : R2.open, off };
          }
        }
      } catch (e) { console.warn('区画の探し直しに失敗', e); }
    }
    /* DXF の文字つなぎ：言葉を1文字ずつ描く DXF では、読み取りの文字がバラバラのまま渡ってくる
     * （部屋名が判定の材料にならない）。ここでだけ単語に戻し、元の並びは rawTexts に残す。
     * JWW の文字は最初から言葉になっているので触らない。つなぎ方は js/textstitch.js（自前実装） */
    if (/\.dxf$/i.test(file.name || '') && out.texts && out.texts.length) {
      try {
        const st = stitchTexts(out.texts);
        if (st.parts) { out.rawTexts = out.texts; out.texts = st.texts; out.stitch = { joined: st.joined, parts: st.parts }; }
      } catch (e) { console.warn('文字のつなぎに失敗', e); }
    }
    return out;
  } finally {
    /* 作業用の案件と、その図面の保存を消す（前のKAKUの案件一覧に残さない） */
    try {
      if (tmpId != null && !before.includes(tmpId)) {
        W.__kxTmp = tmpId;
        G(`data=data.filter(p=>p.id!==window.__kxTmp);if(!data.length)data=[blank()];current=null;save();
          localStorage.removeItem('kaku-plan-'+window.__kxTmp);localStorage.removeItem('kaku-fix-'+window.__kxTmp)`);
      }
    } catch (e) { console.warn('作業用の案件を消せませんでした', e); }
  }
}

/* 前のKAKUに渡す時の種類：前のKAKUに無い種類（ステンレス流し）は、形が同じ洗面カウンターとして渡す */
export const oldType = t => t === 'trough' ? 'counter' : t;
export const FIX_NAMES = { toilet: '便器', urinal: '小便器', counter: '洗面台', sink: '手洗器・流し', slop: 'SK（掃除流し）', trough: 'ステンレス流し（長い手洗い）', bath: '浴槽', kitchen: 'キッチン', unknown: '判定保留', other: '器具ではない' };
/* 器具の種類ごとの、明細に入れる品目の初め（本体・取付手間）。画面で変えられる */
export const FIX_ITEMS = {
  toilet: ['s-b-wc1', 's-l-wc-on'], urinal: ['s-b-ur', 's-l-ur-on'], counter: ['s-b-wb600', 's-l-wb-on'], sink: ['s-b-hw', 's-l-hw-on'],
  slop: ['s-b-sk', 's-l-sk-on'], trough: ['s-b-sst', 's-l-sst-on'], bath: ['fx-ub', 's-l-ub-on'], kitchen: ['fx-kitchen', 's-l-ki-on']
};
export const FIX_WORDS = { toilet: ['便器', 'トイレ'], urinal: ['小便器'], counter: ['洗面'], sink: ['手洗', '流し'], slop: ['SK', '掃除流し'], trough: ['ステンレス流し'], bath: ['ユニットバス', '浴'], kitchen: ['キッチン'] };

/* 部屋（区画の組み合わせ）の、壁から引く開口。前のKAKUと同じ決め方：
 * 部屋の中の境目（となりの区画も同じ部屋）は数えない。ドアは幅×高さ（2.0m、天井が低い時は天井高−5cm）、扉の無い開口は幅×天井高 */
export function roomOpenRuns(faceIds, plan, open) {
  const pip = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const hw = (plan && plan.hangWalls) || [];
  const out = [];
  faceIds.forEach(i => (open[i] || []).forEach(run => {
    const mx = (run.a[0] + run.b[0]) / 2, my = (run.a[1] + run.b[1]) / 2;
    const inner = [0.1, 0.2, 0.35].some(o => { const x = mx + run.n[0] * o, y = my + run.n[1] * o; return faceIds.some(j => { if (j === i) return false; const f = plan.faces.find(z => z.i === j); return f && pip(x, y, f.poly); }); });
    if (inner) return;
    /* 垂れ壁の区間（plan.hangWalls）に重なる扉の無い開口は hang（下がり寸法）を付けて返す。
     * 数量側（calc.js）は、その区間を全高で引かず「長さ×下がり」を壁として数える。
     * 窓の型の採用で付いた高さ（run.winH。設計3）もそのまま渡す（calc.js が幅×winH で引く） */
    const hang = run.ty === 'g' ? hangOfRun(run, hw) : 0; /* ドアと窓（ty 'w'）に垂れ壁は付けない */
    out.push({ ty: run.ty, len: run.len, ...(hang > 0 ? { hang } : {}), ...(typeof run.winH === 'number' && run.winH > 0 ? { winH: run.winH } : {}) });
  }));
  return out;
}

/* 垂れ壁の区間（[{a, b, drop}]）と開口ランが重なれば、下がり寸法（m）を返す。
 * 条件：向きがほぼ同じ（12° 以内）・ランの中心が区間から 0.15m 以内・重なりがランの半分以上 */
function hangOfRun(x, hw) {
  if (!hw.length || !x.a || !x.b) return 0;
  const ax = x.b[0] - x.a[0], ay = x.b[1] - x.a[1], al = Math.hypot(ax, ay);
  if (!(al > 0)) return 0;
  const ux = ax / al, uy = ay / al, mx = (x.a[0] + x.b[0]) / 2, my = (x.a[1] + x.b[1]) / 2;
  for (const w of hw) {
    if (!w || !w.a || !w.b || !(w.drop > 0)) continue;
    const wx = w.b[0] - w.a[0], wy = w.b[1] - w.a[1], wl = Math.hypot(wx, wy);
    if (!(wl > 0)) continue;
    if (Math.abs((wx / wl) * uy - (wy / wl) * ux) > 0.21) continue;
    const dx = wx, dy = wy;
    let t = ((mx - w.a[0]) * dx + (my - w.a[1]) * dy) / (wl * wl);
    t = Math.max(0, Math.min(1, t));
    if (Math.hypot(w.a[0] + dx * t - mx, w.a[1] + dy * t - my) > 0.15) continue;
    const tt = p => (p[0] - w.a[0]) * (wx / wl) + (p[1] - w.a[1]) * (wy / wl);
    const ov = Math.min(Math.max(tt(x.a), tt(x.b)), wl) - Math.max(Math.min(tt(x.a), tt(x.b)), 0);
    if (ov >= al * 0.5) return w.drop;
  }
  return 0;
}

/* 照明の自動配置：前のKAKUの並べ方（壁から60cm＋均等割り、細い所は器具の先との真ん中に一列、列そろえ、欠き込み・斜めの壁の手直し）を
 * そのまま使う。前のKAKUで何度も確かめてきた並び方を、作り直してずらさないため。
 * faces: [{i, poly}]、fixtures: 図面の器具（細い通路の真ん中を決めるのに使う）
 * pitchOf(face, pitch): 照度が足りない時に間隔を詰めるかどうかを決める（need を返す）。戻り値は面ごとの点 */
export async function oldFaceLights(faces, fixtures, { base = 2, need = () => 0 } = {}) {
  const W = await getReader();
  W.__kxFx = (fixtures || []).filter(x => x && x.b).map(x => ({ t: oldType(x.t), b: x.b.slice() }));
  const keep = W.eval('KAKU_fix');
  W.eval('KAKU_fix={fx:window.__kxFx}');
  try {
    return faces.map(f => {
      const area = Math.abs(f.poly.reduce((s, a, k) => { const b = f.poly[(k + 1) % f.poly.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
      const F = { i: f.i, poly: f.poly, area };
      const n0 = need(f);
      let pp = base, pts = W.KF_faceLights(F, pp) || [];
      while (pts.length < n0 && pp > 0.9 + 1e-6) { pp = Math.max(0.9, pp * 0.92); pts = W.KF_faceLights(F, pp) || []; }
      return { i: f.i, pitch: pp, need: n0, pts: pts.map(q => [Math.round(q[0] * 1000) / 1000, Math.round(q[1] * 1000) / 1000]) };
    });
  } finally { W.__kxTmpFix = keep; W.eval('KAKU_fix=window.__kxTmpFix'); }
}
