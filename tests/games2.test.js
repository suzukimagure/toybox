import { test } from "node:test";
import assert from "node:assert/strict";
import * as ludo from "../js/logic/ludo.js";
import * as mancala from "../js/logic/mancala.js";
import * as yacht from "../js/logic/yacht.js";
import * as memory from "../js/logic/memory.js";

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const roll = (s, value) => ludo.applyMove(s, { type: "roll", value });

// ---------- ルドー ----------
test("ルドー: 6で基地から出て追加ターン、6以外は出られない", () => {
  let s = ludo.createState({ players: 2 });
  s = roll(s, 3);
  assert.equal(s.turn, 2); // 動かせるコマなしで交代
  assert.equal(s.notice, "noMove");
  s = roll(s, 6);
  assert.equal(s.phase, "move");
  assert.deepEqual(ludo.movablePieces(s), [0, 1, 2, 3]);
  s = ludo.applyMove(s, { type: "piece", index: 0 });
  assert.equal(s.pieces[1][0], 0); // プレイヤー2のコマがスタートマスへ
  assert.equal(s.turn, 2); // 6なので追加ターン
  assert.equal(s.phase, "roll");
});

test("ルドー: フィールドにコマがないときは振る前に1個出せる", () => {
  let s = ludo.createState({ players: 2 });
  assert.deepEqual(ludo.deployablePieces(s), [0, 1, 2, 3]);
  s = ludo.applyMove(s, { type: "deploy", index: 2 });
  assert.equal(s.pieces[0][2], 0);
  assert.equal(s.turn, 1); // 出した後はそのまま振る
  assert.equal(s.phase, "roll");
  assert.deepEqual(ludo.deployablePieces(s), []); // フィールドにいるので2個目は出せない
  assert.equal(ludo.applyMove(s, { type: "deploy", index: 0 }), null);
  // ゴール済み＋基地のみでも出せる
  const s2 = ludo.createState({ players: 2 });
  s2.pieces[0] = [56, 56, 56, -1];
  assert.deepEqual(ludo.deployablePieces(s2), [3]);
  // CPUも振る前に出す
  assert.deepEqual(ludo.cpuMove(ludo.createState({ players: 2 }), 2, seeded(1)),
    { type: "deploy", index: 0 });
});

test("ルドー: 相手コマを踏むと振り出しへ、安全マスでは取れない", () => {
  let s = ludo.createState({ players: 2 });
  // P1のコマ0が progress10（絶対10）、P2のコマ0が絶対13（自分のスタート=安全）
  s.pieces[0][0] = 10;
  s.pieces[1][0] = 0;
  s = roll(s, 3); // P1: 10->13 は安全マスなので捕獲なし
  s = ludo.applyMove(s, { type: "piece", index: 0 });
  assert.equal(s.pieces[0][0], 13);
  assert.equal(s.pieces[1][0], 0); // 取られていない
  // P2が進んで絶対14へ、P1が1で踏む
  s = roll(s, 1);
  s = ludo.applyMove(s, { type: "piece", index: 0 });
  assert.equal(s.pieces[1][0], 1);
  s = roll(s, 1);
  s = ludo.applyMove(s, { type: "piece", index: 0 });
  assert.equal(s.pieces[1][0], -1); // 振り出しへ
  assert.equal(s.notice, "capture");
});

test("ルドー: ゴールはぴったりの目が必要、4個ゴールで勝ち", () => {
  let s = ludo.createState({ players: 2 });
  s.pieces[0] = [56, 56, 56, 54];
  s = roll(s, 3); // 54+3=57 は行き過ぎで動けない
  assert.equal(s.notice, "noMove");
  assert.equal(s.turn, 2);
  s.turn = 1;
  s = roll(s, 2);
  s = ludo.applyMove(s, { type: "piece", index: 3 });
  assert.equal(s.pieces[0][3], 56);
  assert.equal(ludo.status(s).over, true);
  assert.equal(ludo.status(s).winner, 1);
});

test("ルドー: 6が3回連続したらターン無効", () => {
  let s = ludo.createState({ players: 2 });
  s.pieces[0][0] = 10;
  s = roll(s, 6);
  s = ludo.applyMove(s, { type: "piece", index: 0 });
  assert.equal(s.turn, 1);
  s = roll(s, 6);
  s = ludo.applyMove(s, { type: "piece", index: 0 });
  assert.equal(s.pieces[0][0], 22);
  s = roll(s, 6); // 3回目の6
  assert.equal(s.notice, "threeSixes");
  assert.equal(s.turn, 2);
  assert.equal(s.pieces[0][0], 22); // 進んでいない
});

test("ルドーCPU: 捕獲できる手を選ぶ（強い）／ランダム対局が終了する", () => {
  const s = ludo.createState({ players: 2 });
  s.pieces[0] = [10, 30, -1, -1];
  s.pieces[1][0] = 1; // 絶対14
  const rolled = roll(s, 4); // コマ0なら14で捕獲、コマ1は34へ
  const move = ludo.cpuMove(rolled, 3, seeded(7));
  assert.deepEqual(move, { type: "piece", index: 0 });

  const rng = seeded(42);
  let game = ludo.createState({ players: 4 });
  for (let i = 0; i < 20000 && !ludo.status(game).over; i++) {
    const m = game.phase === "roll"
      ? { type: "roll", value: 1 + Math.floor(rng() * 6) }
      : ludo.cpuMove(game, 2, rng);
    game = ludo.applyMove(game, m);
    assert.ok(game, "合法手で進行できる");
  }
  assert.equal(ludo.status(game).over, true);
});

