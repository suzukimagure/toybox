import { test } from "node:test";
import assert from "node:assert/strict";
import * as reversi from "../js/logic/reversi.js";
import * as gomoku from "../js/logic/gomoku.js";
import * as connect4 from "../js/logic/connect4.js";
import * as dots from "../js/logic/dots.js";

// 決定的な乱数（テストの再現性のため）
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- リバーシ ----------
test("リバーシ: 初期合法手と反転", () => {
  const s = reversi.createState();
  assert.deepEqual(reversi.legalMoves(s).sort((a, b) => a - b), [19, 26, 37, 44]);
  const next = reversi.applyMove(s, 19);
  assert.equal(next.board[19], 1);
  assert.equal(next.board[27], 1); // 挟んだ白が黒に反転
  assert.equal(next.turn, 2);
  assert.deepEqual(reversi.counts(next), [4, 1]);
});

test("リバーシ: 置けない場所・占有マスは無効", () => {
  const s = reversi.createState();
  assert.equal(reversi.applyMove(s, 0), null);
  assert.equal(reversi.applyMove(s, 27), null);
});

test("リバーシ: 相手に合法手がなければ自動パス", () => {
  const s = reversi.createState();
  s.board = Array(64).fill(1);
  s.board[0] = 0; s.board[1] = 2; s.board[63] = 0; s.board[62] = 2;
  s.turn = 1;
  const next = reversi.applyMove(s, 0); // 白はどこにも置けない
  assert.equal(next.notice, "pass");
  assert.equal(next.turn, 1); // 黒が続けて打つ
  const end = reversi.applyMove(next, 63);
  assert.equal(reversi.status(end).over, true);
  assert.equal(reversi.status(end).winner, 1);
});

test("リバーシ: 満盤で同数は引き分け", () => {
  const s = reversi.createState();
  s.board = Array.from({ length: 64 }, (_, i) => (i < 32 ? 1 : 2));
  const st = reversi.status(s);
  assert.equal(st.over, true);
  assert.equal(st.winner, 0);
});

test("リバーシCPU: 角が取れるなら取る（強い）", () => {
  const s = reversi.createState();
  s.board = Array(64).fill(0);
  s.board[1] = 2; s.board[2] = 1; s.board[27] = 2; s.board[28] = 1; s.board[35] = 1; s.board[36] = 2;
  s.turn = 1;
  assert.equal(reversi.cpuMove(s, 3, seeded(1)), 0);
});

// ---------- 五目ならべ ----------
test("五目ならべ: 5つ並べたら勝ち、終了後は置けない", () => {
  let s = gomoku.createState();
  const seq = [78, 0, 79, 1, 80, 2, 81, 3, 82]; // 黒が横に5つ
  for (const m of seq) s = gomoku.applyMove(s, m);
  const st = gomoku.status(s);
  assert.equal(st.over, true);
  assert.equal(st.winner, 1);
  assert.equal(st.line.length, 5);
  assert.equal(gomoku.applyMove(s, 100), null);
});

test("五目ならべ: 占有マスは無効、満盤は引き分け", () => {
  let s = gomoku.createState();
  s = gomoku.applyMove(s, 84);
  assert.equal(gomoku.applyMove(s, 84), null);
  const full = gomoku.createState();
  full.board = Array.from({ length: 169 }, (_, i) => {
    const r = Math.floor(i / 13), c = i % 13;
    return ((r >> 1) + (c >> 1)) % 2 + 1; // 5連ができない模様
  });
  full.moveCount = 169;
  assert.equal(gomoku.status(full).winner, 0);
});

function gomokuWith(black, white, turn) {
  const s = gomoku.createState();
  for (const i of black) s.board[i] = 1;
  for (const i of white) s.board[i] = 2;
  s.moveCount = black.length + white.length;
  s.turn = turn;
  return s;
}

