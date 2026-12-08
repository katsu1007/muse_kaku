/* 品番カタログ（品番を、仕上げを選ぶ場で探して選ぶための一覧）。
 * 組み込みデータは無い（hinbancat-data.js は空。メーカーのデータは同梱しない）。
 * 利用者が単価マスターの画面から CSV で取り込んだ分（KV の hinbanCatalog）だけを使う。
 * ここは画面に触らない純粋な関数だけ。
 * 代表色は取り込んだデータの代表色の値をそのまま使う。3Dの色を「実際の色味に寄せる」ためだけに使う。
 * 品番そのものはメーカーの物なので、ここで勝手に作ることはしない。 */
import { HINBAN_CATALOG } from './hinbancat-data.js';

export const CAT_MAKERS = { sangetsu: 'サンゲツ', toli: '東リ' };
export const catMakerName = mk => CAT_MAKERS[mk] || String(mk || '');

/* 品番の照合用キー（全角→半角・大文字・ハイフンと空白を取る。「AB-1234」でも「AB1234」でも当たる） */
export const catKey = code => String(code || '').normalize('NFKC').trim().toUpperCase().replace(/[-\s]/g, '');

/* 代表色の形をそろえる（#rrggbb でなければ ''） */
export const normTint = v => { const m = /^#?([0-9a-fA-F]{6})$/.exec(String(v || '').trim()); return m ? '#' + m[1].toLowerCase() : ''; };

/* 並び（配列）でも名前つき（オブジェクト）でも、項目の形にそろえる。品番が無ければ null
 * 並びの順：[メーカー, シリーズ, 品番, 品名, 色柄, 規格, 標準価格, 代表色] */
export const normCatEntry = r => {
  if (!r) return null;
  const a = Array.isArray(r) ? r : [r.mk, r.series, r.code, r.name, r.color, r.spec, r.price, r.tint];
  const code = String(a[2] || '').trim();
  if (!code) return null;
  return {
    mk: String(a[0] || '').trim(), series: String(a[1] || '').trim(), code,
    name: String(a[3] || '').trim(), color: String(a[4] || '').trim(),
    spec: String(a[5] || '').trim(), price: String(a[6] || '').trim(), tint: normTint(a[7])
  };
};

export const builtinCatalog = () => HINBAN_CATALOG.map(normCatEntry).filter(Boolean);

/* 利用者の分を合わせる（組み込みは空。同じメーカー＋品番は、利用者の分が勝つ） */
export const mergeCatalog = (builtin, user) => {
  const map = new Map();
  (builtin || []).forEach(e => { const x = normCatEntry(e); if (x) map.set(x.mk + '|' + catKey(x.code), x); });
  (user || []).forEach(e => { const x = normCatEntry(e); if (x) map.set(x.mk + '|' + catKey(x.code), x); });
  return [...map.values()];
};

/* 検索（品番・品名・色柄・シリーズ・メーカー名に部分一致。品番はハイフン無しでも当たる） */
export const searchCatalog = (entries, q, limit = 30) => {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return [];
  const sk = catKey(s).toLowerCase();
  const out = [];
  for (const e of entries || []) {
    const hay = [e.code, e.name, e.color, e.series, catMakerName(e.mk)].join(' ').toLowerCase();
    if (hay.includes(s) || (sk.length >= 2 && catKey(e.code).toLowerCase().includes(sk))) {
      out.push(e);
      if (out.length >= limit) break;
    }
  }
  return out;
};

/* 品番からカタログ項目を引く（無ければ null） */
export const entryOfCode = (entries, code) => {
  const k = catKey(code);
  if (!k) return null;
  return (entries || []).find(x => catKey(x.code) === k) || null;
};

/* 品番から代表色を引く（無ければ ''） */
export const tintOfCode = (entries, code) => { const e = entryOfCode(entries, code); return e ? e.tint : ''; };
