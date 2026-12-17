// ゲーム登録簿。新しいゲームは logic モジュールを作ってここに1件足すだけで増やせる。
// 各 logic モジュールは共通インターフェースを持つ:
//   createState() / legalMoves(state) / applyMove(state, move) -> 新state|null
//   status(state) -> {over, winner(0=引分), scores, line} / cpuMove(state, level, rng)
import * as reversi from "./logic/reversi.js";
import * as gomoku from "./logic/gomoku.js";
import * as connect4 from "./logic/connect4.js";
import * as dots from "./logic/dots.js";
import * as ludo from "./logic/ludo.js";
import * as mancala from "./logic/mancala.js";
import * as yacht from "./logic/yacht.js";
import * as memory from "./logic/memory.js";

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
  {
    id: "ludo",
    title: "ルドー",
    desc: "サイコロすごろく。相手を踏んで振り出しへ戻そう。",
    howto: "サイコロを振ってコマを進め、4個全部をゴールさせた人の勝ちです。フィールド上に自分のコマが1つもないときは、サイコロを振る前に基地から1個出せます。6が出ると基地からコマを出せて、もう一度振れます（6が3回連続するとそのターンは無効）。相手のコマがいるマスに止まると相手を振り出しに戻せますが、スタートマスと星マスでは取れません。ゴールはぴったりの目が必要です。同色2個で壁になるブロックルールは省略しています。",
    players: ["赤", "緑", "黄", "青"],
    accent: "#c0392b",
    logic: ludo,
    modeKind: "ludo",
  },
  {
    id: "mancala",
    title: "マンカラ",
    desc: "石をまいて、自分の店に多く集めよう。",
    howto: "自分の穴を1つ選ぶと、石を1個ずつ反時計回りにまいていきます（相手の店は飛ばします）。最後の石が自分の店に入るともう一度打てます。自分の空き穴で終わると、向かいの穴の石を捕獲できます。どちらかの穴が全部空になったら終了で、店の石が多い方が勝ちです。",
    players: ["下側", "上側"],
    accent: "#8a5a2b",
    logic: mancala,
  },
  {
    id: "yacht",
    title: "ヨット",
    desc: "サイコロ5個の役作り。12カテゴリの合計勝負。",
    howto: "サイコロを3回まで振れます。残したい目をタップでキープして振り直し、最後に12のカテゴリのどれか1つに記録します。リトルストレートは1-2-3-4-5、ビッグストレートは2-3-4-5-6で各30点、5個全部同じヨットは50点です。12ラウンドの合計が多い方が勝ちです。",
    players: ["先手", "後手"],
    accent: "#1a6f7a",
    logic: yacht,
  },
  {
    id: "memory",
    title: "神経衰弱",
    desc: "同じ数字のペアを覚えて取ろう。",
    howto: "カードを2枚めくって、同じ数字ならペアを獲得してもう一度めくれます。外れたら裏返して交代です。10ペアのうち多く取った方が勝ちです。CPUの強さは記憶力の違いです。",
    players: ["先手", "後手"],
    accent: "#b03a6b",
    logic: memory,
  },
];

export const gameById = (id) => GAMES.find((g) => g.id === id);
