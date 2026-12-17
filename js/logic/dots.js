// ドット＆ボックスの純粋ロジック（DOM非依存）
// 箱は4×4。手は {o:'h'|'v', r, c}（h=横辺, v=縦辺）。
// hEdges: (ROWS+1)×COLS, vEdges: ROWS×(COLS+1), boxes: ROWS×COLS（所有者 0/1/2）
export const ROWS = 4;
export const COLS = 4;
export const opponent = (p) => (p === 1 ? 2 : 1);

export function createState() {
  return {
    h: Array((ROWS + 1) * COLS).fill(0),
    v: Array(ROWS * (COLS + 1)).fill(0),
    boxes: Array(ROWS * COLS).fill(0),
    turn: 1,
    lastMove: null,
    notice: null,
    moveCount: 0,
  };
}

const hIdx = (r, c) => r * COLS + c;
const vIdx = (r, c) => r * (COLS + 1) + c;

export function edgeTaken(state, move) {
  return move.o === "h" ? state.h[hIdx(move.r, move.c)] !== 0 : state.v[vIdx(move.r, move.c)] !== 0;
}

export function legalMoves(state) {
  if (status(state).over) return [];
  const moves = [];
  for (let r = 0; r <= ROWS; r++)
    for (let c = 0; c < COLS; c++) if (!state.h[hIdx(r, c)]) moves.push({ o: "h", r, c });
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c <= COLS; c++) if (!state.v[vIdx(r, c)]) moves.push({ o: "v", r, c });
  return moves;
}

// 箱(r,c)の埋まっている辺の数
export function boxEdgeCount(state, r, c) {
  return (state.h[hIdx(r, c)] ? 1 : 0) + (state.h[hIdx(r + 1, c)] ? 1 : 0) +
         (state.v[vIdx(r, c)] ? 1 : 0) + (state.v[vIdx(r, c + 1)] ? 1 : 0);
}

export function scores(state) {
  let a = 0, b = 0;
  for (const v of state.boxes) { if (v === 1) a++; else if (v === 2) b++; }
  return [a, b];
}

export function status(state) {
  const [a, b] = scores(state);
  const over = a + b >= ROWS * COLS;
  return {
    over,
    winner: !over ? null : a === b ? 0 : a > b ? 1 : 2,
    scores: [a, b],
    line: null,
  };
}

function adjacentBoxes(move) {
  const boxes = [];
  if (move.o === "h") {
    if (move.r > 0) boxes.push([move.r - 1, move.c]);
    if (move.r < ROWS) boxes.push([move.r, move.c]);
  } else {
    if (move.c > 0) boxes.push([move.r, move.c - 1]);
    if (move.c < COLS) boxes.push([move.r, move.c]);
  }
  return boxes;
}

export function applyMove(state, move) {
  if (!move || status(state).over) return null;
  const valid = move.o === "h"
    ? move.r >= 0 && move.r <= ROWS && move.c >= 0 && move.c < COLS
    : move.o === "v" && move.r >= 0 && move.r < ROWS && move.c >= 0 && move.c <= COLS;
  if (!valid || edgeTaken(state, move)) return null;
  const next = {
    h: state.h.slice(), v: state.v.slice(), boxes: state.boxes.slice(),
    turn: state.turn, lastMove: { ...move }, notice: null, moveCount: state.moveCount + 1,
  };
  if (move.o === "h") next.h[hIdx(move.r, move.c)] = state.turn;
  else next.v[vIdx(move.r, move.c)] = state.turn;
  let completed = 0;
  for (const [r, c] of adjacentBoxes(move)) {
    if (next.boxes[r * COLS + c] === 0 && boxEdgeCount(next, r, c) === 4) {
      next.boxes[r * COLS + c] = state.turn;
      completed++;
    }
  }
  if (completed > 0) {
    next.notice = "box"; // 箱を完成させたら連続手番
  } else {
    next.turn = opponent(state.turn);
  }
  return next;
}

// ---- CPU ----
// その手を打つと完成する箱の数
function completionGain(state, move) {
  const next = applyMove(state, move);
  if (!next) return -1;
  const [a, b] = scores(next);
  const [pa, pb] = scores(state);
  return state.turn === 1 ? a - pa : b - pb;
}

// 手番プレイヤーが「完成できる箱」を貪欲に取り続けたときの獲得数（鎖の大きさの近似）
function greedyChain(state) {
  let cur = state, gained = 0;
  for (;;) {
    let bestMove = null, bestGain = 0;
    for (const m of legalMoves(cur)) {
      const g = completionGain(cur, m);
      if (g > bestGain) { bestGain = g; bestMove = m; }
    }
    if (!bestMove) return gained;
    gained += bestGain;
    cur = applyMove(cur, bestMove); // 完成すれば手番は続く
    if (status(cur).over) return gained;
  }
}

export function cpuMove(state, level = 2, rng = Math.random) {
  const moves = legalMoves(state);
  if (!moves.length) return null;
  if (level === 1 && rng() < 0.45) return moves[Math.floor(rng() * moves.length)];

  let best = null, bestScore = -Infinity;
  for (const m of moves) {
    const gain = completionGain(state, m);
    const next = applyMove(state, m);
    let score;
    if (gain > 0) {
      // 自分が取り続けられる鎖の分だけ得。ただし取り切った後に相手へ渡す鎖も差し引く
      const myChain = level === 3 ? greedyChain(state) : gain;
      score = 1000 + myChain * 100;
      if (level === 3) {
        // 鎖を取り切った局面で、相手が次に取れる分を見積もる
        let cur = state;
        for (;;) {
          let bm = null, bg = 0;
          for (const mm of legalMoves(cur)) {
            const g = completionGain(cur, mm);
            if (g > bg) { bg = g; bm = mm; }
          }
          if (!bm) break;
          cur = applyMove(cur, bm);
          if (status(cur).over) break;
        }
        // cur は自分の手番のまま（完成できなくなった）。安全な手が残っていれば安心
        const hasSafe = legalMoves(cur).some((mm) => {
          const nn = applyMove(cur, mm);
          return nn && !hasThreeSidedBox(nn);
        });
        if (!hasSafe && !status(cur).over) score -= 260; // 次の鎖を相手に渡す形
      }
    } else {
      // 3辺目の箱を相手に渡す手は避ける。渡すなら鎖が小さい方を選ぶ
      const gives = hasThreeSidedBox(next);
      if (!gives) {
        score = 100 + rng() * (level === 1 ? 60 : 12); // 安全な手
        // 2辺の箱を増やしすぎない（終盤の鎖を大きくしない）軽い調整
        score -= countBoxesWith(next, 2) * (level === 3 ? 2.2 : 0.8);
      } else {
        const surrendered = level === 1 ? 1 : greedyChain(next);
        score = -surrendered * 100 + rng() * 8;
      }
    }
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}

function hasThreeSidedBox(state) {
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (state.boxes[r * COLS + c] === 0 && boxEdgeCount(state, r, c) === 3) return true;
  return false;
}
function countBoxesWith(state, n) {
  let count = 0;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      if (state.boxes[r * COLS + c] === 0 && boxEdgeCount(state, r, c) === n) count++;
  return count;
}
