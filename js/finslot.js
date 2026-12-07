/* 部屋の仕上げの枠の決まり（純粋な関数。nodeのテストからも読める）。
 * 床・下地の枠（fB）は、面積（㎡）から数量が出る物に加えて、手で数量を入れる物
 * （コンクリート系 m³・床束・大引 本）も選べる。m³・本は面積から数量が出ないので、
 * 行は「数量を手で入れる」（basis.measure 'manual'）にし、枠に属することは slot で残す。
 * ㎡単価への勝手な換算はしない（厚みを掛ける決まりは村中さんと決めていないため）。 */
export function slotOpts(M, s) {
  const manualCats = s.manualCats || [];
  return M.filter(i => s.cats.includes(i.cat) && (i.measure === s.measure || (manualCats.includes(i.cat) && i.measure === 'manual')));
}

/* 枠で選んだ品目から作る行の basis と枠の印。手で数量を入れる品目は manual＋slot を返す */
export function slotLineBasis(s, it) {
  if ((s.manualCats || []).includes(it.cat) && it.measure === 'manual') return { measure: 'manual', slot: s.k };
  return { measure: s.measure, slot: '' };
}

/* 行が枠に属するか。普通は basis.measure で見る。手で数量を入れる行は slot の印で見る */
export function slotMatches(l, s) {
  return !!(l.basis && (l.basis.measure === s.measure || l.slot === s.k) && s.cats.includes(l.cat) && (l.layer || 1) === (s.layer || 1));
}
