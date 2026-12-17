// コネクトフォーの純粋ロジック（DOM非依存）
// 盤面: 7列×6行、index = row*7+col（row0が最上段）。手は列番号(0..6)。
export const COLS = 7;
export const ROWS = 6;
export const opponent = (p) => (p === 1 ? 2 : 1);
const idx = (r, c) => r * COLS + c;

export function createState() {
  return { board: Array(COLS * ROWS).fill(0), turn: 1, lastMove: null, notice: null, moveCount: 0, line: null };
}

export function dropRow(board, col) {
  for (let r = ROWS - 1; r >= 0; r--) if (board[idx(r, col)] === 0) return r;
  return -1;
}

export function legalMoves(state) {
  if (status(state).over) return [];
  const moves = [];
  for (let c = 0; c < COLS; c++) if (dropRow(state.board, c) >= 0) moves.push(c);
  return moves;
}

function winningLine(board, row, col, player) {
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
    const cells = [idx(row, col)];
    for (const sign of [1, -1]) {
      let nr = row + dr * sign, nc = col + dc * sign;
      while (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && board[idx(nr, nc)] === player) {
        cells.push(idx(nr, nc));
        nr += dr * sign; nc += dc * sign;
      }
    }
    if (cells.length >= 4) return cells.sort((a, b) => a - b);
  }
  return null;
}

export function status(state) {
  const over = !!state.line || state.moveCount >= COLS * ROWS;
  return {
    over,
    winner: state.line ? state.board[state.line[0]] : over ? 0 : null,
    scores: null,
    line: state.line,
  };
}

export function applyMove(state, col) {
  if (status(state).over || col < 0 || col >= COLS) return null;
  const row = dropRow(state.board, col);
  if (row < 0) return null; // 満列
  const board = state.board.slice();
  board[idx(row, col)] = state.turn;
  const line = winningLine(board, row, col, state.turn);
  return {
    board,
    turn: line ? state.turn : opponent(state.turn),
    lastMove: idx(row, col),
    notice: null,
    moveCount: state.moveCount + 1,
    line,
  };
}

// ---- CPU ----
const WINDOWS = (() => {
  const windows = [];
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c <= COLS - 4; c++) windows.push([0, 1, 2, 3].map((k) => idx(r, c + k)));
  for (let c = 0; c < COLS; c++)
    for (let r = 0; r <= ROWS - 4; r++) windows.push([0, 1, 2, 3].map((k) => idx(r + k, c)));
  for (let r = 0; r <= ROWS - 4; r++)
    for (let c = 0; c <= COLS - 4; c++) {
      windows.push([0, 1, 2, 3].map((k) => idx(r + k, c + k)));
      windows.push([0, 1, 2, 3].map((k) => idx(r + 3 - k, c + k)));
    }
  return windows;
})();

function evaluate(state, player) {
  const opp = opponent(player);
  const st = status(state);
  if (st.over) return st.winner === player ? 1_000_000 : st.winner === 0 ? 0 : -1_000_000;
  let score = 0;
  // 中央列の石を優遇
  for (let r = 0; r < ROWS; r++) {
    const v = state.board[idx(r, 3)];
    if (v === player) score += 14;
    else if (v === opp) score -= 14;
  }
  for (const w of WINDOWS) {
    let mine = 0, theirs = 0, empty = 0;
    for (const i of w) {
      const v = state.board[i];
      if (v === player) mine++;
      else if (v === opp) theirs++;
      else empty++;
    }
    if (mine && theirs) continue;
    if (mine === 3 && empty === 1) score += 120;
    else if (mine === 2 && empty === 2) score += 18;
    else if (theirs === 3 && empty === 1) score -= 110;
    else if (theirs === 2 && empty === 2) score -= 16;
  }
  return score;
}

const ORDER = [3, 2, 4, 1, 5, 0, 6]; // 中央から読むと枝刈りが効く
let nodeBudget = 0;
function search(state, depth, alpha, beta, player) {
  if (depth === 0 || status(state).over || --nodeBudget < 0) return evaluate(state, player);
  const moves = ORDER.filter((c) => dropRow(state.board, c) >= 0);
  if (state.turn === player) {
    let best = -Infinity;
    for (const m of moves) {
      best = Math.max(best, search(applyMove(state, m), depth - 1, alpha, beta, player));
      alpha = Math.max(alpha, best);
      if (alpha >= beta) break;
    }
    return best;
  }
  let best = Infinity;
  for (const m of moves) {
    best = Math.min(best, search(applyMove(state, m), depth - 1, alpha, beta, player));
    beta = Math.min(beta, best);
    if (alpha >= beta) break;
  }
  return best;
}

export function cpuMove(state, level = 2, rng = Math.random) {
  const moves = legalMoves(state);
  if (!moves.length) return null;
  if (level === 1 && rng() < 0.4) return moves[Math.floor(rng() * moves.length)];
  const depth = level === 1 ? 2 : level === 2 ? 4 : 7;
  const player = state.turn;
  let bestScore = -Infinity;
  const ordered = ORDER.filter((c) => moves.includes(c));
  const scored = ordered.map((m) => {
    nodeBudget = level === 3 ? 50000 : 25000; // 手ごとにリセット
    const s = search(applyMove(state, m), depth - 1, -Infinity, Infinity, player);
    if (s > bestScore) bestScore = s;
    return { m, s };
  });
  const tolerance = level === 1 ? 60 : level === 2 ? 8 : 0;
  const candidates = scored.filter((x) => x.s >= bestScore - tolerance);
  if (level === 3) return candidates[0].m; // ORDER順（中央優先）で同点処理
  return candidates[Math.floor(rng() * candidates.length)].m;
}
