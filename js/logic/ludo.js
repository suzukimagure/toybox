// ルドーの純粋ロジック（DOM非依存）
// 2〜4人、各色コマ4個。コマの位置 progress:
//   -1=スタート地点（基地） / 0..50=周回路（0が自分のスタートマス）
//   51..55=ホームストレッチ / 56=ゴール（ぴったりの目が必要）
// 手は {type:'roll'}（テスト用に value 指定可）/ {type:'piece', index} /
// {type:'deploy', index}（フィールド上に自分のコマが1つもないとき、振る前に基地から出す）。
// 同色2個で壁になるブロックルールは省略（遊び方に明記）。
export const TRACK = 52;
export const GOAL = 56;
export const START_OFFSET = [0, 13, 26, 39]; // プレイヤーごとの周回路上の開始位置
export const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]); // スタートマス＋星マス
export const COLORS = ["赤", "緑", "黄", "青"];

// 周回路52マスの盤面座標 [row, col]（15×15グリッド）
export const TRACK_COORDS = [
  [6,1],[6,2],[6,3],[6,4],[6,5],
  [5,6],[4,6],[3,6],[2,6],[1,6],[0,6],
  [0,7],
  [0,8],[1,8],[2,8],[3,8],[4,8],[5,8],
  [6,9],[6,10],[6,11],[6,12],[6,13],[6,14],
  [7,14],
  [8,14],[8,13],[8,12],[8,11],[8,10],[8,9],
  [9,8],[10,8],[11,8],[12,8],[13,8],[14,8],
  [14,7],
  [14,6],[13,6],[12,6],[11,6],[10,6],[9,6],
  [8,5],[8,4],[8,3],[8,2],[8,1],[8,0],
  [7,0],
  [6,0],
];
// ホームストレッチ（progress 51..55）とゴール表示位置
const HOME_COORDS = [
  [[7,1],[7,2],[7,3],[7,4],[7,5]],
  [[1,7],[2,7],[3,7],[4,7],[5,7]],
  [[7,13],[7,12],[7,11],[7,10],[7,9]],
  [[13,7],[12,7],[11,7],[10,7],[9,7]],
];
const GOAL_COORDS = [[7,6],[6,7],[7,8],[8,7]];
const BASE_COORDS = [
  [[1,1],[1,4],[4,1],[4,4]],
  [[1,10],[1,13],[4,10],[4,13]],
  [[10,10],[10,13],[13,10],[13,13]],
  [[10,1],[10,4],[13,1],[13,4]],
];

export function pieceCoord(player, progress, pieceIndex) {
  if (progress < 0) return BASE_COORDS[player - 1][pieceIndex];
  if (progress >= GOAL) return GOAL_COORDS[player - 1];
  if (progress >= 51) return HOME_COORDS[player - 1][progress - 51];
  return TRACK_COORDS[absoluteIndex(player, progress)];
}

export function absoluteIndex(player, progress) {
  return (START_OFFSET[player - 1] + progress) % TRACK;
}

export function createState(options = {}) {
  const players = Math.min(4, Math.max(2, options.players || 4));
  return {
    players,
    pieces: Array.from({ length: players }, () => [-1, -1, -1, -1]),
    turn: 1,
    phase: "roll", // roll=サイコロを振る / move=コマを選ぶ
    dice: null,
    consecutiveSixes: 0,
    winner: null,
    lastMove: null,
    notice: null,
    noticeText: null,
    moveCount: 0,
  };
}

const nextPlayer = (state, p) => (p % state.players) + 1;

export function movablePieces(state, player = state.turn, dice = state.dice) {
  if (dice == null || state.winner) return [];
  const list = [];
  state.pieces[player - 1].forEach((progress, i) => {
    if (progress >= GOAL) return;
    if (progress < 0) {
      if (dice === 6) list.push(i);
    } else if (progress + dice <= GOAL) {
      list.push(i);
    }
  });
  return list;
}

export function status(state) {
  return {
    over: state.winner !== null,
    winner: state.winner,
    scores: state.pieces.map((row) => row.filter((p) => p >= GOAL).length),
    line: null,
  };
}

// 振る前に基地から出せるコマ（フィールド上に自分のコマが1つもないときだけ）
export function deployablePieces(state, player = state.turn) {
  if (state.winner || state.phase !== "roll") return [];
  const row = state.pieces[player - 1];
  if (row.some((p) => p >= 0 && p < GOAL)) return [];
  return row.map((p, i) => (p < 0 ? i : -1)).filter((i) => i >= 0);
}

export function legalMoves(state) {
  if (state.winner) return [];
  if (state.phase === "roll") {
    return [
      ...deployablePieces(state).map((index) => ({ type: "deploy", index })),
      { type: "roll" },
    ];
  }
  return movablePieces(state).map((index) => ({ type: "piece", index }));
}

function clone(state) {
  return {
    ...state,
    pieces: state.pieces.map((row) => row.slice()),
    notice: null,
    noticeText: null,
    moveCount: state.moveCount + 1,
  };
}

