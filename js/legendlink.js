/* 凡例の紐付け（drawing-axi発想・機能3。画面に触らない。tests/legendlink.test.mjs でテスト）。
 *   仕様表・設備機器表の行と、その行が指すレイヤー・色の対応付けを、確かな物だけ報告する。
 *   対応付けのルール（保守的に。証拠の格付けどおり）：
 *   ・行の文字とレイヤー名が、正規化したキーワード（材料・仕上げの言葉）を共有する時だけ対応付ける。
 *   ・共有するキーワードがあるレイヤーがちょうど1つだけの時だけ対応付ける。0件・2件以上は対応付けない。
 *   ・あいまいな一致は対応付けない。不確かな対応付けから仕上げを自動で割り当ててはいけない（要確認止まり）。
 *     このモジュールは仕上げの割り当てを一切しない。対応が付いた行・付かない行の両方と、
 *     対応の付かないレイヤーを出すだけ。
 *   「行」とは：(a) equip の name＋model の組（設備機器表の行）、(b) 表領域（regions の type 'table'）
 *   の中の仕様・仕上の行。表領域の文字の分類は js/reader2/text.js の classify() を使う。
 *   'table?'（表かどうか決めきれていない領域）は対象外にする（保守的に）。
 * 入力：{ equip（analysis.equip [{name, model}]）, regions（analysis.regions [{type, box}]）,
 *         texts（つなぎ済み文字 [{t,x,y}]。生文字でもよい。内部で joinTexts し直す）,
 *         layers（[{layer,n,len}]）, analysis（|null。equip・regions の代わりに使う） }
 * 出力：{ rows: [{ text, kind（'equip'|'spec'）, table（表のboxまたはnull）,
 *                  match: { layer, how } | null, why, keywords: [...] }],
 *         matched, unmatched, layersUnmatched: [{layer}], notes: [] }
 * 未決事項（村中さんの判断が要る所。ここでは決め打ちしない）：
 * ・キーワード表の範囲（どこまでを「同じ」と見るか。短い符号（PB・CF など）は入れていない）。
 * ・仕様表の行の取り方（表領域の中の文字を y で束ねて1行にする。見出しだけの行は除く）。 */
import { joinTexts, classify } from './reader2/text.js';

