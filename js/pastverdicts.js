/* 過去の判定（チェックパックで村中さんが確定した物）の一覧。
 * 生成元：~/workspace/kaku/work/correctness/gt.json（userConfirmed / userCorrected）と
 * checkpack_extra_verdicts.json を、work/adoption/build_pastverdicts.mjs で指紋に写した物。
 * 手で直さない（直す時は材料と生成スクリプトを直して作り直す）。
 * 形：{ ファイル名: [{ kind: 'fx'|'furn', fp, d: 'adopt'|'reject', t?, ref }] }
 * 照合の規律は js/review.js の matchPastVerdicts（完全一致＋両側とも一意だけ）。 */
export const PAST_VERDICTS = {
 "sample1_toilet_jeatekt.jww": [
  {
   "kind": "fx",
   "fp": "-28040|-3890|-27440|-290|counter|engine",
   "d": "adopt",
   "t": "kitchen",
   "ref": "sample1-F0"
  },
  {
   "kind": "fx",
   "fp": "-40891|4026|-40388|4370|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F1"
  },
  {
   "kind": "fx",
   "fp": "-40891|3226|-40388|3570|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F2"
  },
  {
   "kind": "fx",
   "fp": "-40891|826|-40388|1170|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F3"
  },
  {
   "kind": "fx",
   "fp": "-40891|2426|-40388|2770|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F4"
  },
  {
   "kind": "fx",
   "fp": "-40891|1626|-40388|1970|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F5"
  },
  {
   "kind": "fx",
   "fp": "-34391|4026|-33888|4370|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F6"
  },
  {
   "kind": "fx",
   "fp": "-34391|3226|-33888|3570|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F7"
  },
  {
   "kind": "fx",
   "fp": "-34391|826|-33888|1170|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F8"
  },
  {
   "kind": "fx",
   "fp": "-34391|2426|-33888|2770|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F9"
  },
  {
   "kind": "fx",
   "fp": "-34391|1626|-33888|1970|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F10"
  },
  {
   "kind": "fx",
   "fp": "-27891|4026|-27388|4370|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F11"
  },
  {
   "kind": "fx",
   "fp": "-27891|3226|-27388|3570|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F12"
  },
  {
   "kind": "fx",
   "fp": "-27891|826|-27388|1170|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F13"
  },
  {
   "kind": "fx",
   "fp": "-27891|2426|-27388|2770|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F14"
  },
  {
   "kind": "fx",
   "fp": "-27891|1626|-27388|1970|urinal|engine",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample1-F15"
  },
  {
   "kind": "fx",
   "fp": "-40890|-1042|-40390|608|counter|engine",
   "d": "adopt",
   "t": "counter",
   "ref": "sample1-F16"
  },
  {
   "kind": "fx",
   "fp": "-34390|-1042|-33890|608|counter|engine",
   "d": "adopt",
   "t": "counter",
   "ref": "sample1-F17"
  },
  {
   "kind": "fx",
   "fp": "-31630|-1675|-30480|-1175|counter|engine",
   "d": "adopt",
   "t": "counter",
   "ref": "sample1-F18"
  },
  {
   "kind": "fx",
   "fp": "-44630|-1675|-43480|-1175|counter|engine",
   "d": "adopt",
   "t": "counter",
   "ref": "sample1-F19"
  },
  {
   "kind": "fx",
   "fp": "-38130|-1675|-36980|-1175|counter|engine",
   "d": "adopt",
   "t": "counter",
   "ref": "sample1-F20"
  },
  {
   "kind": "fx",
   "fp": "-31578|4353|-30778|4868|slop|engine",
   "d": "adopt",
   "t": "slop",
   "ref": "sample1-F21"
  },
  {
   "kind": "fx",
   "fp": "-44578|4353|-43778|4868|slop|engine",
   "d": "adopt",
   "t": "slop",
   "ref": "sample1-F22"
  },
  {
   "kind": "fx",
   "fp": "-38078|4353|-37278|4868|slop|engine",
   "d": "adopt",
   "t": "slop",
   "ref": "sample1-F23"
  },
  {
   "kind": "fx",
   "fp": "-42650|707|-42191|1503|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F24"
  },
  {
   "kind": "fx",
   "fp": "-36150|707|-35691|1503|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F25"
  },
  {
   "kind": "fx",
   "fp": "-43559|1553|-43100|2349|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F26"
  },
  {
   "kind": "fx",
   "fp": "-42659|1553|-42200|2349|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F27"
  },
  {
   "kind": "fx",
   "fp": "-37059|1553|-36600|2349|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F28"
  },
  {
   "kind": "fx",
   "fp": "-36159|1553|-35700|2349|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F29"
  },
  {
   "kind": "fx",
   "fp": "-30560|707|-30101|1503|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F30"
  },
  {
   "kind": "fx",
   "fp": "-29650|707|-29191|1503|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F31"
  },
  {
   "kind": "fx",
   "fp": "-43560|707|-43101|1503|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F32"
  },
  {
   "kind": "fx",
   "fp": "-44460|707|-44001|1503|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F33"
  },
  {
   "kind": "fx",
   "fp": "-37960|707|-37501|1503|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F34"
  },
  {
   "kind": "fx",
   "fp": "-31460|707|-31001|1503|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F35"
  },
  {
   "kind": "fx",
   "fp": "-44469|1553|-44010|2349|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F36"
  },
  {
   "kind": "fx",
   "fp": "-37969|1553|-37510|2349|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F37"
  },
  {
   "kind": "fx",
   "fp": "-31469|1553|-31010|2349|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F38"
  },
  {
   "kind": "fx",
   "fp": "-29659|1553|-29200|2349|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F39"
  },
  {
   "kind": "fx",
   "fp": "-30559|1553|-30100|2349|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F40"
  },
  {
   "kind": "fx",
   "fp": "-37060|707|-36601|1503|toilet|engine",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample1-F41"
  }
 ],
 "sample2_office_1-5.jww": [
  {
   "kind": "furn",
   "fp": "-7854|-63705|-7394|-63285",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample2-U3"
  },
  {
   "kind": "furn",
   "fp": "-8912|-63705|-8452|-63285",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample2-U4"
  },
  {
   "kind": "furn",
   "fp": "-9136|-60705|-8780|-60051",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample2-U5"
  },
  {
   "kind": "furn",
   "fp": "173117|-62210|173579|-61748",
   "d": "adopt",
   "t": "counter",
   "ref": "sample2-U36"
  },
  {
   "kind": "furn",
   "fp": "38645|-63635|39108|-63173",
   "d": "adopt",
   "t": "counter",
   "ref": "sample2-U52"
  },
  {
   "kind": "furn",
   "fp": "81619|-61730|81975|-61076",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample2-U66"
  },
  {
   "kind": "furn",
   "fp": "81619|-62672|81975|-62018",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample2-U68"
  },
  {
   "kind": "furn",
   "fp": "82597|-62460|83057|-62041",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample2-U71"
  },
  {
   "kind": "furn",
   "fp": "38025|-75201|38539|-74798",
   "d": "reject",
   "ref": "sample2-U143"
  },
  {
   "kind": "furn",
   "fp": "42390|-67828|42897|-67321",
   "d": "reject",
   "ref": "sample2-U147"
  },
  {
   "kind": "furn",
   "fp": "36191|-63604|36547|-62950",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample2-U229"
  },
  {
   "kind": "furn",
   "fp": "-6387|-63656|-5925|-63193",
   "d": "adopt",
   "t": "counter",
   "ref": "sample2-U6"
  },
  {
   "kind": "furn",
   "fp": "-5694|-63656|-5231|-63193",
   "d": "adopt",
   "t": "counter",
   "ref": "sample2-U7"
  },
  {
   "kind": "furn",
   "fp": "105375|-61191|112340|-59391",
   "d": "reject",
   "ref": "チェックパック6 #7"
  }
 ],
 "sample3_260402.dxf": [
  {
   "kind": "fx",
   "fp": "-37228|24753|-35851|25431|counter|engine",
   "d": "reject",
   "ref": "sample3-F2"
  },
  {
   "kind": "fx",
   "fp": "-37228|-5247|-35851|-4569|counter|engine",
   "d": "reject",
   "ref": "sample3-F3"
  },
  {
   "kind": "fx",
   "fp": "-37217|-35236|-35841|-34558|counter|engine",
   "d": "reject",
   "ref": "sample3-F4"
  },
  {
   "kind": "fx",
   "fp": "-37206|-65226|-35830|-64548|counter|engine",
   "d": "reject",
   "ref": "sample3-F5"
  },
  {
   "kind": "fx",
   "fp": "-44829|43500|-43036|44050|counter|rescue",
   "d": "reject",
   "ref": "sample3-F29"
  },
  {
   "kind": "fx",
   "fp": "-44829|13500|-43036|14050|counter|rescue",
   "d": "reject",
   "ref": "sample3-F30"
  },
  {
   "kind": "fx",
   "fp": "-32290|3216|-31700|4000|counter|rescue",
   "d": "reject",
   "ref": "sample3-F31"
  },
  {
   "kind": "fx",
   "fp": "-38090|33216|-37570|34000|counter|rescue",
   "d": "reject",
   "ref": "sample3-F32"
  },
  {
   "kind": "fx",
   "fp": "-38090|3216|-37570|4000|counter|rescue",
   "d": "reject",
   "ref": "sample3-F33"
  },
  {
   "kind": "fx",
   "fp": "-26143|-19503|-25543|-19021|sink|rescue",
   "d": "adopt",
   "t": "counter",
   "ref": "sample3-F34"
  },
  {
   "kind": "fx",
   "fp": "-46868|-19503|-46268|-19021|sink|rescue",
   "d": "adopt",
   "t": "counter",
   "ref": "sample3-F35"
  },
  {
   "kind": "fx",
   "fp": "-44170|33450|-43670|34000|sink|rescue",
   "d": "reject",
   "ref": "sample3-F36"
  },
  {
   "kind": "fx",
   "fp": "-50580|3216|-49766|3550|toilet|rescue",
   "d": "reject",
   "ref": "sample3-F37"
  },
  {
   "kind": "fx",
   "fp": "-50580|33216|-49766|33550|toilet|rescue",
   "d": "reject",
   "ref": "sample3-F38"
  },
  {
   "kind": "fx",
   "fp": "-50200|33450|-49712|33980|sink|rescue",
   "d": "reject",
   "ref": "sample3-F39"
  },
  {
   "kind": "fx",
   "fp": "-50200|3450|-49712|3980|sink|rescue",
   "d": "reject",
   "ref": "sample3-F40"
  },
  {
   "kind": "fx",
   "fp": "-43978|44108|-43637|44608|toilet|rescue",
   "d": "reject",
   "ref": "sample3-F41"
  },
  {
   "kind": "fx",
   "fp": "-43978|14108|-43637|14608|toilet|rescue",
   "d": "reject",
   "ref": "sample3-F42"
  },
  {
   "kind": "fx",
   "fp": "-38040|13520|-37640|13920|sink|rescue",
   "d": "reject",
   "ref": "sample3-F43"
  },
  {
   "kind": "fx",
   "fp": "-38040|43520|-37640|43920|sink|rescue",
   "d": "reject",
   "ref": "sample3-F44"
  },
  {
   "kind": "fx",
   "fp": "-31405|-19127|-31020|-18827|sink|rescue",
   "d": "reject",
   "ref": "sample3-F45"
  },
  {
   "kind": "fx",
   "fp": "-52130|-19127|-51745|-18827|sink|rescue",
   "d": "reject",
   "ref": "sample3-F46"
  },
  {
   "kind": "furn",
   "fp": "-40414|-25727|-39974|-25377",
   "d": "reject",
   "ref": "sample3-U145"
  },
  {
   "kind": "furn",
   "fp": "-48404|-25727|-47964|-25377",
   "d": "reject",
   "ref": "sample3-U146"
  },
  {
   "kind": "furn",
   "fp": "-44414|-25727|-43974|-25377",
   "d": "reject",
   "ref": "sample3-U147"
  },
  {
   "kind": "furn",
   "fp": "-19689|-25727|-19249|-25377",
   "d": "reject",
   "ref": "sample3-U155"
  },
  {
   "kind": "furn",
   "fp": "-27679|-25727|-27239|-25377",
   "d": "reject",
   "ref": "sample3-U156"
  },
  {
   "kind": "furn",
   "fp": "-23689|-25727|-23249|-25377",
   "d": "reject",
   "ref": "sample3-U157"
  }
 ],
 "sample4_261110.dxf": [
  {
   "kind": "fx",
   "fp": "11125|125504|14182|125973|counter|engine",
   "d": "reject",
   "ref": "sample4-F0"
  },
  {
   "kind": "fx",
   "fp": "11114|94614|14172|95084|counter|engine",
   "d": "reject",
   "ref": "sample4-F1"
  },
  {
   "kind": "fx",
   "fp": "20761|76011|22138|76689|counter|engine",
   "d": "reject",
   "ref": "sample4-F2"
  },
  {
   "kind": "fx",
   "fp": "10496|118664|11508|119214|counter|engine",
   "d": "reject",
   "ref": "sample4-F5"
  },
  {
   "kind": "fx",
   "fp": "31955|83334|32955|83884|counter|engine",
   "d": "reject",
   "ref": "sample4-F6"
  },
  {
   "kind": "fx",
   "fp": "31966|114223|32966|114773|counter|engine",
   "d": "reject",
   "ref": "sample4-F7"
  },
  {
   "kind": "fx",
   "fp": "63483|94526|64083|94956|toilet|engine",
   "d": "reject",
   "ref": "sample4-F12"
  },
  {
   "kind": "fx",
   "fp": "63483|84240|64083|84670|toilet|engine",
   "d": "reject",
   "ref": "sample4-F13"
  },
  {
   "kind": "fx",
   "fp": "73917|83832|74517|84262|toilet|engine",
   "d": "reject",
   "ref": "sample4-F14"
  },
  {
   "kind": "fx",
   "fp": "25604|125684|26223|126099|toilet|engine",
   "d": "reject",
   "ref": "sample4-F15"
  },
  {
   "kind": "furn",
   "fp": "59118|90169|59534|90586",
   "d": "reject",
   "ref": "sample4-U30"
  },
  {
   "kind": "furn",
   "fp": "59860|90912|60276|91328",
   "d": "reject",
   "ref": "sample4-U31"
  },
  {
   "kind": "furn",
   "fp": "60274|89013|60691|89429",
   "d": "reject",
   "ref": "sample4-U32"
  },
  {
   "kind": "furn",
   "fp": "61017|89755|61433|90172",
   "d": "reject",
   "ref": "sample4-U33"
  },
  {
   "kind": "furn",
   "fp": "66609|90524|67032|91026",
   "d": "reject",
   "ref": "sample4-U118"
  }
 ],
 "sample5_toilet2.jww": [
  {
   "kind": "fx",
   "fp": "-1837|-6782|-754|-6242|counter|engine",
   "d": "reject",
   "ref": "sample5-F0"
  },
  {
   "kind": "fx",
   "fp": "-975|5032|-80|5702|counter|rescue",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample5-F1"
  },
  {
   "kind": "fx",
   "fp": "1290|3209|2000|3638|toilet|rescue",
   "d": "reject",
   "ref": "sample5-F2"
  },
  {
   "kind": "fx",
   "fp": "767|-3562|2422|-2807|bath|rescue",
   "d": "adopt",
   "t": "counter",
   "ref": "sample5-F3"
  },
  {
   "kind": "fx",
   "fp": "-9076|14|-8476|1554|counter|rescue",
   "d": "adopt",
   "t": "counter",
   "ref": "sample5-F4"
  },
  {
   "kind": "fx",
   "fp": "-7499|4989|-6595|5703|counter|rescue",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample5-F5"
  },
  {
   "kind": "fx",
   "fp": "-7324|-3884|-6534|-3244|counter|rescue",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample5-F6"
  },
  {
   "kind": "fx",
   "fp": "-763|514|27|1154|counter|rescue",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample5-F7"
  },
  {
   "kind": "fx",
   "fp": "-2153|514|-1363|1154|counter|rescue",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample5-F8"
  },
  {
   "kind": "fx",
   "fp": "-763|-3834|27|-3194|counter|rescue",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample5-F9"
  },
  {
   "kind": "fx",
   "fp": "-2153|-3834|-1363|-3194|counter|rescue",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample5-F10"
  },
  {
   "kind": "fx",
   "fp": "-7350|1111|-6755|1840|counter|rescue",
   "d": "adopt",
   "t": "toilet",
   "ref": "sample5-F11"
  },
  {
   "kind": "fx",
   "fp": "-6185|3640|-5603|4343|counter|rescue",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample5-F12"
  },
  {
   "kind": "fx",
   "fp": "-9076|5002|-8323|5502|counter|rescue",
   "d": "adopt",
   "t": "counter",
   "ref": "sample5-F13"
  },
  {
   "kind": "fx",
   "fp": "-7603|3530|-7223|4150|urinal|rescue",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample5-F14"
  },
  {
   "kind": "fx",
   "fp": "-6793|3530|-6413|4150|urinal|rescue",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample5-F15"
  },
  {
   "kind": "fx",
   "fp": "-1196|-5266|-847|-4646|toilet|rescue",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample5-F16"
  },
  {
   "kind": "fx",
   "fp": "-346|-5266|3|-4646|toilet|rescue",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample5-F17"
  },
  {
   "kind": "fx",
   "fp": "504|-5266|853|-4646|toilet|rescue",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample5-F18"
  },
  {
   "kind": "fx",
   "fp": "-6958|-868|-6609|-359|toilet|rescue",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample5-F20"
  },
  {
   "kind": "fx",
   "fp": "-6058|-868|-5709|-359|toilet|rescue",
   "d": "adopt",
   "t": "urinal",
   "ref": "sample5-F21"
  },
  {
   "kind": "furn",
   "fp": "-1833|3638|-1333|4045",
   "d": "adopt",
   "t": "counter",
   "ref": "sample5-U5"
  },
  {
   "kind": "furn",
   "fp": "-823|3638|-323|4045",
   "d": "adopt",
   "t": "counter",
   "ref": "sample5-U6"
  },
  {
   "kind": "furn",
   "fp": "187|3638|687|4045",
   "d": "adopt",
   "t": "counter",
   "ref": "sample5-U7"
  },
  {
   "kind": "furn",
   "fp": "-9755|-868|-9474|1654",
   "d": "reject",
   "ref": "チェックパック6 #9"
  }
 ]
};