test("五目ならべCPU: 勝ち手を選ぶ", () => {
  // 黒が横4つ（両端空き）→ どちらかで勝ち
  const s = gomokuWith([78, 79, 80, 81], [0, 2, 4, 6], 1);
  const move = gomoku.cpuMove(s, 3, seeded(2));
  assert.ok([77, 82].includes(move));
  assert.equal(gomoku.status(gomoku.applyMove(s, move)).winner, 1);
});

test("五目ならべCPU: 相手の四を止める", () => {
  // 白が横4つ、左端は黒で塞がれている → 右端82を止めるしかない
  const s = gomokuWith([77, 0, 2, 4], [78, 79, 80, 81], 1);
  assert.equal(gomoku.cpuMove(s, 3, seeded(3)), 82);
  assert.equal(gomoku.cpuMove(s, 2, seeded(3)), 82);
});

// ---------- コネクトフォー ----------
test("コネクトフォー: 重力で積み上がる", () => {
  let s = connect4.createState();
  s = connect4.applyMove(s, 3);
  assert.equal(s.lastMove, 5 * 7 + 3);
  s = connect4.applyMove(s, 3);
  assert.equal(s.lastMove, 4 * 7 + 3);
});

test("コネクトフォー: 縦4つで勝ち", () => {
  let s = connect4.createState();
  for (const c of [0, 1, 0, 1, 0, 1, 0]) s = connect4.applyMove(s, c);
  const st = connect4.status(s);
  assert.equal(st.winner, 1);
  assert.equal(st.line.length, 4);
});

test("コネクトフォー: 斜め4つで勝ち", () => {
  const s = connect4.createState();
  const set = (r, c, v) => { s.board[r * 7 + c] = v; };
  set(5, 0, 1); set(4, 1, 1); set(3, 2, 1);
  set(5, 1, 2); set(5, 2, 2); set(4, 2, 2);
  set(5, 3, 2); set(4, 3, 2); set(3, 3, 1);
  s.moveCount = 9; s.turn = 1;
  const next = connect4.applyMove(s, 3); // (2,3)に落ちて斜め完成
  assert.equal(connect4.status(next).winner, 1);
});

test("コネクトフォー: 満列には落とせない／満盤は引き分け", () => {
  const s = connect4.createState();
  for (let r = 0; r < 6; r++) s.board[r * 7 + 0] = (r % 2) + 1;
  s.moveCount = 6;
  assert.equal(connect4.applyMove(s, 0), null);
  assert.ok(!connect4.legalMoves(s).includes(0));
  const full = connect4.createState();
  full.board = Array.from({ length: 42 }, (_, i) => (i % 2) + 1);
  full.moveCount = 42;
  assert.equal(connect4.status(full).winner, 0);
});

test("コネクトフォーCPU: 勝ち手を選ぶ／相手の三を止める", () => {
  let s = connect4.createState();
  for (const c of [0, 5, 1, 6, 2, 5]) s = connect4.applyMove(s, c);
  assert.equal(connect4.cpuMove(s, 3, seeded(4)), 3); // 黒が横4完成

  s = connect4.createState();
  for (const c of [5, 0, 6, 1, 5, 2]) s = connect4.applyMove(s, c);
  assert.equal(connect4.cpuMove(s, 3, seeded(4)), 3); // 白の横4を阻止
});

// ---------- ドット＆ボックス ----------
test("ドット＆ボックス: 線を引くと手番交代、同じ辺・範囲外は無効", () => {
  const s = dots.createState();
  const next = dots.applyMove(s, { o: "h", r: 0, c: 0 });
  assert.equal(next.turn, 2);
  assert.equal(dots.applyMove(next, { o: "h", r: 0, c: 0 }), null);
  assert.equal(dots.applyMove(s, { o: "h", r: 5, c: 0 }), null);
  assert.equal(dots.applyMove(s, { o: "v", r: 0, c: 5 }), null);
});

