// 五目ならべの純粋ロジック（DOM非依存）
// 盤面: 13×13（スマホでタップしやすい大きさ優先）。0=空き,1=黒(先手),2=白。手はindex。
export const SIZE = 13;
const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
export const opponent = (p) => (p === 1 ? 2 : 1);
const idx = (r, c) => r * SIZE + c;
const inBoard = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;

export function createState() {
  return { board: Array(SIZE * SIZE).fill(0), turn: 1, lastMove: null, notice: null, moveCount: 0, line: null };
}

function winningLine(board, move, player) {
  const r = Math.floor(move / SIZE), c = move % SIZE;
  for (const [dr, dc] of DIRS) {
    const cells = [move];
    for (const sign of [1, -1]) {
      let nr = r + dr * sign, nc = c + dc * sign;
      while (inBoard(nr, nc) && board[idx(nr, nc)] === player) {
        cells.push(idx(nr, nc));
        nr += dr * sign; nc += dc * sign;
      }
    }
    if (cells.length >= 5) return cells.sort((a, b) => a - b);
  }
  return null;
}

export function status(state) {
  const over = !!state.line || state.moveCount >= SIZE * SIZE;
  return {
    over,
    winner: state.line ? state.board[state.line[0]] : over ? 0 : null,
    scores: null,
    line: state.line,
  };
}

export function legalMoves(state) {
  if (status(state).over) return [];
  const moves = [];
  for (let i = 0; i < state.board.length; i++) if (state.board[i] === 0) moves.push(i);
  return moves;
}

export function applyMove(state, move) {
  if (status(state).over || state.board[move] !== 0) return null;
  const board = state.board.slice();
  board[move] = state.turn;
  const line = winningLine(board, move, state.turn);
  return {
    board,
    turn: line ? state.turn : opponent(state.turn),
    lastMove: move,
    notice: null,
    moveCount: state.moveCount + 1,
    line,
  };
}

// ---- CPU ----
// 候補手: 既存の石の近く（半径2）だけを見る。盤面全体を評価しないことで軽くする。
function candidates(state) {
  if (state.moveCount === 0) return [idx(6, 6)];
  const set = new Set();
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (state.board[idx(r, c)] === 0) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const nr = r + dr, nc = c + dc;
          if (inBoard(nr, nc) && state.board[idx(nr, nc)] === 0) set.add(idx(nr, nc));
        }
      }
    }
  }
  return [...set];
}

// そのマスに player が置いたときの「形の強さ」
// 連続数＋開いた端、に加えて5マス窓（飛び三・飛び四）も見る。
function shapeScore(board, move, player) {
  const r = Math.floor(move / SIZE), c = move % SIZE;
  const opp = opponent(player);
  let total = 0;
  for (const [dr, dc] of DIRS) {
    let count = 1, open = 0;
    for (const sign of [1, -1]) {
      let nr = r + dr * sign, nc = c + dc * sign;
      while (inBoard(nr, nc) && board[idx(nr, nc)] === player) {
        count++; nr += dr * sign; nc += dc * sign;
      }
      if (inBoard(nr, nc) && board[idx(nr, nc)] === 0) open++;
    }
    if (count >= 5) total += 10_000_000;
    else if (count === 4) total += open === 2 ? 1_000_000 : open === 1 ? 120_000 : 0;
    else if (count === 3) total += open === 2 ? 60_000 : open === 1 ? 6_000 : 0;
    else if (count === 2) total += open === 2 ? 2_500 : open === 1 ? 250 : 0;
    else total += open === 2 ? 60 : 10;

    // 5マス窓: 自分の石が多く相手の石がない窓を評価（飛びの形を拾う）
    for (let start = -4; start <= 0; start++) {
      let mine = 0, theirs = 0, valid = true;
      for (let k = 0; k < 5; k++) {
        const nr = r + dr * (start + k), nc = c + dc * (start + k);
        if (!inBoard(nr, nc)) { valid = false; break; }
        const v = board[idx(nr, nc)];
        if (v === player || (nr === r && nc === c)) mine++;
        else if (v === opp) theirs++;
      }
      if (!valid || theirs > 0) continue;
      total += [0, 0, 120, 2_200, 40_000, 10_000_000][mine] || 0;
    }
  }
  // 中央寄りをわずかに優遇
  total += (6 - Math.max(Math.abs(r - 6), Math.abs(c - 6))) * 4;
  return total;
}

export function cpuMove(state, level = 2, rng = Math.random) {
  const moves = candidates(state);
  if (!moves.length || status(state).over) return null;
  const me = state.turn, opp = opponent(me);
  // 弱いは時々ぼんやりする（勝ち手・止め手を見逃すことがある）
  if (level === 1 && rng() < 0.35) return moves[Math.floor(rng() * moves.length)];

  const defenseWeight = level === 1 ? 0.55 : level === 2 ? 0.9 : 0.96;
  const noise = level === 1 ? 4000 : level === 2 ? 350 : 0;
  let best = null, bestScore = -Infinity;
  for (const m of moves) {
    const attack = shapeScore(state.board, m, me);
    const defense = shapeScore(state.board, m, opp);
    let score = attack + defense * defenseWeight + rng() * noise;
    if (level === 3) {
      // 置いた後にできる「次の脅威」（開いた三・四の数）を少し先読みする
      const next = applyMove(state, m);
      if (next && !next.line) {
        let threats = 0;
        for (const nm of candidates(next)) {
          if (shapeScore(next.board, nm, me) >= 60_000) threats++;
        }
        score += Math.min(threats, 3) * 9_000; // ダブルリーチ気味の手を優遇
      }
    }
    if (score > bestScore) { bestScore = score; best = m; }
  }
  return best;
}