// ---------- マンカラ ----------
test("マンカラ: まく・相手の店を飛ばす・店で終われば追加ターン", () => {
  let s = mancala.createState();
  s = mancala.applyMove(s, 2); // 穴2の4個: 3,4,5,店
  assert.deepEqual(s.pits.slice(0, 7), [4, 4, 0, 5, 5, 5, 1]);
  assert.equal(s.turn, 1); // 追加ターン
  assert.equal(s.notice, "extra");
  // 相手の店(13)を飛ばす
  const t = mancala.createState();
  t.pits = [0, 1, 0, 0, 0, 8, 0, 1, 1, 1, 1, 1, 1, 0];
  const next = mancala.applyMove(t, 5); // 13を飛ばして穴0で終わり、向かいの穴12を捕獲
  assert.equal(next.pits[13], 0); // 相手の店には入らない
  assert.equal(next.pits[6], 4); // 店の1個＋捕獲3個
});

test("マンカラ: 空き穴で終わったら向かいを捕獲", () => {
  const s = mancala.createState();
  s.pits = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0];
  // 穴0の1個 -> 穴1（空）で終わり、向かいの穴11（5個）を捕獲。
  // 同時に自分の側が空になるので終了処理も走る（相手の残りは相手の店へ）。
  const next = mancala.applyMove(s, 0);
  assert.equal(next.pits[6], 6); // 捕獲した5+1
  assert.equal(next.over, true);
  assert.equal(mancala.status(next).winner, 1);
});

test("マンカラ: 片側が空になったら残りは相手の店へ／同点は引き分け", () => {
  const s = mancala.createState();
  s.pits = [0, 0, 0, 0, 0, 1, 20, 3, 3, 0, 0, 0, 0, 21];
  s.turn = 1;
  const next = mancala.applyMove(s, 5); // 店に入って自分の側が空に
  assert.equal(next.over, true);
  assert.deepEqual(mancala.status(next).scores, [21, 27]); // 残り6個は相手の店へ
  const draw = mancala.createState();
  draw.pits = [0, 0, 0, 0, 0, 0, 24, 0, 0, 0, 0, 0, 0, 24];
  draw.over = true;
  assert.equal(mancala.status(draw).winner, 0);
});

test("マンカラCPU: 追加ターンになる手を選ぶ／CPU同士が終了する", () => {
  const s = mancala.createState();
  assert.equal(mancala.cpuMove(s, 3, seeded(3)), 2); // 店で終わる手
  const rng = seeded(9);
  let game = mancala.createState();
  for (let i = 0; i < 500 && !mancala.status(game).over; i++) {
    game = mancala.applyMove(game, mancala.cpuMove(game, 2, rng));
    assert.ok(game);
  }
  assert.equal(mancala.status(game).over, true);
  const [a, b] = mancala.status(game).scores;
  assert.equal(a + b, 48);
});

// ---------- ヨット ----------
test("ヨット: 全カテゴリの得点判定", () => {
  const score = yacht.categoryScore;
  assert.equal(score([1, 1, 3, 4, 6], 0), 2); // 1の目
  assert.equal(score([6, 6, 6, 1, 2], 5), 18); // 6の目
  assert.equal(score([3, 3, 3, 5, 5], 6), 19); // フルハウス
  assert.equal(score([3, 3, 3, 3, 5], 6), 0); // フルハウスではない
  assert.equal(score([4, 4, 4, 4, 4], 6), 20); // ヨットはフルハウス扱い
  assert.equal(score([2, 2, 2, 2, 6], 7), 14); // フォーダイス
  assert.equal(score([2, 2, 2, 6, 6], 7), 0);
  assert.equal(score([5, 4, 3, 2, 1], 8), 30); // リトルストレート
  assert.equal(score([6, 5, 4, 3, 2], 8), 0);
  assert.equal(score([6, 5, 4, 3, 2], 9), 30); // ビッグストレート
  assert.equal(score([5, 4, 3, 2, 1], 9), 0);
  assert.equal(score([1, 2, 3, 4, 6], 10), 16); // チョイス
  assert.equal(score([5, 5, 5, 5, 5], 11), 50); // ヨット
  assert.equal(score([5, 5, 5, 5, 4], 11), 0);
});

