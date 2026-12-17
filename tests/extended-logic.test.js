import { test } from "node:test";
import assert from "node:assert/strict";
import * as ludo from "../js/logic/ludo.js";
import * as mancala from "../js/logic/mancala.js";
import * as yacht from "../js/logic/yacht.js";
import * as memory from "../js/logic/memory.js";

// ---------- ルドー ----------
test("ルドー: 6で基地から出発し、追加ターンになる", () => {
  const s = ludo.createState({ players: 2 });
  const rolled = ludo.applyMove(s, { type: "roll", value: 6 });
  assert.equal(rolled.phase, "move");
  assert.deepEqual(ludo.movablePieces(rolled), [0, 1, 2, 3]);
  const moved = ludo.applyMove(rolled, { type: "piece", index: 0 });
  assert.equal(moved.pieces[0][0], 0);
  assert.equal(moved.turn, 1);
  assert.equal(moved.phase, "roll");
});

test("ルドー: 3回連続の6はそのターンを無効にする", () => {
  let s = ludo.createState({ players: 2 });
  for (let i = 0; i < 2; i++) {
    s = ludo.applyMove(s, { type: "roll", value: 6 });
    s = ludo.applyMove(s, { type: "piece", index: i });
  }
  const third = ludo.applyMove(s, { type: "roll", value: 6 });
  assert.equal(third.notice, "threeSixes");
  assert.equal(third.turn, 2);
  assert.equal(third.phase, "roll");
  assert.equal(third.consecutiveSixes, 0);
});

test("ルドー: ゴールはぴったりの目が必要", () => {
  const s = ludo.createState({ players: 2 });
  s.pieces[0][0] = 54;
  s.phase = "move"; s.dice = 3;
  assert.deepEqual(ludo.movablePieces(s), []);
  assert.equal(ludo.applyMove(s, { type: "piece", index: 0 }), null);
  s.dice = 2;
  assert.deepEqual(ludo.movablePieces(s), [0]);
  const next = ludo.applyMove(s, { type: "piece", index: 0 });
  assert.equal(next.pieces[0][0], 56);
});

// ---------- マンカラ ----------
test("マンカラ: 初期配置と基本的な石まき", () => {
  const s = mancala.createState();
  assert.deepEqual(mancala.legalMoves(s), [0, 1, 2, 3, 4, 5]);
  const next = mancala.applyMove(s, 0);
  assert.equal(next.pits[0], 0);
  assert.deepEqual(next.pits.slice(1, 5), [5, 5, 5, 5]);
  assert.equal(next.turn, 2);
  assert.equal(mancala.applyMove(s, 6), null);
});

test("マンカラ: 最後の石が自分の店なら連続手番", () => {
  const s = mancala.createState();
  const next = mancala.applyMove(s, 2); // 3個を3→4→5→自分の店へ
  assert.equal(next.pits[6], 1);
  assert.equal(next.turn, 1);
  assert.equal(next.notice, "extra");
});

test("マンカラ: 終局時に残りの石を回収する", () => {
  const s = mancala.createState();
  s.pits = [0, 0, 0, 0, 0, 1, 20, 0, 0, 0, 0, 0, 3, 24];
  s.turn = 1;
  const next = mancala.applyMove(s, 5);
  assert.equal(next.over, true);
  assert.equal(next.pits.slice(0, 6).every((v) => v === 0), true);
  assert.equal(next.pits.slice(7, 13).every((v) => v === 0), true);
  assert.equal(next.pits[6] + next.pits[13], 48);
});

// ---------- ヨット ----------
test("ヨット: 固定した5個の同じ目を記録できる", () => {
  let s = yacht.createState();
  s = yacht.applyMove(s, { type: "roll", dice: [6, 6, 6, 6, 6] });
  assert.equal(yacht.categoryScore(s.dice, 11), 50);
  const next = yacht.applyMove(s, { type: "score", category: 11 });
  assert.equal(next.scores[0][11], 50);
  assert.equal(next.turn, 2);
  assert.equal(next.phase, "roll");
});

test("ヨット: 使用済みカテゴリと3回を超える振り直しを拒否", () => {
  let s = yacht.createState();
  s = yacht.applyMove(s, { type: "roll", dice: [1, 2, 3, 4, 5] });
  s = yacht.applyMove(s, { type: "score", category: 0 });
  assert.equal(yacht.applyMove(s, { type: "score", category: 0 }), null);
  s = yacht.applyMove(s, { type: "roll", dice: [1, 2, 3, 4, 5] });
  s = yacht.applyMove(s, { type: "reroll", keep: [true, true, true, true, true], dice: [1, 2, 3, 4, 5] });
  s = yacht.applyMove(s, { type: "reroll", keep: [true, true, true, true, true], dice: [1, 2, 3, 4, 5] });
  assert.equal(s.rollsUsed, 3);
  assert.equal(yacht.applyMove(s, { type: "reroll" }), null);
});

// ---------- 神経衰弱 ----------
test("神経衰弱: ペアを取ると連続手番", () => {
  const deck = Array.from({ length: 20 }, (_, i) => ({ pair: Math.floor(i / 2), suit: i % 2 ? "♥" : "♠", red: Boolean(i % 2) }));
  let s = memory.createState({ deck });
  s = memory.applyMove(s, { type: "flip", index: 0 });
  s = memory.applyMove(s, { type: "flip", index: 1 });
  assert.equal(s.matched[0], 1);
  assert.equal(s.matched[1], 1);
  assert.equal(s.turn, 1);
  assert.equal(s.phase, "first");
  assert.deepEqual(memory.scores(s), [1, 0]);
});

test("神経衰弱: 不一致は公開後に解決し、手番交代", () => {
  const deck = Array.from({ length: 20 }, (_, i) => ({ pair: i, suit: "♠", red: false }));
  let s = memory.createState({ deck });
  s = memory.applyMove(s, { type: "flip", index: 0 });
  s = memory.applyMove(s, { type: "flip", index: 2 });
  assert.equal(s.phase, "reveal");
  assert.equal(s.turn, 1);
  s = memory.applyMove(s, { type: "resolve" });
  assert.equal(s.phase, "first");
  assert.equal(s.turn, 2);
  assert.notEqual(memory.applyMove(s, { type: "flip", index: 0 }), null); // 外れたカードは再度めくれる
});