/* 正規化：全角→半角・小文字化・区切り類の除去（reader2/text.js の normalizeText に寄せる） */
const norm = s => String(s ?? '')
  .normalize('NFKC')
  .replace(/[Ａ-Ｚａ-ｚ０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
  .toLowerCase()
  .replace(/[\s　・_‐‑―—/()（）［］\[\]。．、,]+/g, '');

/* 材料・仕上げのキーワード表（小さく持つ。key＝正規化した代表語、words＝表記のゆれ）。
 * 短い符号（PB・CF・EP・SUS など）は入れていない：2文字の英数字は別の言葉の一部に
 * なりやすく（DESK の中の SK など）、確かな対応付けの証拠にならないため。
 * 1文字の漢字も「畳」だけ（ほかの1文字は化合物に広く出るため入れない）。 */
export const KEYWORDS = [
  { key: 'フローリング', words: ['フローリング', 'フロアー'] },
  { key: 'フロアタイル', words: ['フロアタイル'] },
  { key: '塩ビタイル', words: ['塩ビタイル'] },
  { key: '畳', words: ['畳'] },
  { key: 'タイル', words: ['タイル', 'tile'] },
  { key: 'カーペット', words: ['カーペット', 'タイルカーペット', 'カーペットタイル'] },
  { key: 'クッションフロア', words: ['クッションフロア', 'クッションフロアー'] },
  { key: '長尺シート', words: ['長尺シート', '長尺塩ビシート'] },
  { key: '塩ビシート', words: ['塩ビシート', 'ビニルシート', 'ビニールシート', 'ビニル床シート'] },
  { key: 'モルタル', words: ['モルタル'] },
  { key: 'コンクリート', words: ['コンクリート', 'コンクリ'] },
  { key: '大理石', words: ['大理石'] },
  { key: '御影石', words: ['御影石', 'みかげ石', '花崗岩'] },
  { key: 'クロス', words: ['クロス', '壁紙'] },
  { key: 'ビニルクロス', words: ['ビニルクロス'] },
  { key: '塗装', words: ['塗装'] },
  { key: '石膏ボード', words: ['石膏ボード', 'ジプトーン', 'プラスターボード'] },
  { key: '化粧石膏ボード', words: ['化粧石膏ボード'] },
  { key: '岩綿吸音板', words: ['岩綿吸音板', '吸音板', 'ロックウール吸音板'] },
  { key: '化粧板', words: ['化粧板', 'メラミン化粧板'] },
  { key: '珪藻土', words: ['珪藻土'] },
  { key: '漆喰', words: ['漆喰'] },
  { key: 'ステンレス', words: ['ステンレス'] },
  { key: '陶器', words: ['陶器'] },
  { key: '人造大理石', words: ['人造大理石'] },
  { key: 'ガラス', words: ['ガラス'] },
  { key: 'アルミ', words: ['アルミ', 'アルミニウム'] },
  { key: 'スチール', words: ['スチール', '鋼製'] },
];
const KW_NORM = KEYWORDS.map(k => ({ key: k.key, words: k.words.map(norm) }));

/* 器具の名前の中の、器具の種類を表す言葉（長い方から。設備機器表の行の対応付け用。
 * 'SK' は掃除用流しの符号だが、DESK のような英単語の一部にもなるため境界付きでだけ見る） */
const ITEM_WORDS = ['大便器', '小便器', '紙巻器', '化粧鏡', '温水器', 'ウォシュレット', 'ハンドドライヤー', 'ディスペンサー', '換気扇', '照明器具', '浴槽', 'キッチン', '洗面', '手洗', '流し', '便座', '水栓', '手すり', '便器', '鏡', 'ブース', 'SK'];

/* 短い英数字の符号（SK など）は、別の単語の一部でない時だけ「含む」と見る。
 * 漢字・かな・3文字以上の言葉は部分一致でよい */
const containsWord = (hay, word) => {
  if (!hay || !word) return false;
  if (/^[a-z0-9]+$/.test(word) && word.length < 3) {
    const i = hay.indexOf(word);
    if (i < 0) return false;
    const before = i === 0 ? '' : hay[i - 1], after = hay[i + word.length] || '';
    return !/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after);
  }
  return hay.includes(word);
};

/* 正規化した文の中にある材料キーワード（代表語の並び。重複なし） */
const keywordsOf = ntext => {
  const out = [];
  KW_NORM.forEach(k => { if (k.words.some(w => containsWord(ntext, w)) && !out.includes(k.key)) out.push(k.key); });
  return out;
};

/* 器具の名前の中の、器具の種類を表す言葉（いちばん長い物だけ。無ければ null） */
const itemWordOf = name => {
  const n = norm(name);
  for (const w of ITEM_WORDS) if (containsWord(n, norm(w))) return w;
  return null;
};

/* レイヤー名の中の、器具の種類を表す言葉（いちばん長い物だけ。無ければ null） */
const layerItemWordOf = nlayer => {
  for (const w of ITEM_WORDS) if (containsWord(nlayer, norm(w))) return w;
  return null;
};

/* 見出しだけの行（列の見出しの並び）は仕様の行としない */
const HEADER_WORDS = new Set(['部位', '仕上', '仕上げ', '仕様', '仕上表', '仕様表', '名称', '品番', 'メーカー', '備考', '数量', '単位', '場所', '室名', '天井高', '仕様・仕上', '仕上げ表', '表']);
const isHeaderOnly = texts => texts.length > 0 && texts.every(t => HEADER_WORDS.has(norm(t.t)));

const inBox = (x, y, b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];

export function linkLegend(input = {}) {
  const inp = input || {};
  const analysis = inp.analysis || null;
  const equip = (Array.isArray(inp.equip) ? inp.equip : (analysis && analysis.equip) || []).filter(e => e && (e.name || e.model));
  const regions = (Array.isArray(inp.regions) ? inp.regions : (analysis && analysis.regions) || []).filter(r => r && Array.isArray(r.box) && r.box.length === 4);
  const tables = regions.filter(r => r.type === 'table');
  const tableQ = regions.filter(r => r.type === 'table?');
  const layers = (Array.isArray(inp.layers) ? inp.layers : []).map(l => (l && typeof l === 'object' ? { layer: String(l.layer ?? ''), n: +l.n || 0, len: +l.len || 0 } : { layer: String(l ?? ''), n: 0, len: 0 })).filter(l => l.layer);
  const rawTexts = Array.isArray(inp.texts) ? inp.texts : [];
  /* つなぎ済みのはずの文字も、生文字が来ても同じ結果になるよう joinTexts し直す
   * （joinTexts はつなぎ済みの文字にはもう手を加えない） */
  let texts = [];
  try { texts = joinTexts(rawTexts).texts || []; } catch (e) { texts = rawTexts.filter(t => t && String(t.t || '').trim()); }
  const notes = [];
  notes.push(`表の領域 ${tables.length}件（「table?」${tableQ.length}件は対象外）`);
  notes.push(`文字 ${rawTexts.length}件（つなぎ後 ${texts.length}件）、レイヤー ${layers.length}件`);

  /* レイヤーごとの材料キーワード（正規化したレイヤー名から） */
  const layerKws = layers.map(l => ({ ...l, nlayer: norm(l.layer), kws: keywordsOf(norm(l.layer)) }));

  const rows = [];
  const usedLayers = new Set();
  /* 行とレイヤーの対応付け：行のキーワードを共有するレイヤーがちょうど1つだけの時だけ。
   * 0件・2件以上は対応付けない（あいまいな一致は対応付けない）。 */
  const matchRow = rowKws => {
    if (!rowKws.length) return { match: null, why: '仕上げ・材料の言葉が読み取れないため、レイヤーとの対応が付きませんでした' };
    const cands = layerKws.map((l, i) => ({ l, i, shared: rowKws.filter(k => l.kws.includes(k)) })).filter(c => c.shared.length);
    if (!cands.length) return { match: null, why: `レイヤー名と共通する仕上げの言葉がありません（行の言葉：${rowKws.join('・')}）` };
    if (cands.length > 1) return { match: null, why: `「${rowKws.join('・')}」が複数のレイヤー（${cands.map(c => c.l.layer).slice(0, 4).join('・')}）にあり、あいまいなため対応付けませんでした` };
    const c = cands[0];
    usedLayers.add(c.i);
    return { match: { layer: c.l.layer, how: `「${c.shared.join('・')}」がレイヤー名と共通` }, why: '' };
  };

  /* (a) 設備機器表の行：equip の name＋model の組 */
  equip.forEach(e => {
    const text = [e.name, e.model].filter(Boolean).join(' ').trim();
    /* 表の場所：名前の文字がある表領域（無ければ null。飛べない行になる） */
    let table = null;
    const hit = texts.find(t => t.t === e.name && tables.some(b => inBox(t.x, t.y, b.box)));
    if (hit) { const b = tables.find(bb => inBox(hit.x, hit.y, bb.box)); if (b) table = b.box.slice(); }
    /* 器具の行は、名前の中の器具の種類の言葉で対応付ける（品番はレイヤー名に無いため使わない）。
     * レイヤー名が「便器」のように種類より大まかな時は、行の言葉（「大便器」）が
     * レイヤーの言葉（「便器」）を含む場合も対応と見る。逆に、行が「大便器」で
     * レイヤーが「小便器」のような別種は対応しない（共有する言葉が無いため）。
     * 部屋の名前のレイヤー（「洗面所」のように、器具の言葉の直後に「所」「室」が付く物）は
     * 器具のレイヤーではないので対象外にする */
    const iw = itemWordOf(e.name || '');
    let match = null, why = '';
    if (!iw) { why = '器具の種類の言葉が読み取れないため、レイヤーとの対応が付きませんでした'; }
    else {
      const nword = norm(iw);
      const cands = layerKws.map(l => {
        const lw = layerItemWordOf(l.nlayer);
        if (!lw) return null;
        const nlw = norm(lw);
        if (l.nlayer.includes(nlw + '所') || l.nlayer.includes(nlw + '室')) return null;
        if (!containsWord(l.nlayer, nword) && !nword.includes(nlw)) return null;
        return { l, shared: containsWord(l.nlayer, nword) ? iw : lw };
      }).filter(Boolean);
      if (!cands.length) why = `レイヤー名に「${iw}」を含む物がありません`;
      else if (cands.length > 1) why = `「${iw}」を含むレイヤーが複数（${cands.map(c => c.l.layer).slice(0, 4).join('・')}）あり、あいまいなため対応付けませんでした`;
      else { match = { layer: cands[0].l.layer, how: `「${cands[0].shared}」がレイヤー名と共通` }; usedLayers.add(layerKws.indexOf(cands[0].l)); }
    }
    rows.push({ text, kind: 'equip', table, match, why, keywords: iw ? [iw] : [] });
  });

  /* (b) 仕様・仕上の行：表領域の中の文字を、同じ高さ（y の差 0.12m 以内）で束ねて1行にする */
  tables.forEach(tb => {
    const T = texts.filter(t => inBox(t.x, t.y, tb.box)).sort((a, b) => a.y - b.y || a.x - b.x);
    const groups = [];
    T.forEach(t => {
      const g = groups.find(g => Math.abs(t.y - g.y) <= 0.12);
      if (g) g.ts.push(t);
      else groups.push({ y: t.y, ts: [t] });
    });
    groups.forEach(g => {
      const ts = [...g.ts].sort((a, b) => a.x - b.x);
      /* 設備機器表の行（(a) で出した物）はここでは出さない */
      if (ts.some(t => equip.some(e => e.name && t.t === e.name))) return;
      /* 見出しだけの行・表題欄の文字だけの行・寸法だけの行は仕様の行としない */
      if (isHeaderOnly(ts)) return;
      if (ts.every(t => ['title', 'dim'].includes(classify(t.t)))) return;
      const text = ts.map(t => t.t).join(' ').trim();
      if (!text) return;
      const kws = keywordsOf(norm(text));
      const { match, why } = matchRow(kws);
      rows.push({ text, kind: 'spec', table: tb.box.slice(), match, why, keywords: kws });
    });
  });
  /* 同じ表・同じ文の行は1つにする（(a) と (b) の重なり・表の見出しのくり返し） */
  const seen = new Set(), uniq = [];
  rows.forEach(r => { const k = `${r.kind}|${r.text}|${r.table ? r.table.join(',') : ''}`; if (!seen.has(k)) { seen.add(k); uniq.push(r); } });

  const matched = uniq.filter(r => r.match).length;
  const layersUnmatched = layerKws.filter((l, i) => !usedLayers.has(i)).map(l => ({ layer: l.layer }));
  return { rows: uniq, matched, unmatched: uniq.length - matched, layersUnmatched, notes };
}