test("ヨット: 振る→キープ→振り直し→記録で交代、3回まで", () => {
  let s = yacht.createState();
  s = yacht.applyMove(s, { type: "roll", dice: [6, 6, 1, 2, 3] });
  assert.equal(s.rollsUsed, 1);
  s = yacht.applyMove(s, { type: "keep", index: 0 });
  s = yacht.applyMove(s, { type: "keep", index: 1 });
  s = yacht.applyMove(s, { type: "reroll", dice: [6, 6, 6, 6, 4] });
  assert.deepEqual(s.dice, [6, 6, 6, 6, 4]); // キープした2個はそのまま
  s = yacht.applyMove(s, { type: "reroll", dice: [6, 6, 6, 6, 6] });
  assert.equal(s.rollsUsed, 3);
  assert.equal(yacht.applyMove(s, { type: "reroll" }), null); // 4回目は不可
  assert.equal(yacht.applyMove(s, { type: "keep", index: 0 }), null);
  s = yacht.applyMove(s, { type: "score", category: 11 });
  assert.equal(s.scores[0][11], 50);
  assert.equal(s.turn, 2);
  assert.equal(s.phase, "roll");
  // 記録済みカテゴリには入れられない
  let t = yacht.createState();
  t.scores[0][11] = 50;
  t = yacht.applyMove(t, { type: "roll", dice: [1, 1, 1, 1, 1] });
  assert.equal(yacht.applyMove(t, { type: "score", category: 11 }), null);
});

test("ヨットCPU: ヨットが出たら記録する／CPU同士12ラウンド終了", () => {
  let s = yacht.createState();
  s = yacht.applyMove(s, { type: "roll", dice: [5, 5, 5, 5, 5] });
  s.rollsUsed = 3;
  assert.deepEqual(yacht.cpuMove(s, 3, seeded(5)), { type: "score", category: 11 });

  const rng = seeded(11);
  let game = yacht.createState();
  for (let i = 0; i < 300 && !yacht.status(game).over; i++) {
    const m = yacht.cpuMove(game, 2, rng);
    game = yacht.applyMove(game, m, rng);
    assert.ok(game);
  }
  assert.equal(yacht.status(game).over, true);
  assert.ok(game.scores.every((row) => row.every((v) => v !== null)));
});

// ---------- 神経衰弱 ----------
function fixedDeck() {
  // pair 0..9 が隣り合う並び
  const deck = [];
  for (let pair = 0; pair < 10; pair++) {
    deck.push({ pair, suit: "♠", red: false }, { pair, suit: "♥", red: true });
  }
  return deck;
}

test("神経衰弱: ペア獲得で連続手番、外れはresolveで交代", () => {
  let s = memory.createState({ deck: fixedDeck() });
  s = memory.applyMove(s, { type: "flip", index: 0 });
  assert.equal(s.phase, "second");
  assert.equal(memory.applyMove(s, { type: "flip", index: 0 }), null); // 同じカードは不可
  s = memory.applyMove(s, { type: "flip", index: 1 }); // ペア成立
  assert.deepEqual(memory.scores(s), [1, 0]);
  assert.equal(s.turn, 1); // 連続手番
  assert.equal(s.phase, "first");
  s = memory.applyMove(s, { type: "flip", index: 2 });
  s = memory.applyMove(s, { type: "flip", index: 4 }); // 外れ
  assert.equal(s.phase, "reveal");
  assert.equal(memory.applyMove(s, { type: "flip", index: 6 }), null); // 見せている間は不可
  s = memory.applyMove(s, { type: "resolve" });
  assert.equal(s.turn, 2);
  assert.deepEqual(s.faceUp, []);
});

test("神経衰弱: 全ペア獲得で終了、同数は引き分け", () => {
  let s = memory.createState({ deck: fixedDeck() });
  for (let pair = 0; pair < 10; pair++) {
    s = memory.applyMove(s, { type: "flip", index: pair * 2 });
    s = memory.applyMove(s, { type: "flip", index: pair * 2 + 1 });
  }
  assert.equal(memory.status(s).over, true);
  assert.equal(memory.status(s).winner, 1);
  assert.deepEqual(memory.scores(s), [10, 0]);
});

test("神経衰弱CPU: 強いCPUは見たペアを取る／CPU同士が終了する", () => {
  let s = memory.createState({ deck: fixedDeck() });
  // 両者が何枚か見た状態を作る（seen履歴に残る）
  s = memory.applyMove(s, { type: "flip", index: 0 });
  s = memory.applyMove(s, { type: "flip", index: 2 }); // 外れ
  s = memory.applyMove(s, { type: "resolve" });
  // プレイヤー2（強いCPU）: 覚えているペアはないので未知をめくる
  const first = memory.cpuMove(s, 3, seeded(2));
  s = memory.applyMove(s, first);
  const upPair = s.deck[s.faceUp[0]].pair;
  const second = memory.cpuMove(s, 3, seeded(2));
  // めくったカードの相方を覚えていればそれを選ぶ
  const mateKnown = s.seen.some((i) => i !== s.faceUp[0] && s.deck[i].pair === upPair && !s.matched[i]);
  if (mateKnown) assert.equal(s.deck[second.index].pair, upPair);

  const rng = seeded(21);
  let game = memory.createState({ rng });
  for (let i = 0; i < 1000 && !memory.status(game).over; i++) {
    game = memory.applyMove(game, memory.cpuMove(game, 2, rng));
    assert.ok(game);
  }
  assert.equal(memory.status(game).over, true);
  const [a, b] = memory.scores(game);
  assert.equal(a + b, 10);
});
