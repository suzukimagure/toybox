// 神経衰弱の純粋ロジック（DOM非依存）
// 4×5=20枚、10ペア。同じ数字（A,2..10）の2枚がペア。
// 手は {type:'flip', index} / {type:'resolve'}（外れた2枚を裏返して交代）。
export const COLS = 5;
export const ROWS = 4;
export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10"];
export const opponent = (p) => (p === 1 ? 2 : 1);

export function createState(options = {}) {
  const rng = options.rng || Math.random;
  const deck = [];
  for (let pair = 0; pair < 10; pair++) {
    deck.push({ pair, suit: "♠", red: false });
    deck.push({ pair, suit: "♥", red: true });
  }
  // Fisher–Yates（options.deck を渡すと並びを固定できる＝テスト用）
  if (options.deck) {
    return freshState(options.deck.slice());
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return freshState(deck);
}

function freshState(deck) {
  return {
    deck,
    matched: Array(20).fill(0), // 0=未獲得, 1/2=獲得したプレイヤー
    faceUp: [], // 今めくれている未獲得カードのindex（0〜2枚）
    phase: "first", // first / second / reveal（外れを見せている間）
    turn: 1,
    seen: [], // これまでに表になったカードのindex履歴（CPUの記憶モデル用）
    lastMove: null,
    notice: null,
    noticeText: null,
    moveCount: 0,
  };
}

export function scores(state) {
  let a = 0, b = 0;
  for (const v of state.matched) { if (v === 1) a++; else if (v === 2) b++; }
  return [a / 2, b / 2];
}

export function status(state) {
  const [a, b] = scores(state);
  const over = a + b >= 10;
  return {
    over,
    winner: !over ? null : a === b ? 0 : a > b ? 1 : 2,
    scores: [a, b],
    line: null,
  };
}

export function legalMoves(state) {
  if (status(state).over) return [];
  if (state.phase === "reveal") return [{ type: "resolve" }];
  const moves = [];
  for (let i = 0; i < 20; i++) {
    if (!state.matched[i] && !state.faceUp.includes(i)) moves.push({ type: "flip", index: i });
  }
  return moves;
}

export function applyMove(state, move) {
  if (!move || status(state).over) return null;
  const next = {
    ...state,
    matched: state.matched.slice(),
    faceUp: state.faceUp.slice(),
    seen: state.seen.slice(),
    lastMove: move,
    notice: null,
    noticeText: null,
    moveCount: state.moveCount + 1,
  };
  if (move.type === "resolve") {
    if (state.phase !== "reveal") return null;
    next.faceUp = [];
    next.phase = "first";
    next.turn = opponent(state.turn);
    return next;
  }
  if (move.type !== "flip") return null;
  const i = move.index;
  if (state.phase === "reveal") return null;
  if (!(i >= 0 && i < 20) || state.matched[i] || state.faceUp.includes(i)) return null;
  next.faceUp.push(i);
  next.seen.push(i);
  if (next.faceUp.length === 1) {
    next.phase = "second";
    return next;
  }
  const [a, b] = next.faceUp;
  if (state.deck[a].pair === state.deck[b].pair) {
    next.matched[a] = state.turn;
    next.matched[b] = state.turn;
    next.faceUp = [];
    next.phase = "first"; // 揃えたら連続手番
    next.notice = "pair";
    next.noticeText = `${RANKS[state.deck[a].pair]}のペアを獲得！もう一度めくれます`;
    return next;
  }
  next.phase = "reveal"; // 少し見せてから resolve で裏返す
  return next;
}

// ---- CPU ----
// 記憶モデル：seen 履歴のうち覚えている分だけを使う。
// 弱い=直前に見えた分だけ少し／普通=各カードを確率で覚える／強い=完全記憶。
function remembered(state, level, rng) {
  const memory = new Map(); // index -> pair
  const seen = state.seen;
  seen.forEach((idx, order) => {
    if (state.matched[idx]) return;
    let recall;
    if (level === 3) recall = true;
    else if (level === 2) recall = rng() < 0.55;
    else recall = order >= seen.length - 2 && rng() < 0.5;
    if (recall) memory.set(idx, state.deck[idx].pair);
  });
  return memory;
}

export function cpuMove(state, level = 2, rng = Math.random) {
  if (status(state).over) return null;
  if (state.phase === "reveal") return { type: "resolve" };
  const memory = remembered(state, level, rng);
  const hidden = [];
  for (let i = 0; i < 20; i++) {
    if (!state.matched[i] && !state.faceUp.includes(i)) hidden.push(i);
  }
  if (!hidden.length) return null;
  const pickRandom = (list) => list[Math.floor(rng() * list.length)];

  if (state.phase === "second") {
    const upPair = state.deck[state.faceUp[0]].pair;
    for (const [idx, pair] of memory) {
      if (pair === upPair && hidden.includes(idx)) return { type: "flip", index: idx };
    }
    // 覚えていないカードからめくる（既知の外れを避ける）
    const unknown = hidden.filter((i) => !memory.has(i));
    return { type: "flip", index: pickRandom(unknown.length ? unknown : hidden) };
  }
  // first: 覚えているペアがあれば取る
  const byPair = new Map();
  for (const [idx, pair] of memory) {
    if (!hidden.includes(idx)) continue;
    if (byPair.has(pair)) return { type: "flip", index: byPair.get(pair) };
    byPair.set(pair, idx);
  }
  const unknown = hidden.filter((i) => !memory.has(i));
  return { type: "flip", index: pickRandom(unknown.length ? unknown : hidden) };
}
