/* 品番（メーカー品番・色）の通り道。
 * 単価マスターの項目が品番を持ち、部屋の仕上げを選んで明細の行が作られる時に行の code へ写り、
 * 3Dでは行の品番（無ければマスターの品番）を出す。ここは画面に触らない純粋な関数だけ。
 * 品番は利用者が入れた物だけを使う。実在メーカーの品番らしい文字列を勝手に作ることはしない。 */

/* 品番・色の欄を出せる材料の区分（calc.js の hasCode と同じ決まり：仕上げ材だけ） */
export const CODE_CATS = ['floor', 'wall', 'ceil', 'trim'];

/* マスター項目の品番（前後の空白は取る。無ければ ''） */
export const codeOfItem = it => String((it && it.code) || '').trim();

/* 明細の行に写してよい品番：材料で、品番の欄を出せる区分の品目だけ。それ以外は ''（写さない） */
export const lineCodeFor = it => (it && it.kind === 'mat' && CODE_CATS.includes(it.cat)) ? codeOfItem(it) : '';

/* 3Dに出す品番：行に入っている品番が優先、無ければマスター項目の品番。どちらも無ければ ''（＝品番未設定） */
export const finCode = (line, item) => String((line && line.code) || '').trim() || codeOfItem(item);
