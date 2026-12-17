// リバーシの純粋ロジック（DOM非依存・Nodeでテスト可能）
// 盤面: 長さ64の配列。0=空き, 1=黒(先手), 2=白(後手)。手はマスのindex(0..63)。
export const SIZE = 8;
const DIRS = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
export const opponent = (p) => (p === 1 ? 2 : 1);

export function createState() {
  const board = Array(64).fill(0);
  board[27] = 2; board[28] = 1; board[35] = 1; board[36] = 2;
  return { board, turn: 1, lastMove: null, notice: null, moveCount: 0 };
}

function flipsFor(board, idx, player) {
  if (board[idx] !== 0) return [];
  const r = Math.floor(idx / SIZE), c = idx % SIZE;
  const opp = opponent(player);
  const flips = [];
  for (const [dr, dc] of DIRS) {
    const line = [];
    let nr = r + dr, nc = c + dc;
    while (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr * SIZE + nc] === opp) {
      line.push(nr * SIZE + nc);
      nr += dr; nc += dc;
    }
    if (line.length && nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr * SIZE + nc] === player) {
      flips.push(...line);
    }
  }
  return flips;
}

function legalMovesFor(board, player) {
  const moves = [];
  for (let i = 0; i < 64; i++) {
    if (board[i] === 0 && flipsFor(board, i, player).length) moves.push(i);
  }
  return moves;
}
export function legalMoves(state, player = state.turn) {
  return legalMovesFor(state.board, player);
}

export function counts(state) {
  let black = 0, white = 0;
  for (const v of state.board) { if (v === 1) black++; else if (v === 2) white++; }
  return [black, white];
}

export function status(state) {
  const [black, white] = counts(state);
  const over = legalMoves(state, 1).length === 0 && legalMoves(state, 2).length === 0;
  return {
    over,
    winner: !over ? null : black === white ? 0 : black > white ? 1 : 2,
    scores: [black, white],
    line: null,
  };
}

// 手を適用して新しい状態を返す。不正な手は null。
// 相手に合法手がない場合は自動でパス扱いにし、notice に入れる。
export function applyMove(state, move) {
  const player = state.turn;
  const flips = flipsFor(state.board, move, player);
  if (!flips.length) return null; // 終局後も合法手がないのでここで弾かれる
  const board = state.board.slice();
  board[move] = player;
  for (const i of flips) board[i] = player;
  const next = { board, turn: opponent(player), lastMove: move, notice: null, moveCount: state.moveCount + 1 };
  if (legalMovesFor(board, next.turn).length === 0 && legalMovesFor(board, player).length > 0) {
    next.turn = player;
    next.notice = "pass"; // 相手はパス、同じプレイヤーが続けて打つ
  }
  return next;
}

// ---- CPU ----
const WEIGHTS = [
  120,-20, 20,  5,  5, 20,-20,120,
  -20,-40, -5, -5, -5, -5,-40,-20,
   20, -5, 15,  3,  3, 15, -5, 20,
    5, -5,  3,  3,  3,  3, -5,  5,
    5, -5,  3,  3,  3,  3, -5,  5,
   20, -5, 15,  3,  3, 15, -5, 20,
  -20,-40, -5, -5, -5, -5,-40,-20,
  120,-20, 20,  5,  5, 20,-20,120,
];
const CORNERS = [0, 7, 56, 63];

function evaluate(state, player) {
  const opp = opponent(player);
  let mine = 0, theirs = 0, score = 0;
  for (let i = 0; i < 64; i++) {
    const v = state.board[i];
    if (v === player) { mine++; score += WEIGHTS[i]; }
    else if (v === opp) { theirs++; score -= WEIGHTS[i]; }
  }
  const empties = 64 - mine - theirs;
  const myMoves = legalMovesFor(state.board, player).length;
  const oppMoves = legalMovesFor(state.board, opp).length;
  if (myMoves === 0 && oppMoves === 0) return (mine - theirs) * 1000;
  // 着手可能数（機動力）
  score += (myMoves - oppMoves) * 8;
  // 角の占有は別格に評価する
  for (const corner of CORNERS) {
    if (state.board[corner] === player) score += 350;
    else if (state.board[corner] === opp) score -= 350;
  }
  // 角を取ったら、その隣のマイナス評価は無効化する
  for (const corner of CORNERS) {
    if (state.board[corner] === 0) continue;
    const owner = state.board[corner];
    const r = Math.floor(corner / SIZE), c = corner % SIZE;
    for (const [dr, dc] of DIRS) {
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE) continue;
      const i = nr * SIZE + nc;
      if (state.board[i] === owner) score += (owner === player ? 1 : -1) * -WEIGHTS[i];
    }
  }
  // 終盤は石数も効かせる
  if (empties <= 12) score += (mine - theirs) * 12;
  return score;
}

let nodeBudget = 0;
function search(state, depth, alpha, beta, player) {
  if (depth === 0 || --nodeBudget < 0) return evaluate(state, player);
  const moves = legalMoves(state, state.turn);
  if (moves.length === 0) {
    if (legalMoves(state, opponent(state.turn)).length === 0) return evaluate(state, player);
    // パス
    return search({ ...state, turn: opponent(state.turn) }, depth - 1, alpha, beta, player);
  }
  // 角・高評価マスから読むと枝刈りが効く
  moves.sort((a, b) => WEIGHTS[b] - WEIGHTS[a]);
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

// level: 1=弱い 2=普通 3=強い。合法手がない場合は null。
export function cpuMove(state, level = 2, rng = Math.random) {
  const moves = legalMoves(state, state.turn);
  if (!moves.length) return null;
  const player = state.turn;
  if (level === 1 && rng() < 0.45) return moves[Math.floor(rng() * moves.length)];
  const empties = state.board.filter((v) => v === 0).length;
  const depth = level === 1 ? 1 : level === 2 ? 3 : empties <= 10 ? empties : 5;
  let bestScore = -Infinity;
  // 良さそうな手から読み、予算は手ごとにリセットする（後半の手だけ評価が粗くなるのを防ぐ）
  const ordered = moves.slice().sort((a, b) => WEIGHTS[b] - WEIGHTS[a]);
  const scored = ordered.map((m) => {
    nodeBudget = level === 3 ? 30000 : 15000; // 端末負荷の上限
    const s = search(applyMove(state, m), depth - 1, -Infinity, Infinity, player);
    if (s > bestScore) bestScore = s;
    return { m, s };
  });
  // 普通以下は「ほぼ最善」の中から少し揺らす
  const tolerance = level === 1 ? 60 : level === 2 ? 12 : 0;
  const candidates = scored.filter((x) => x.s >= bestScore - tolerance);
  if (level === 3) {
    // 同点なら位置評価の高い手（角など）を優先
    candidates.sort((a, b) => WEIGHTS[b.m] - WEIGHTS[a.m]);
    return candidates[0].m;
  }
  return candidates[Math.floor(rng() * candidates.length)].m;
}