test("ドット＆ボックス: 箱完成で連続手番", () => {
  let s = dots.createState();
  s = dots.applyMove(s, { o: "h", r: 0, c: 0 }); // P1
  s = dots.applyMove(s, { o: "v", r: 0, c: 0 }); // P2
  s = dots.applyMove(s, { o: "v", r: 0, c: 1 }); // P1
  s = dots.applyMove(s, { o: "h", r: 4, c: 3 }); // P2（関係ない場所）
  const next = dots.applyMove(s, { o: "h", r: 1, c: 0 }); // P1が箱完成
  assert.equal(next.boxes[0], 1);
  assert.equal(next.turn, 1); // もう一度引ける
  assert.equal(next.notice, "box");
  assert.deepEqual(dots.scores(next), [1, 0]);
});

test("ドット＆ボックス: 共有辺で2箱同時完成", () => {
  const s = dots.createState();
  // 箱(0,0)と箱(0,1)の共有辺 v(0,1) 以外を全部引いておく
  for (const m of [
    { o: "h", r: 0, c: 0 }, { o: "h", r: 1, c: 0 }, { o: "v", r: 0, c: 0 },
    { o: "h", r: 0, c: 1 }, { o: "h", r: 1, c: 1 }, { o: "v", r: 0, c: 2 },
  ]) {
    if (m.o === "h") s.h[m.r * 4 + m.c] = 1; else s.v[m.r * 5 + m.c] = 1;
  }
  s.turn = 2;
  const next = dots.applyMove(s, { o: "v", r: 0, c: 1 });
  assert.deepEqual(dots.scores(next), [0, 2]);
  assert.equal(next.turn, 2);
});

test("ドット＆ボックス: 全箱完成で勝敗／同数は引き分け", () => {
  const s = dots.createState();
  s.h.fill(1); s.v.fill(1);
  s.boxes = Array.from({ length: 16 }, (_, i) => (i < 8 ? 1 : 2));
  assert.equal(dots.status(s).winner, 0);
  s.boxes[8] = 1;
  assert.equal(dots.status(s).winner, 1);
});

test("ドット＆ボックスCPU: 箱を完成させる", () => {
  const s = dots.createState();
  s.h[0] = 1; s.h[4] = 1; s.v[0] = 1; // 箱(0,0)は右辺だけ空き
  s.turn = 2;
  const move = dots.cpuMove(s, 2, seeded(5));
  assert.deepEqual(move, { o: "v", r: 0, c: 1 });
});

test("ドット＆ボックスCPU: 安全な手があるとき3辺目を渡さない", () => {
  const s = dots.createState();
  s.h[0] = 1; s.v[0] = 1; // 箱(0,0)は2辺。底辺/右辺を引くと3辺目になる
  s.turn = 1;
  const move = dots.cpuMove(s, 2, seeded(6));
  const next = dots.applyMove(s, move);
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++)
      assert.notEqual(dots.boxEdgeCount(next, r, c), 3);
});

// ---------- 通しシミュレーション ----------
test("全ゲーム: CPU同士（弱い）で最後まで進行して終了する", () => {
  const games = [
    ["reversi", reversi], ["gomoku", gomoku],
    ["connect4", connect4], ["dots", dots],
  ];
  for (const [name, logic] of games) {
    const rng = seeded(42);
    let s = logic.createState();
    let guard = 0;
    while (!logic.status(s).over && guard++ < 300) {
      const move = logic.cpuMove(s, 1, rng);
      assert.notEqual(move, null, `${name}: 終了前に合法手が尽きた`);
      const next = logic.applyMove(s, move);
      assert.notEqual(next, null, `${name}: CPUが不正な手を選んだ`);
      s = next;
    }
    assert.equal(logic.status(s).over, true, `${name}: 終了しなかった`);
    assert.ok([0, 1, 2].includes(logic.status(s).winner));
  }
});

test("全ゲーム: 強いCPUの初手が妥当な時間で返る", () => {
  for (const logic of [reversi, gomoku, connect4, dots]) {
    const start = performance.now();
    const move = logic.cpuMove(logic.createState(), 3, seeded(7));
    const elapsed = performance.now() - start;
    assert.notEqual(move, null);
    assert.ok(elapsed < 2000, `思考が遅すぎる: ${elapsed}ms`);
  }
});
