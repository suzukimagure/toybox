// マンカラ（カラハ）の純粋ロジック（DOM非依存）
// pits: 長さ14。0..5=プレイヤー1の穴, 6=プレイヤー1の店,
//       7..12=プレイヤー2の穴, 13=プレイヤー2の店。手は穴のindex。
export const opponent = (p) => (p === 1 ? 2 : 1);
export const storeOf = (p) => (p === 1 ? 6 : 13);
const ownPits = (p) => (p === 1 ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12]);

export function createState() {
  return {
    pits: [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0],
    turn: 1,
    lastMove: null,
    notice: null,
    noticeText: null,
    over: false,
    moveCount: 0,
  };
}

export function legalMoves(state) {
  if (state.over) return [];
  return ownPits(state.turn).filter((i) => state.pits[i] > 0);
}

export function status(state) {
  const scores = [state.pits[6], state.pits[13]];
  return {
    over: state.over,
    winner: !state.over ? null : scores[0] === scores[1] ? 0 : scores[0] > scores[1] ? 1 : 2,
    scores,
    line: null,
  };
}

export function applyMove(state, move) {
  if (state.over || !legalMoves(state).includes(move)) return null;
  const player = state.turn;
  const pits = state.pits.slice();
  let stones = pits[move];
  pits[move] = 0;
  let idx = move;
  while (stones > 0) {
    idx = (idx + 1) % 14;
    if (idx === storeOf(opponent(player))) continue; // 相手の店は飛ばす
    pits[idx]++;
    stones--;
  }
  let notice = null;
  let noticeText = null;
  let extraTurn = idx === storeOf(player);
  if (extraTurn) {
    notice = "extra";
    noticeText = "最後の石が店に入ったので、もう一度打てます";
  } else if (ownPits(player).includes(idx) && pits[idx] === 1) {
    // 自分の空き穴で終わったら、向かいの穴の石を捕獲
    const opposite = 12 - idx;
    if (pits[opposite] > 0) {
      pits[storeOf(player)] += pits[opposite] + 1;
      pits[opposite] = 0;
      pits[idx] = 0;
      notice = "capture";
      noticeText = "向かいの石を捕獲しました";
    }
  }
  // どちらかの穴が全部空になったら終了。残りの石はその側の店へ
  const sideEmpty = (p) => ownPits(p).every((i) => pits[i] === 0);
  let over = false;
  if (sideEmpty(1) || sideEmpty(2)) {
    over = true;
    for (const p of [1, 2]) {
      for (const i of ownPits(p)) {
        pits[storeOf(p)] += pits[i];
        pits[i] = 0;
      }
    }
  }
  return {
    pits,
    turn: over || extraTurn ? player : opponent(player),
    lastMove: move,
    notice,
    noticeText,
    over,
    moveCount: state.moveCount + 1,
  };
}

// ---- CPU（αβ探索）----
function evaluate(state, player) {
  const mine = state.pits[storeOf(player)];
  const theirs = state.pits[storeOf(opponent(player))];
  if (state.over) return (mine - theirs) * 100;
  let mySide = 0, theirSide = 0;
  for (const i of ownPits(player)) mySide += state.pits[i];
  for (const i of ownPits(opponent(player))) theirSide += state.pits[i];
  return (mine - theirs) * 10 + (mySide - theirSide);
}

let nodeBudget = 0;
function search(state, depth, alpha, beta, player) {
  if (depth === 0 || state.over || --nodeBudget < 0) return evaluate(state, player);
  const moves = legalMoves(state);
  if (!moves.length) return evaluate(state, player);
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
  const depth = level === 1 ? 2 : level === 2 ? 5 : 8;
  const player = state.turn;
  let bestScore = -Infinity;
  const scored = moves.map((m) => {
    nodeBudget = level === 3 ? 20000 : 8000;
    const s = search(applyMove(state, m), depth - 1, -Infinity, Infinity, player);
    if (s > bestScore) bestScore = s;
    return { m, s };
  });
  const tolerance = level === 1 ? 14 : level === 2 ? 3 : 0;
  const candidates = scored.filter((x) => x.s >= bestScore - tolerance);
  return candidates[Math.floor(rng() * candidates.length)].m;
}