export function applyMove(state, move, rng = Math.random) {
  if (!move || state.winner) return null;
  if (move.type === "deploy") {
    if (!deployablePieces(state).includes(move.index)) return null;
    const next = clone(state);
    next.lastMove = move;
    next.pieces[state.turn - 1][move.index] = 0; // スタートマスへ（安全マスなので捕獲なし）
    next.notice = "deploy";
    next.noticeText = "コマを出しました。サイコロを振ってください";
    next.phase = "roll";
    return next;
  }
  if (move.type === "roll") {
    if (state.phase !== "roll") return null;
    const value = move.value ?? (1 + Math.floor(rng() * 6));
    if (!(value >= 1 && value <= 6)) return null;
    const next = clone(state);
    next.dice = value;
    next.lastMove = move;
    next.consecutiveSixes = value === 6 ? state.consecutiveSixes + 1 : 0;
    if (next.consecutiveSixes >= 3) {
      // 6が3回連続したらそのターンは無効
      next.notice = "threeSixes";
      next.noticeText = "6が3回連続！このターンは無効です";
      next.consecutiveSixes = 0;
      next.turn = nextPlayer(state, state.turn);
      next.phase = "roll";
      return next;
    }
    const movable = movablePieces(next, next.turn, value);
    if (!movable.length) {
      next.notice = "noMove";
      next.noticeText = value === 6
        ? "動かせるコマがありません。6なのでもう一度振れます"
        : "動かせるコマがありません";
      if (value !== 6) {
        next.turn = nextPlayer(state, state.turn);
        next.consecutiveSixes = 0;
      }
      next.phase = "roll";
      return next;
    }
    next.phase = "move";
    return next;
  }
  if (move.type !== "piece" || state.phase !== "move") return null;
  if (!movablePieces(state).includes(move.index)) return null;
  const player = state.turn;
  const next = clone(state);
  next.lastMove = move;
  const from = next.pieces[player - 1][move.index];
  const to = from < 0 ? 0 : from + state.dice;
  next.pieces[player - 1][move.index] = to;

  // 捕獲：周回路上で相手コマと同じマスに止まったら相手を基地へ（安全マスでは取れない）
  let captured = 0;
  if (to <= 50) {
    const abs = absoluteIndex(player, to);
    if (!SAFE.has(abs)) {
      for (let p = 1; p <= state.players; p++) {
        if (p === player) continue;
        next.pieces[p - 1].forEach((progress, i) => {
          if (progress >= 0 && progress <= 50 && absoluteIndex(p, progress) === abs) {
            next.pieces[p - 1][i] = -1;
            captured++;
          }
        });
      }
    }
  }
  if (captured > 0) {
    next.notice = "capture";
    next.noticeText = `相手のコマを${captured}個、振り出しに戻しました`;
  }
  if (to >= GOAL) {
    next.notice = "goal";
    next.noticeText = "コマがゴールしました";
  }
  if (next.pieces[player - 1].every((p) => p >= GOAL)) {
    next.winner = player;
    next.phase = "roll";
    return next;
  }
  if (state.dice === 6) {
    next.phase = "roll"; // 6は追加ターン
    if (!next.noticeText) next.noticeText = "6が出たので、もう一度振れます";
  } else {
    next.turn = nextPlayer(state, player);
    next.consecutiveSixes = 0;
    next.phase = "roll";
  }
  return next;
}

// ---- CPU ----
// そのコマを動かした後の局面をヒューリスティックで評価する
function evaluateMove(state, player, pieceIndex) {
  const from = state.pieces[player - 1][pieceIndex];
  const to = from < 0 ? 0 : from + state.dice;
  let score = to; // 進んでいるコマほど少し優先
  if (from < 0) score += 26; // 基地から出す
  if (to >= GOAL) score += 60; // ゴール
  else if (to >= 51) score += 22; // ホームストレッチ入り（安全圏）
  if (to <= 50) {
    const abs = absoluteIndex(player, to);
    if (SAFE.has(abs)) score += 18;
    // 捕獲できるなら大きい
    for (let p = 1; p <= state.players; p++) {
      if (p === player) continue;
      for (const progress of state.pieces[p - 1]) {
        if (progress >= 0 && progress <= 50 && absoluteIndex(p, progress) === abs && !SAFE.has(abs)) {
          score += 55 + progress * 0.5; // 進んだ相手ほど取りたい
        }
      }
    }
    // 止まった先が相手の射程（後ろ1〜6マス）なら危険
    if (!SAFE.has(abs)) {
      for (let p = 1; p <= state.players; p++) {
        if (p === player) continue;
        for (const progress of state.pieces[p - 1]) {
          if (progress < 0 || progress > 50) continue;
          const dist = (abs - absoluteIndex(p, progress) + TRACK) % TRACK;
          if (dist >= 1 && dist <= 6) score -= 24;
        }
      }
    }
  }
  // 今いる場所が危険なら逃げる価値がある
  if (from >= 0 && from <= 50) {
    const absFrom = absoluteIndex(player, from);
    if (!SAFE.has(absFrom)) {
      for (let p = 1; p <= state.players; p++) {
        if (p === player) continue;
        for (const progress of state.pieces[p - 1]) {
          if (progress < 0 || progress > 50) continue;
          const dist = (absFrom - absoluteIndex(p, progress) + TRACK) % TRACK;
          if (dist >= 1 && dist <= 6) score += 16;
        }
      }
    }
  }
  return score;
}

export function cpuMove(state, level = 2, rng = Math.random) {
  if (state.winner) return null;
  if (state.phase === "roll") {
    const deployable = deployablePieces(state);
    if (deployable.length) return { type: "deploy", index: deployable[0] };
    return { type: "roll" };
  }
  const movable = movablePieces(state);
  if (!movable.length) return null;
  if (level === 1 && rng() < 0.55) {
    return { type: "piece", index: movable[Math.floor(rng() * movable.length)] };
  }
  let best = null, bestScore = -Infinity;
  for (const index of movable) {
    // 普通は評価に揺らぎを入れて、強いはほぼ最善手
    const noise = level === 1 ? rng() * 30 : level === 2 ? rng() * 10 : rng() * 1.5;
    const score = evaluateMove(state, state.turn, index) + noise;
    if (score > bestScore) { bestScore = score; best = index; }
  }
  return { type: "piece", index: best };
}
