// ヨットの純粋ロジック（DOM非依存）
// サイコロ5個を3回まで振り、12カテゴリに1つずつ記録して合計を競う。
// 手は {type:'roll'} / {type:'keep', index} / {type:'reroll', keep:[bool×5]} /
//      {type:'score', category} 。テスト用に roll/reroll へ dice を渡すと出目を固定できる。
export const CATEGORIES = [
  { id: "ones", label: "1の目" },
  { id: "twos", label: "2の目" },
  { id: "threes", label: "3の目" },
  { id: "fours", label: "4の目" },
  { id: "fives", label: "5の目" },
  { id: "sixes", label: "6の目" },
  { id: "fullHouse", label: "フルハウス" },
  { id: "fourDice", label: "フォーダイス" },
  { id: "littleStraight", label: "リトルストレート" },
  { id: "bigStraight", label: "ビッグストレート" },
  { id: "choice", label: "チョイス" },
  { id: "yacht", label: "ヨット" },
];
export const opponent = (p) => (p === 1 ? 2 : 1);

export function createState() {
  return {
    turn: 1,
    phase: "roll", // roll=振る前 / choose=キープ・振り直し・記録を選ぶ
    dice: [1, 2, 3, 4, 5],
    kept: [false, false, false, false, false],
    rollsUsed: 0,
    scores: [Array(12).fill(null), Array(12).fill(null)],
    lastMove: null,
    notice: null,
    noticeText: null,
    moveCount: 0,
  };
}

export function categoryScore(dice, categoryIndex) {
  const counts = Array(7).fill(0);
  for (const d of dice) counts[d]++;
  const sum = dice.reduce((a, b) => a + b, 0);
  const id = CATEGORIES[categoryIndex].id;
  if (categoryIndex < 6) return counts[categoryIndex + 1] * (categoryIndex + 1);
  switch (id) {
    case "fullHouse": {
      // 5個全部同じ（ヨット）もフルハウスとして数える
      const hasThree = counts.some((c) => c === 3);
      const hasTwo = counts.some((c) => c === 2);
      const isYacht = counts.some((c) => c === 5);
      return (hasThree && hasTwo) || isYacht ? sum : 0;
    }
    case "fourDice":
      return counts.some((c) => c >= 4) ? sum : 0;
    case "littleStraight":
      return [1, 2, 3, 4, 5].every((n) => counts[n] === 1) ? 30 : 0;
    case "bigStraight":
      return [2, 3, 4, 5, 6].every((n) => counts[n] === 1) ? 30 : 0;
    case "choice":
      return sum;
    case "yacht":
      return counts.some((c) => c === 5) ? 50 : 0;
    default:
      return 0;
  }
}

export function totals(state) {
  return state.scores.map((row) => row.reduce((a, b) => a + (b ?? 0), 0));
}

export function status(state) {
  const over = state.scores.every((row) => row.every((v) => v !== null));
  const [a, b] = totals(state);
  return {
    over,
    winner: !over ? null : a === b ? 0 : a > b ? 1 : 2,
    scores: [a, b],
    line: null,
  };
}

export function legalMoves(state) {
  if (status(state).over) return [];
  if (state.phase === "roll") return [{ type: "roll" }];
  const moves = [];
  if (state.rollsUsed < 3) moves.push({ type: "reroll" });
  state.scores[state.turn - 1].forEach((v, i) => {
    if (v === null) moves.push({ type: "score", category: i });
  });
  return moves;
}

const rollDie = (rng) => 1 + Math.floor(rng() * 6);

