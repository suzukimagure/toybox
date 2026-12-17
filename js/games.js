// ゲーム登録簿。新しいゲームは logic モジュールを作ってここに1件足すだけで増やせる。
// 各 logic モジュールは共通インターフェースを持つ:
//   createState() / legalMoves(state) / applyMove(state, move) -> 新state|null
//   status(state) -> {over, winner(0=引分), scores, line} / cpuMove(state, level, rng)
import * as reversi from "./logic/reversi.js";
import * as gomoku from "./logic/gomoku.js";
import * as connect4 from "./logic/connect4.js";
import * as dots from "./logic/dots.js";

export const GAMES = [
  {
    id: "reversi",
    title: "リバーシ",
    desc: "石を挟んでひっくり返そう。最後に多い方が勝ち。",
    howto: "相手の石を自分の石で挟める場所にだけ置けます。置ける場所がないときはパス。盤面が埋まるか、両者とも置けなくなったら終了で、石の多い方が勝ちです。",
    players: ["黒", "白"],
    accent: "#1e7a4c",
    logic: reversi,
  },
  {
    id: "gomoku",
    title: "五目ならべ",
    desc: "縦・横・斜めに5つ並べたら勝ち。",
    howto: "交互に石を置いて、先に縦・横・斜めのどれかで5つ並べた方が勝ちです。盤面は13×13です。",
    players: ["黒", "白"],
    accent: "#b07a2a",
    logic: gomoku,
  },
  {
    id: "connect4",
    title: "コネクトフォー",
    desc: "コインを落として4つ並べよう。",
    howto: "列を選ぶとコインが一番下まで落ちます。縦・横・斜めに4つ並べた方が勝ちです。満杯の列には落とせません。",
    players: ["赤", "黄"],
    accent: "#2a5fb0",
    logic: connect4,
  },
  {
    id: "dots",
    title: "ドット＆ボックス",
    desc: "線を引いて箱を完成させよう。",
    howto: "点と点の間に線を1本引きます。箱の4辺目を引いた人がその箱をもらい、もう一度引けます。箱を多く取った方が勝ちです。",
    players: ["青", "赤"],
    accent: "#7a3fa0",
    logic: dots,
  },
];

export const gameById = (id) => GAMES.find((g) => g.id === id);