export function applyMove(state, move, rng = Math.random) {
  if (!move || status(state).over) return null;
  const next = {
    ...state,
    dice: state.dice.slice(),
    kept: state.kept.slice(),
    scores: state.scores.map((r) => r.slice()),
    lastMove: move,
    notice: null,
    noticeText: null,
    moveCount: state.moveCount + 1,
  };
  if (move.type === "roll") {
    if (state.phase !== "roll") return null;
    next.dice = move.dice ? move.dice.slice() : Array.from({ length: 5 }, () => rollDie(rng));
    next.kept = [false, false, false, false, false];
    next.rollsUsed = 1;
    next.phase = "choose";
    return next;
  }
  if (move.type === "keep") {
    if (state.phase !== "choose" || state.rollsUsed >= 3) return null;
    if (!(move.index >= 0 && move.index < 5)) return null;
    next.kept[move.index] = !next.kept[move.index];
    return next;
  }
  if (move.type === "reroll") {
    if (state.phase !== "choose" || state.rollsUsed >= 3) return null;
    const keep = move.keep ? move.keep.slice() : state.kept.slice();
    if (keep.length !== 5) return null;
    next.kept = keep;
    next.dice = state.dice.map((d, i) => {
      if (keep[i]) return d;
      return move.dice ? move.dice[i] : rollDie(rng);
    });
    next.rollsUsed = state.rollsUsed + 1;
    return next;
  }
  if (move.type === "score") {
    if (state.phase !== "choose") return null;
    const cat = move.category;
    if (!(cat >= 0 && cat < 12) || state.scores[state.turn - 1][cat] !== null) return null;
    const points = categoryScore(state.dice, cat);
    next.scores[state.turn - 1][cat] = points;
    next.noticeText = `${CATEGORIES[cat].label}に${points}点を記録`;
    next.turn = opponent(state.turn);
    next.phase = "roll";
    next.rollsUsed = 0;
    next.kept = [false, false, false, false, false];
    return next;
  }
  return null;
}

// ---- CPU ----
// カテゴリを温存した場合の期待点（機会費用）。今の点からこれを引いた差が
// 大きい枠ほど使う価値が高い。ヨットやストレートは成立確率が低い分、期待点も低い。
const PAR = [2, 4, 6, 8, 10, 12, 8, 6, 5, 5, 21, 3];

function openCategories(state, player) {
  const list = [];
  state.scores[player - 1].forEach((v, i) => { if (v === null) list.push(i); });
  return list;
}

// 出目を今すぐ記録する場合の最良の価値とカテゴリ
function bestScoreChoice(state, dice) {
  let best = null;
  for (const cat of openCategories(state, state.turn)) {
    const points = categoryScore(dice, cat);
    // 残り枠が少ない終盤は基準の重みを下げ、実点を優先する
    const remaining = openCategories(state, state.turn).length;
    const value = points - PAR[cat] * (remaining <= 3 ? 0.35 : 0.8);
    if (!best || value > best.value) best = { cat, points, value };
  }
  return best;
}

export function cpuMove(state, level = 2, rng = Math.random) {
  if (status(state).over) return null;
  if (state.phase === "roll") return { type: "roll" };

  const scoreNow = bestScoreChoice(state, state.dice);
  // 弱いCPUは早めに妥協して記録しがち
  if (level === 1 && (state.rollsUsed >= 2 || rng() < 0.35)) {
    return { type: "score", category: scoreNow.cat };
  }
  if (state.rollsUsed >= 3) return { type: "score", category: scoreNow.cat };

  // キープの全組み合わせ（32通り）をモンテカルロで評価し、振り直しの期待値を出す
  const samples = level === 1 ? 24 : level === 2 ? 70 : 160;
  let bestKeep = null, bestExpected = -Infinity;
  for (let mask = 0; mask < 32; mask++) {
    const keep = [0, 1, 2, 3, 4].map((i) => Boolean(mask & (1 << i)));
    if (keep.every(Boolean)) continue; // 全部キープなら記録した方がよい
    let total = 0;
    for (let s = 0; s < samples; s++) {
      const dice = state.dice.map((d, i) => (keep[i] ? d : rollDie(rng)));
      total += bestScoreChoice(state, dice).value;
    }
    const expected = total / samples;
    if (expected > bestExpected) { bestExpected = expected; bestKeep = keep; }
  }
  // 振り直しても伸びしろが小さいなら今記録する（残り回数が多いほど粘る）
  const threshold = state.rollsUsed === 1 ? 0.5 : 1.6;
  if (bestExpected <= scoreNow.value + threshold) {
    return { type: "score", category: scoreNow.cat };
  }
  return { type: "reroll", keep: bestKeep };
}
