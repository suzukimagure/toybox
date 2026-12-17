// あそび箱 UIシェル（ハブ／モード選択／対局画面）
// ゲームのルールは js/logic/ 側に分離してあり、ここは表示と進行だけを担当する。
import { GAMES } from "./games.js";

const app = document.getElementById("app");
const RECORD_KEY = "asobibako-records-v1";
const LEVEL_NAMES = { 1: "弱い", 2: "普通", 3: "強い" };

let screen = "hub"; // hub | mode | game
let current = null; // 選択中のゲーム定義
// mode: {type:'cpu', level, human} | {type:'2p'} |
//       {type:'multi', level, humans:[bool,...]}（ルドー用。humans[i]=プレイヤーi+1が人間か）
let mode = null;
let state = null;
let history = []; // [{state, mover, checkpoint}] 待った用スナップショット
let cpuTimer = 0;
let thinking = false;
let resultRecorded = false;
let humanFirst = true;
// ルドーのモード選択の状態
let ludoTotal = 4; // 参加人数
let ludoHumans = 2; // 同端末対戦の人間人数
let ludoFillCpu = true; // 残り枠をCPUで埋めるか
let ludoLevel = 2;

// ---------- 共通 ----------
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

function loadRecords() {
  try { return JSON.parse(localStorage.getItem(RECORD_KEY)) || {}; }
  catch { return {}; }
}
function saveRecord(gameId, result) {
  const records = loadRecords();
  const r = records[gameId] || { win: 0, loss: 0, draw: 0 };
  r[result]++;
  records[gameId] = r;
  try { localStorage.setItem(RECORD_KEY, JSON.stringify(records)); } catch {}
}

function isHuman(p) {
  if (!mode) return true;
  if (mode.type === "cpu") return p === mode.human;
  if (mode.type === "multi") return Boolean(mode.humans[p - 1]);
  return true; // 2p
}
function playerName(p) {
  if (mode?.type === "cpu") return p === mode.human ? "あなた" : "CPU";
  if (mode?.type === "multi") {
    const humanCount = mode.humans.filter(Boolean).length;
    if (isHuman(p)) return humanCount === 1 ? "あなた" : `プレイヤー${p}`;
    return `CPU${p}`;
  }
  return `プレイヤー${p}`;
}
// ---------- アニメーション（演出） ----------
// 全描画方式のため、直前の手で「何が起きたか」を fx に記録し、描画時に
// クラス付与＋タイマーで演出する。状態遷移は即時で演出は見た目だけ。
// 再描画されても経過時間ぶん animation-delay をマイナスにして続きから
// 見せるので巻き戻らない。タイマーは描画のたびに張り直し、離脱で止まる。
const reducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
let fx = null; // {type, start, dur, over?, ...ゲームごとの差分}
let fxTimers = [];
let lastScreen = null; // 画面遷移アニメーション用
const fxElapsed = () => (fx ? performance.now() - fx.start : Infinity);
const fxOn = (type) => Boolean(fx) && fx.type === type && fxElapsed() < fx.dur;
function clearFxTimers() { fxTimers.forEach(clearTimeout); fxTimers = []; }
function fxTimer(ms, fn) { if (ms >= 0) fxTimers.push(setTimeout(fn, ms)); }
// 要素のアニメーション開始を「演出開始から baseMs 後」に合わせる
function fxDelay(node, baseMs = 0) {
  node.style.animationDelay = `${Math.round(baseMs - fxElapsed())}ms`;
  return node;
}
const screenInClass = () => (lastScreen !== screen ? " screen-in" : "");

// 前回状態と今回状態の差分から演出内容を決める（待った・最初からは通らない）
function computeFx(prev, move, next) {
  if (reducedMotion()) return null;
  const id = current.id;
  let f = null;
  if (id === "reversi" && typeof move === "number") {
    const flips = [];
    next.board.forEach((v, i) => { if (prev.board[i] && prev.board[i] !== v) flips.push(i); });
    const dist = (i) => Math.max(Math.abs((i % 8) - (move % 8)),
      Math.abs(Math.floor(i / 8) - Math.floor(move / 8)));
    flips.sort((a, b) => dist(a) - dist(b)); // 置いた石から波状に裏返す
    f = { type: "reversi", placed: move, flips, dur: 320 + flips.length * 55 };
  } else if (id === "gomoku" && typeof move === "number") {
    const line = current.logic.status(next).line || [];
    f = { type: "gomoku", placed: move, line, dur: line.length ? 560 + line.length * 100 : 320 };
  } else if (id === "connect4" && typeof move === "number") {
    const placed = next.lastMove, row = Math.floor(placed / 7);
    const line = current.logic.status(next).line || [];
    f = { type: "connect4", placed, row, line,
      dur: Math.max(260 + row * 75, line.length ? 820 : 0) };
  } else if (id === "dots" && move && move.o) {
    const boxes = [];
    next.boxes.forEach((v, i) => { if (v && !prev.boxes[i]) boxes.push(i); });
    f = { type: "dots", edge: move, boxes, dur: boxes.length ? 560 : 360 };
  } else if (id === "ludo" && move?.type === "roll") {
    f = { type: "dice", game: "ludo", values: [next.dice], indices: [0], dur: 480 };
  } else if (id === "ludo" && move?.type === "piece") {
    const player = prev.turn, index = move.index;
    const from = prev.pieces[player - 1][index];
    const to = next.pieces[player - 1][index];
    const path = from < 0 ? [0]
      : Array.from({ length: to - from }, (_, k) => from + 1 + k);
    const captured = [];
    prev.pieces.forEach((row, p) => row.forEach((prog, i) => {
      if (p + 1 !== player && prog >= 0 && next.pieces[p][i] === -1) {
        captured.push({ player: p + 1, index: i, progress: prog });
      }
    }));
    f = { type: "ludo-move", player, index, path, captured,
      stepMs: 150, dur: path.length * 150 + 220 };
  } else if (id === "mancala" && typeof move === "number") {
    // 石を配る順序と途中経過を再現する（捕獲・終了処理は最後にまとめて反映）
    const oppStore = current.logic.storeOf(prev.turn === 1 ? 2 : 1);
    const pits = prev.pits.slice();
    let stones = pits[move];
    pits[move] = 0;
    const seq = [move], snaps = [pits.slice()];
    let idx = move;
    while (stones > 0) {
      idx = (idx + 1) % 14;
      if (idx === oppStore) continue; // 相手の店は飛ばす
      pits[idx]++;
      stones--;
      seq.push(idx);
      snaps.push(pits.slice());
    }
    snaps[snaps.length - 1] = next.pits.slice();
    const stepMs = Math.min(120, Math.max(55, 950 / seq.length));
    f = { type: "mancala", seq, snaps, stepMs, dur: seq.length * stepMs + 140 };
  } else if (id === "yacht" && (move?.type === "roll" || move?.type === "reroll")) {
    const indices = next.dice.map((_, i) => i).filter((i) => !next.kept[i]);
    f = { type: "dice", game: "yacht", values: next.dice.slice(), indices, dur: 520 };
  } else if (id === "yacht" && move?.type === "score") {
    f = { type: "yacht-score", player: prev.turn, category: move.category, dur: 440 };
  } else if (id === "memory" && move?.type === "flip") {
    const pair = [];
    next.matched.forEach((v, i) => { if (v && !prev.matched[i]) pair.push(i); });
    f = pair.length
      ? { type: "memory-pair", pair, index: move.index, dur: 560 }
      : { type: "memory-flip", index: move.index, dur: 340 };
  } else if (id === "memory" && move?.type === "resolve") {
    f = { type: "memory-back", indices: prev.faceUp.slice(), dur: 340 };
  }
  if (f && current.logic.status(next).over) {
    f.over = true; // 結果ポップ＋紙吹雪ぶん長く取る
    f.dur = Math.max(f.dur, 1500);
  }
  if (f) f.start = performance.now();
  return f;
}

// 描画後にタイマー系演出を張る（再描画時は経過時間から残り分だけ）
function armFx() {
  if (!fx || screen !== "game") return;
  const my = fx, elapsed = fxElapsed();
  if (elapsed >= my.dur) { fx = null; return; }
  // 終了時に最終状態で描き直す（捕獲コマの帰還・ハイライト消去・目の確定）
  fxTimer(my.dur - elapsed + 30, () => {
    if (fx === my) { fx = null; renderGame(); }
  });
  if (my.type === "dice") {
    const tick = () => {
      if (fx !== my) return;
      const done = fxElapsed() >= my.dur - 60;
      app.querySelectorAll("[data-fx-die]").forEach((node) => {
        const i = Number(node.dataset.fxDie);
        node.textContent = DICE_FACES[done ? my.values[i] : 1 + Math.floor(Math.random() * 6)];
      });
      if (!done) fxTimer(70, tick);
    };
    fxTimer(60, tick);
  } else if (my.type === "ludo-move") {
    for (let k = 1; k < my.path.length; k++) {
      const at = k * my.stepMs - elapsed;
      if (at > 0) fxTimer(at, () => { if (fx === my) renderGame(); });
    }
  } else if (my.type === "mancala") {
    for (let k = 1; k < my.seq.length; k++) {
      const at = k * my.stepMs - elapsed;
      if (at > 0) fxTimer(at, () => { if (fx === my) paintMancalaFx(k); });
    }
  }
}

// マンカラ：再描画せず、数字とハイライトだけを段階更新する
function paintMancalaFx(step) {
  if (!fxOn("mancala")) return;
  const snap = fx.snaps[Math.min(step, fx.snaps.length - 1)];
  app.querySelectorAll("[data-pit]").forEach((node) => {
    const idx = Number(node.dataset.pit);
    node.classList.toggle("fx-sow", fx.seq[step] === idx);
    const count = node.querySelector(".pit-count, .store-count");
    if (count) count.textContent = String(snap[idx]);
    const stones = node.querySelector(".pit-stones");
    if (stones) {
      stones.innerHTML = "";
      const n = Math.min(snap[idx], 8);
      for (let i = 0; i < n; i++) stones.append(el("span", "seed"));
    }
  });
}

const playerCount = () => state?.players || 2;
const isCpuTurn = () =>
  state && !isHuman(state.turn) && !current.logic.status(state).over;
// 勝敗記録は「人間1人 vs CPU」のときだけ付ける
const recordTarget = () => {
  if (mode?.type === "cpu") return mode.human;
  if (mode?.type === "multi" && mode.humans.filter(Boolean).length === 1) {
    return mode.humans.indexOf(true) + 1;
  }
  return null;
};

// ---------- ハブ ----------
function renderHub() {
  screen = "hub";
  cancelCpu();
  clearFxTimers();
  fx = null;
  app.innerHTML = "";
  const wrap = el("div", "hub" + screenInClass());
  const header = el("header", "hub-header");
  header.append(el("h1", null, "あそび箱"), el("p", "subtitle", "軽くて、オフラインでも遊べるボードゲーム集"));
  wrap.append(header);

  const records = loadRecords();
  const list = el("div", "game-list");
  for (const game of GAMES) {
    const card = el("button", "game-card");
    card.type = "button";
    card.style.setProperty("--accent", game.accent);
    const mini = el("span", `mini mini-${game.id}`);
    mini.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 6; i++) mini.append(el("span"));
    const body = el("span", "card-body");
    body.append(el("span", "card-title", game.title), el("span", "card-desc", game.desc));
    const r = records[game.id];
    if (r && r.win + r.loss + r.draw > 0) {
      body.append(el("span", "card-record", `CPU戦 ${r.win}勝 ${r.loss}敗 ${r.draw}分`));
    }
    card.append(mini, body, el("span", "card-arrow", "›"));
    card.addEventListener("click", () => { current = game; renderMode(); });
    list.append(card);
  }
  wrap.append(list);
  app.append(wrap);
  lastScreen = screen;
}

// ---------- モード選択 ----------
function renderMode() {
  screen = "mode";
  clearFxTimers();
  fx = null;
  app.innerHTML = "";
  const wrap = el("div", "panel" + screenInClass());
  const back = el("button", "ghost-btn", "← ゲーム一覧");
  back.addEventListener("click", renderHub);
  const title = el("h2", "screen-title", current.title);
  title.style.color = current.accent;
  wrap.append(back, title, el("p", "howto", current.howto));

  if (current.modeKind === "ludo") {
    renderLudoMode(wrap);
    app.append(wrap);
    lastScreen = screen;
    return;
  }

  wrap.append(el("h3", "section-label", "CPUと対戦"));
  const cpuRow = el("div", "btn-row");
  for (const level of [1, 2, 3]) {
    const b = el("button", "choice-btn", LEVEL_NAMES[level]);
    b.addEventListener("click", () => startGame({ type: "cpu", level, human: humanFirst ? 1 : 2 }));
    cpuRow.append(b);
  }
  wrap.append(cpuRow);

  const orderRow = el("div", "btn-row order-row");
  for (const [label, value] of [["あなたが先手", true], ["あなたが後手", false]]) {
    const b = el("button", "toggle-btn" + (humanFirst === value ? " active" : ""), label);
    b.addEventListener("click", () => { humanFirst = value; renderMode(); });
    orderRow.append(b);
  }
  wrap.append(orderRow);

  wrap.append(el("h3", "section-label", "同じ端末で2人対戦"));
  const two = el("button", "choice-btn wide", "2人で遊ぶ");
  two.addEventListener("click", () => startGame({ type: "2p" }));
  wrap.append(two);
  app.append(wrap);
  lastScreen = screen;
}

// ルドーのモード選択（人数・人間/CPUの内訳）
function renderLudoMode(wrap) {
  const toggleRow = (options, value, onPick) => {
    const row = el("div", "btn-row order-row");
    for (const [label, v] of options) {
      const b = el("button", "toggle-btn" + (value === v ? " active" : ""), label);
      b.addEventListener("click", () => { onPick(v); renderMode(); });
      row.append(b);
    }
    return row;
  };

  wrap.append(el("h3", "section-label", "参加人数"));
  wrap.append(toggleRow(
    [["2人", 2], ["3人", 3], ["4人", 4]], ludoTotal,
    (v) => { ludoTotal = v; ludoHumans = Math.min(ludoHumans, v); }));

  wrap.append(el("h3", "section-label", "CPUと対戦（あなた＋CPU）"));
  const cpuRow = el("div", "btn-row");
  for (const level of [1, 2, 3]) {
    const b = el("button", "choice-btn", LEVEL_NAMES[level]);
    b.addEventListener("click", () => {
      const humans = Array.from({ length: ludoTotal }, (_, i) => i === 0);
      startGame({ type: "multi", level, humans });
    });
    cpuRow.append(b);
  }
  wrap.append(cpuRow);

  wrap.append(el("h3", "section-label", "同じ端末で対戦"));
  wrap.append(toggleRow(
    [["人間2人", 2], ["人間3人", 3], ["人間4人", 4]].filter(([, v]) => v <= ludoTotal),
    Math.min(ludoHumans, ludoTotal),
    (v) => { ludoHumans = v; }));
  wrap.append(toggleRow(
    [["残りはCPUで埋める", true], ["人間だけで遊ぶ", false]], ludoFillCpu,
    (v) => { ludoFillCpu = v; }));
  if (ludoFillCpu && ludoHumans < ludoTotal) {
    wrap.append(toggleRow(
      [["CPU 弱い", 1], ["CPU 普通", 2], ["CPU 強い", 3]], ludoLevel,
      (v) => { ludoLevel = v; }));
  }
  const start = el("button", "choice-btn wide", "この人数で遊ぶ");
  start.addEventListener("click", () => {
    const humans = Array.from({ length: ludoTotal }, (_, i) => i < ludoHumans);
    if (!ludoFillCpu) humans.length = ludoHumans;
    startGame({ type: "multi", level: ludoLevel, humans });
  });
  wrap.append(start);
}

// ---------- 対局 ----------
function startGame(selectedMode) {
  mode = selectedMode;
  const players = mode.type === "multi" ? mode.humans.length : 2;
  state = current.logic.createState({ players });
  history = [];
  resultRecorded = false;
  fx = null; // 最初から・再戦で前回の演出を持ち越さない
  screen = "game";
  renderGame();
  maybeCpu();
}

function cancelCpu() {
  if (cpuTimer) clearTimeout(cpuTimer);
  cpuTimer = 0;
  thinking = false;
}

function maybeCpu() {
  // 神経衰弱で外れた2枚は、少し見せてから自動で裏返す
  if (state?.phase === "reveal" && !current.logic.status(state).over) {
    cpuTimer = setTimeout(() => {
      cpuTimer = 0;
      doMove({ type: "resolve" });
    }, 950);
    return;
  }
  if (!isCpuTurn()) return;
  thinking = true;
  renderGame();
  // 描画を先に済ませてから思考する（UIを固めない）。サイコロ系はテンポよく回す。
  // 演出（コマ移動・石配り等）が終わる前に次の手が始まらないよう少し待つ。
  const base = current.id === "memory" ? 620 : current.id === "ludo" ? 520 : 380;
  const delay = fx ? Math.max(base, fx.dur - fxElapsed() + 90) : base;
  cpuTimer = setTimeout(() => {
    cpuTimer = 0;
    const move = current.logic.cpuMove(state, mode.level);
    thinking = false;
    if (move != null) doMove(move);
    else renderGame();
  }, delay);
}

// 「待った」の戻り先になる手か（サイコロ系は振る前、神経衰弱はめくり始め）
function isCheckpoint(s) {
  if (current.id === "ludo" || current.id === "yacht") return s.phase === "roll";
  if (current.id === "memory") return s.phase === "first";
  return true;
}

function doMove(move) {
  const next = current.logic.applyMove(state, move);
  if (!next) return; // 置けない場所のタップは無効
  history.push({ state, mover: state.turn, checkpoint: isCheckpoint(state) });
  fx = computeFx(state, move, next);
  state = next;
  const st = current.logic.status(state);
  const target = recordTarget();
  if (st.over && target && !resultRecorded) {
    resultRecorded = true;
    saveRecord(current.id, st.winner === 0 ? "draw" : st.winner === target ? "win" : "loss");
  }
  renderGame();
  maybeCpu();
}

function humanMove(move) {
  if (thinking || isCpuTurn() || current.logic.status(state).over) return;
  doMove(move);
}

function canUndo() {
  return history.some((h) => h.checkpoint && isHuman(h.mover));
}

function undo() {
  if (!canUndo()) return;
  cancelCpu();
  // 人間の直近のチェックポイント（自分の手番の始まり）まで戻す。
  // CPUの手・連続手番・サイコロの途中経過はまとめて巻き戻る。
  let entry;
  do { entry = history.pop(); } while (entry && !(entry.checkpoint && isHuman(entry.mover)));
  state = entry.state;
  fx = null; // 待ったで演出を再生しない
  resultRecorded = false;
  renderGame();
  maybeCpu();
}

function statusMessage(st) {
  if (st.over) {
    if (st.winner === 0) return "引き分け！";
    return `${playerName(st.winner)}（${current.players[st.winner - 1]}）の勝ち！`;
  }
  if (thinking) return "CPUが考え中…";
  if (state.notice === "pass") {
    const passed = state.turn === 1 ? 2 : 1;
    return `${playerName(passed)}は置ける場所がないのでパス。${playerName(state.turn)}の番です`;
  }
  if (state.notice === "box") return `箱を完成！${playerName(state.turn)}がもう一度引けます`;
  const turnLabel = `${playerName(state.turn)}（${current.players[state.turn - 1]}）の番です`;
  if (state.noticeText) return `${state.noticeText}。${turnLabel}`;
  if (current.id === "ludo" && state.phase === "roll") return `${turnLabel}。サイコロを振ってください`;
  if (current.id === "ludo" && state.phase === "move") return `${turnLabel}。${state.dice}が出ました。動かすコマを選んでください`;
  if (current.id === "yacht" && state.phase === "roll") return `${turnLabel}。サイコロを振ってください`;
  if (current.id === "yacht") return `${turnLabel}。あと${3 - state.rollsUsed}回振れます。キープを選ぶか、カテゴリに記録してください`;
  if (current.id === "memory" && state.phase === "reveal") return "外れました…";
  return turnLabel;
}

function renderGame() {
  if (screen !== "game") return;
  clearFxTimers(); // 描画のたびに張り直す（armFx参照）
  if (fx && fxElapsed() >= fx.dur) fx = null;
  const st = current.logic.status(state);
  app.innerHTML = "";
  const wrap = el("div", "panel game-panel" + screenInClass());

  const top = el("div", "game-top");
  const back = el("button", "ghost-btn", "← 一覧");
  back.addEventListener("click", renderHub);
  const title = el("h2", "game-title", current.title);
  title.style.color = current.accent;
  const undoBtn = el("button", "ghost-btn", "待った");
  undoBtn.disabled = !canUndo();
  undoBtn.addEventListener("click", undo);
  const restartBtn = el("button", "ghost-btn", "最初から");
  restartBtn.addEventListener("click", () => startGame(mode));
  top.append(back, title, undoBtn, restartBtn);
  wrap.append(top);

  const modeLabel = mode.type === "cpu"
    ? `CPU対戦（${LEVEL_NAMES[mode.level]}）`
    : mode.type === "multi"
      ? `${playerCount()}人対戦（CPU ${LEVEL_NAMES[mode.level]}）`
      : "2人対戦";
  wrap.append(el("p", "mode-label", modeLabel));

  // 手番チップ（スコアがあるゲームは数字も出す）
  const chips = el("div", "chips");
  for (let p = 1; p <= playerCount(); p++) {
    const chip = el("div", "chip" + (!st.over && state.turn === p ? " active" : ""));
    chip.append(el("span", `dot dot-${current.id}-${p}`));
    chip.append(el("span", null, `${playerName(p)}・${current.players[p - 1]}`));
    if (st.scores) chip.append(el("span", "chip-score", String(st.scores[p - 1])));
    chips.append(chip);
  }
  wrap.append(chips);
  const statusEl = el("p", "status" + (st.over ? " result" : ""), statusMessage(st));
  if (st.over && fx?.over) {
    statusEl.classList.add("fx-result");
    fxDelay(statusEl, 120);
  }
  wrap.append(statusEl);

  wrap.append(renderBoard(st));

  // 勝利時の紙吹雪（22枚・transformのみ・演出終了とともに消える）
  if (st.over && st.winner !== 0 && fx?.over) {
    const confetti = el("div", "confetti");
    confetti.setAttribute("aria-hidden", "true");
    const colors = ["#e0524d", "#3fae5a", "#f2c230", "#2a6fd0", "#b03a6b"];
    for (let i = 0; i < 22; i++) {
      const piece = el("span");
      piece.style.left = `${(i * 37 + 11) % 100}%`;
      piece.style.background = colors[i % 5];
      piece.style.setProperty("--dx", `${Math.round(Math.sin(i * 2.4) * 70)}px`);
      confetti.append(fxDelay(piece, (i % 7) * 45));
    }
    wrap.append(confetti);
  }

  if (st.over) {
    const actions = el("div", "btn-row result-actions");
    const again = el("button", "choice-btn", "もう一度");
    again.addEventListener("click", () => startGame(mode));
    const change = el("button", "choice-btn secondary", "モードを変える");
    change.addEventListener("click", renderMode);
    const hub = el("button", "choice-btn secondary", "一覧へ");
    hub.addEventListener("click", renderHub);
    actions.append(again, change, hub);
    wrap.append(actions);
  }
  app.append(wrap);
  lastScreen = screen;
  armFx();
}

// ---------- 盤面描画（ゲームごと） ----------
function renderBoard(st) {
  switch (current.id) {
    case "reversi": return renderReversi(st);
    case "gomoku": return renderGomoku(st);
    case "connect4": return renderConnect4(st);
    case "dots": return renderDots(st);
    case "ludo": return renderLudo(st);
    case "mancala": return renderMancala(st);
    case "yacht": return renderYacht(st);
    case "memory": return renderMemory(st);
    default: return el("div");
  }
}

function cellButton(className, label, onTap) {
  const b = el("button", className);
  b.type = "button";
  b.setAttribute("aria-label", label);
  if (onTap) b.addEventListener("click", onTap);
  else b.disabled = true;
  return b;
}

function renderReversi(st) {
  const legal = new Set(st.over ? [] : current.logic.legalMoves(state));
  const board = el("div", "board reversi-board");
  state.board.forEach((v, i) => {
    const isLegal = legal.has(i) && !isCpuTurn() && !thinking;
    const cell = cellButton("cell" + (state.lastMove === i ? " last" : ""),
      `${Math.floor(i / 8) + 1}行${(i % 8) + 1}列`,
      isLegal ? () => humanMove(i) : null);
    if (v) {
      const disc = el("span", `disc disc-${v}`);
      if (fxOn("reversi")) {
        if (i === fx.placed) { disc.classList.add("fx-place"); fxDelay(disc); }
        const k = fx.flips.indexOf(i);
        if (k >= 0) { disc.classList.add("fx-flip"); fxDelay(disc, 110 + k * 55); }
      }
      cell.append(disc);
    } else if (legal.has(i)) cell.append(el("span", "hint"));
    board.append(cell);
  });
  return board;
}

function renderGomoku(st) {
  const line = new Set(st.line || []);
  const board = el("div", "board gomoku-board");
  state.board.forEach((v, i) => {
    const cell = cellButton(
      "cell" + (state.lastMove === i ? " last" : "") + (line.has(i) ? " win" : ""),
      `${Math.floor(i / 13) + 1}行${(i % 13) + 1}列`,
      !v && !st.over ? () => humanMove(i) : null);
    if (v) {
      const stone = el("span", `stone stone-${v}`);
      if (fxOn("gomoku")) {
        const k = fx.line.indexOf(i);
        if (k >= 0) { stone.classList.add("fx-win"); fxDelay(stone, 150 + k * 100); }
        else if (i === fx.placed) { stone.classList.add("fx-place"); fxDelay(stone); }
      }
      cell.append(stone);
    }
    board.append(cell);
  });
  return board;
}

function renderConnect4(st) {
  const wrap = el("div", "connect4-wrap");
  const arrows = el("div", "connect4-arrows");
  for (let c = 0; c < 7; c++) {
    const full = state.board[c] !== 0;
    const b = cellButton("arrow-btn", `${c + 1}列に落とす`,
      !full && !st.over ? () => humanMove(c) : null);
    b.textContent = "▼";
    arrows.append(b);
  }
  const line = new Set(st.line || []);
  const board = el("div", "board connect4-board");
  state.board.forEach((v, i) => {
    const c = i % 7;
    const cell = cellButton(
      "cell" + (state.lastMove === i ? " last" : "") + (line.has(i) ? " win" : ""),
      `${c + 1}列`,
      !st.over && state.board[c] === 0 ? () => humanMove(c) : null);
    const coin = el("span", `coin coin-${v}`);
    if (fxOn("connect4") && v) {
      if (i === fx.placed) {
        coin.classList.add("fx-drop");
        coin.style.setProperty("--fall", `${-(fx.row + 1) * 112}%`);
        coin.style.animationDuration = `${240 + fx.row * 75}ms`;
        fxDelay(coin);
      } else {
        const k = fx.line.indexOf(i);
        if (k >= 0) { coin.classList.add("fx-win"); fxDelay(coin, 380 + k * 90); }
      }
    }
    cell.append(coin);
    board.append(cell);
  });
  wrap.append(arrows, board);
  return wrap;
}

function renderDots(st) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 400 400");
  svg.setAttribute("class", "board dots-board");
  const M = 44, STEP = (400 - M * 2) / 4;
  const X = (c) => M + c * STEP, Y = (r) => M + r * STEP;
  const add = (tag, attrs) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    svg.append(node);
    return node;
  };
  // 完成した箱
  state.boxes.forEach((owner, i) => {
    if (!owner) return;
    const r = Math.floor(i / 4), c = i % 4;
    const rect = add("rect", {
      x: X(c) + 4, y: Y(r) + 4, width: STEP - 8, height: STEP - 8, rx: 8,
      class: `box-fill box-${owner}`,
    });
    if (fxOn("dots") && fx.boxes.includes(i)) {
      rect.classList.add("fx-box");
      fxDelay(rect, 210);
    }
  });
  // 辺（ガイド→引かれた辺→タップ判定の順に重ねる）
  const edges = [];
  for (let r = 0; r <= 4; r++) for (let c = 0; c < 4; c++)
    edges.push({ move: { o: "h", r, c }, x1: X(c), y1: Y(r), x2: X(c + 1), y2: Y(r), owner: state.h[r * 4 + c] });
  for (let r = 0; r < 4; r++) for (let c = 0; c <= 4; c++)
    edges.push({ move: { o: "v", r, c }, x1: X(c), y1: Y(r), x2: X(c), y2: Y(r + 1), owner: state.v[r * 5 + c] });
  for (const e of edges) {
    if (!e.owner) {
      add("line", { x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, class: "edge-guide" });
    }
  }
  for (const e of edges) {
    if (!e.owner) continue;
    const isLast = state.lastMove && state.lastMove.o === e.move.o &&
      state.lastMove.r === e.move.r && state.lastMove.c === e.move.c;
    const line = add("line", {
      x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2,
      class: `edge edge-${e.owner}` + (isLast ? " last" : ""),
    });
    if (isLast && fxOn("dots")) {
      line.classList.add("fx-draw");
      fxDelay(line);
    }
  }
  if (!st.over && !isCpuTurn() && !thinking) {
    for (const e of edges) {
      if (e.owner) continue;
      // タップ判定は透明な線ではなく塗りつぶしの矩形にする
      // （透明ストロークはブラウザによってタップを拾わないことがある）。
      // 端は少し縮めて、交点付近で隣の辺を誤判定しないようにする。
      const HIT = 36, INSET = 9;
      const label = e.move.o === "h"
        ? `横の線、上から${e.move.r + 1}行目・左から${e.move.c + 1}列目`
        : `縦の線、上から${e.move.r + 1}行目・左から${e.move.c + 1}列目`;
      const hit = e.move.o === "h"
        ? add("rect", { x: e.x1 + INSET, y: e.y1 - HIT / 2, width: STEP - INSET * 2, height: HIT, class: "edge-hit", role: "button", tabindex: "0", "aria-label": label })
        : add("rect", { x: e.x1 - HIT / 2, y: e.y1 + INSET, width: HIT, height: STEP - INSET * 2, class: "edge-hit", role: "button", tabindex: "0", "aria-label": label });
      // タップはpointerdownで即応答（clickに戻すと実機で拾えない事例があった）。
      // キーボードはrole=button+tabindexと下のkeydownで対応する。
      hit.addEventListener("pointerdown", (ev) => { ev.preventDefault(); humanMove(e.move); });
      hit.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          humanMove(e.move);
        }
      });
    }
  }
  for (let r = 0; r <= 4; r++)
    for (let c = 0; c <= 4; c++)
      add("circle", { cx: X(c), cy: Y(r), r: 7, class: "dot-point" });
  return svg;
}

const DICE_FACES = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];

// ルドー：15×15グリッド。マスの色付け＋コマ配置
function renderLudo(st) {
  const logic = current.logic;
  const wrap = el("div", "ludo-wrap");
  const board = el("div", "board ludo-board");
  // 演出中はコマの表示位置だけを段階的に進める（状態自体は最終形）
  const fxMove = fxOn("ludo-move") ? fx : null;
  const fxStep = fxMove
    ? Math.min(fxMove.path.length - 1, Math.floor(fxElapsed() / fxMove.stepMs)) : -1;
  const dispPieces = state.pieces.map((row) => row.slice());
  if (fxMove) {
    dispPieces[fxMove.player - 1][fxMove.index] = fxMove.path[fxStep];
    for (const c of fxMove.captured) dispPieces[c.player - 1][c.index] = c.progress;
  }
  // 座標 -> そのマスにあるコマ [{player, index}]
  const at = new Map();
  dispPieces.forEach((row, pi) => {
    row.forEach((progress, index) => {
      const [r, c] = logic.pieceCoord(pi + 1, progress, index);
      const key = r * 15 + c;
      if (!at.has(key)) at.set(key, []);
      at.get(key).push({ player: pi + 1, index, progress });
    });
  });
  const trackSet = new Map(logic.TRACK_COORDS.map(([r, c], i) => [r * 15 + c, i]));
  const movable = new Set(
    state.phase === "move" && !st.over && !isCpuTurn() && !thinking
      ? logic.movablePieces(state) : []);
  const baseColor = (r, c) =>
    r < 6 && c < 6 ? 1 : r < 6 && c > 8 ? 2 : r > 8 && c > 8 ? 3 : r > 8 && c < 6 ? 4 : 0;
  const homeColor = (r, c) =>
    r === 7 && c >= 1 && c <= 5 ? 1 :
    c === 7 && r >= 1 && r <= 5 ? 2 :
    r === 7 && c >= 9 && c <= 13 ? 3 :
    c === 7 && r >= 9 && r <= 13 ? 4 : 0;

  for (let r = 0; r < 15; r++) {
    for (let c = 0; c < 15; c++) {
      const key = r * 15 + c;
      const cell = el("div", "ludo-cell");
      const base = baseColor(r, c);
      const home = homeColor(r, c);
      const center = r >= 6 && r <= 8 && c >= 6 && c <= 8;
      if (center) cell.classList.add("ludo-center");
      else if (base) cell.classList.add(`ludo-base-${base}`);
      else if (home) cell.classList.add(`ludo-home-${home}`);
      else if (trackSet.has(key)) {
        cell.classList.add("ludo-track");
        const abs = trackSet.get(key);
        const startPlayer = logic.START_OFFSET.indexOf(abs);
        if (startPlayer >= 0) cell.classList.add(`ludo-start-${startPlayer + 1}`);
        else if (logic.SAFE.has(abs)) cell.append(el("span", "ludo-star", "★"));
      }
      const pieces = at.get(key) || [];
      if (pieces.length) {
        const holder = el("div", "ludo-pieces" + (pieces.length > 1 ? " multi" : ""));
        for (const piece of pieces) {
          const canMove = piece.player === state.turn && movable.has(piece.index);
          const pawn = el("button", `pawn pawn-${piece.player}` + (canMove ? " movable" : ""));
          pawn.type = "button";
          pawn.textContent = String(piece.index + 1);
          if (fxMove && piece.player === fxMove.player && piece.index === fxMove.index) {
            pawn.classList.add("fx-hop");
            fxDelay(pawn, fxStep * fxMove.stepMs);
          } else if (fxMove && fxMove.captured.some(
              (c) => c.player === piece.player && c.index === piece.index)) {
            // 踏まれたコマは到着後に縮んで消え、演出終了時に基地へ戻る
            pawn.classList.add("fx-captured");
            fxDelay(pawn, fxMove.path.length * fxMove.stepMs);
          }
          pawn.setAttribute("aria-label", `${current.players[piece.player - 1]}のコマ${piece.index + 1}`);
          if (canMove) pawn.addEventListener("click", () => humanMove({ type: "piece", index: piece.index }));
          else pawn.disabled = true;
          holder.append(pawn);
        }
        cell.append(holder);
      }
      board.append(cell);
    }
  }
  wrap.append(board);

  const controls = el("div", "dice-controls");
  const shuffling = fxOn("dice") && fx.game === "ludo";
  const diceBtn = el("button", "dice-btn",
    shuffling ? DICE_FACES[1 + Math.floor(Math.random() * 6)]
      : state.dice ? DICE_FACES[state.dice] : "🎲");
  diceBtn.type = "button";
  diceBtn.setAttribute("aria-label", "サイコロを振る");
  if (shuffling) {
    diceBtn.classList.add("fx-shake");
    diceBtn.dataset.fxDie = "0";
    fxDelay(diceBtn);
  }
  const canRoll = state.phase === "roll" && !st.over && !isCpuTurn() && !thinking;
  diceBtn.disabled = !canRoll;
  if (canRoll) diceBtn.classList.add("ready");
  diceBtn.addEventListener("click", () => humanMove({ type: "roll" }));
  controls.append(diceBtn);
  controls.append(el("span", "dice-label",
    st.over ? "" : state.phase === "roll"
      ? (isCpuTurn() ? "CPUの番です" : "タップして振る")
      : `${state.dice}が出ました`));
  wrap.append(controls);

  // 盤上のコマは実機で約17pxしかなく押しにくいので、
  // 動かせるコマは大きなボタンでも選べるようにする（番号はコマ表示と対応）。
  if (movable.size) {
    const choices = el("div", "ludo-choices");
    for (const index of [...movable].sort((a, b) => a - b)) {
      const from = state.pieces[state.turn - 1][index];
      const to = from < 0 ? 0 : from + state.dice;
      const action = from < 0 ? "基地から出す"
        : to >= logic.GOAL ? "ゴールする"
        : `${state.dice}マス進む`;
      const b = el("button", `ludo-choice pawn-${state.turn}`, `コマ${index + 1}：${action}`);
      b.type = "button";
      b.addEventListener("click", () => humanMove({ type: "piece", index }));
      choices.append(b);
    }
    wrap.append(choices);
  }
  return wrap;
}

// マンカラ：上側（プレイヤー2）の穴を逆順に並べ、両端に店
function renderMancala(st) {
  const wrap = el("div", "mancala-wrap");
  const canTap = !st.over && !isCpuTurn() && !thinking;
  // 石配りの演出中は途中経過の個数を表示する（状態自体は最終形）
  const fxSow = fxOn("mancala") ? fx : null;
  const fxStep = fxSow
    ? Math.min(fxSow.seq.length - 1, Math.floor(fxElapsed() / fxSow.stepMs)) : -1;
  const dispPits = fxSow ? fxSow.snaps[fxStep] : state.pits;
  const pitButton = (idx, owner) => {
    const legal = canTap && state.turn === owner && state.pits[idx] > 0;
    const b = cellButton(
      `pit pit-${owner}` + (state.lastMove === idx ? " last" : "") + (legal ? " legal" : "")
        + (fxSow && fxSow.seq[fxStep] === idx ? " fx-sow" : ""),
      `${current.players[owner - 1]}の穴（石${dispPits[idx]}個）`,
      legal ? () => humanMove(idx) : null);
    b.dataset.pit = String(idx);
    // 石は最大でも点で表す（多いときは数字だけ）
    const stones = el("span", "pit-stones");
    const n = Math.min(dispPits[idx], 8);
    for (let i = 0; i < n; i++) stones.append(el("span", "seed"));
    b.append(stones, el("span", "pit-count", String(dispPits[idx])));
    return b;
  };
  const storeBox = (owner) => {
    const idx = current.logic.storeOf(owner);
    const box = el("div", `store store-${owner}`
      + (fxSow && fxSow.seq[fxStep] === idx ? " fx-sow" : ""));
    box.dataset.pit = String(idx);
    box.append(el("span", "store-label", `${current.players[owner - 1]}の店`),
      el("span", "store-count", String(dispPits[idx])));
    return box;
  };
  const board = el("div", "mancala-board");
  board.append(storeBox(2));
  const rows = el("div", "mancala-rows");
  const topRow = el("div", "mancala-row");
  for (let i = 12; i >= 7; i--) topRow.append(pitButton(i, 2));
  const bottomRow = el("div", "mancala-row");
  for (let i = 0; i <= 5; i++) bottomRow.append(pitButton(i, 1));
  rows.append(topRow, bottomRow);
  board.append(rows, storeBox(1));
  wrap.append(board);
  return wrap;
}

// ヨット：サイコロ＋スコア表（今入れると何点かのプレビュー付き）
function renderYacht(st) {
  const logic = current.logic;
  const wrap = el("div", "yacht-wrap");
  const canAct = !st.over && !isCpuTurn() && !thinking;

  const diceRow = el("div", "yacht-dice");
  const shuffling = fxOn("dice") && fx.game === "yacht" ? fx : null;
  state.dice.forEach((d, i) => {
    const b = cellButton(
      "yacht-die" + (state.kept[i] ? " kept" : ""),
      `サイコロ${i + 1}：${d}${state.kept[i] ? "（キープ中）" : ""}`,
      canAct && state.phase === "choose" && state.rollsUsed < 3
        ? () => humanMove({ type: "keep", index: i }) : null);
    if (shuffling && shuffling.indices.includes(i)) {
      // キープした目は固定し、それ以外だけ目がシャッフルされて止まる
      b.classList.add("fx-shake");
      b.dataset.fxDie = String(i);
      fxDelay(b, i * 35);
      b.textContent = DICE_FACES[1 + Math.floor(Math.random() * 6)];
    } else {
      b.textContent = DICE_FACES[d];
    }
    diceRow.append(b);
  });
  wrap.append(diceRow);
  wrap.append(el("p", "yacht-hint",
    state.phase === "roll" ? "サイコロを振ってください"
      : state.rollsUsed < 3 ? "残したい目をタップでキープ" : "記録するカテゴリを選んでください"));

  const controls = el("div", "btn-row");
  if (state.phase === "roll") {
    const roll = el("button", "choice-btn", "サイコロを振る");
    roll.disabled = !canAct;
    roll.addEventListener("click", () => humanMove({ type: "roll" }));
    controls.append(roll);
  } else if (state.rollsUsed < 3) {
    const reroll = el("button", "choice-btn", `振り直す（あと${3 - state.rollsUsed}回）`);
    reroll.disabled = !canAct;
    reroll.addEventListener("click", () => humanMove({ type: "reroll" }));
    controls.append(reroll);
  }
  wrap.append(controls);

  const table = el("div", "yacht-table");
  const head = el("div", "yacht-row yacht-head");
  head.append(el("span", "yacht-cat", "カテゴリ"),
    el("span", "yacht-score", playerName(1)), el("span", "yacht-score", playerName(2)));
  table.append(head);
  logic.CATEGORIES.forEach((cat, ci) => {
    const row = el("div", "yacht-row");
    row.append(el("span", "yacht-cat", cat.label));
    for (const p of [1, 2]) {
      const recorded = state.scores[p - 1][ci];
      if (recorded !== null) {
        const cell = el("span", "yacht-score recorded", String(recorded));
        if (fxOn("yacht-score") && fx.player === p && fx.category === ci) {
          cell.classList.add("fx-score-pop");
          fxDelay(cell);
        }
        row.append(cell);
      } else if (p === state.turn && state.phase === "choose" && !st.over) {
        const preview = logic.categoryScore(state.dice, ci);
        const b = el("button", "yacht-score preview", `+${preview}`);
        b.type = "button";
        b.disabled = !canAct;
        b.setAttribute("aria-label", `${cat.label}に${preview}点を記録`);
        b.addEventListener("click", () => humanMove({ type: "score", category: ci }));
        row.append(b);
      } else {
        row.append(el("span", "yacht-score empty", "−"));
      }
    }
    table.append(row);
  });
  const totalRow = el("div", "yacht-row yacht-total");
  totalRow.append(el("span", "yacht-cat", "合計"),
    el("span", "yacht-score", String(st.scores[0])),
    el("span", "yacht-score", String(st.scores[1])));
  table.append(totalRow);
  wrap.append(table);
  return wrap;
}

// 神経衰弱：4×5カード。めくりは transform の軽いアニメーション
function renderMemory(st) {
  const logic = current.logic;
  const board = el("div", "board memory-board");
  const canTap = !st.over && !isCpuTurn() && !thinking && state.phase !== "reveal";
  state.deck.forEach((card, i) => {
    const owner = state.matched[i];
    const faceUp = owner !== 0 || state.faceUp.includes(i);
    const b = cellButton(
      "memory-card" + (faceUp ? " face-up" : "") + (owner ? ` matched matched-${owner}` : ""),
      faceUp ? `${logic.RANKS[card.pair]}${card.suit}` : `カード${i + 1}`,
      canTap && !faceUp ? () => humanMove({ type: "flip", index: i }) : null);
    const inner = el("span", "memory-inner");
    // 全描画では transition が走らないため、めくりは keyframes で見せる
    if (fxOn("memory-pair") && fx.pair.includes(i)) {
      b.classList.add("fx-pair");
      fxDelay(b, 170);
      if (i === fx.index) { inner.classList.add("fx-flip-in"); fxDelay(inner); }
    } else if (fxOn("memory-flip") && fx.index === i) {
      inner.classList.add("fx-flip-in");
      fxDelay(inner);
    } else if (fxOn("memory-back") && fx.indices.includes(i)) {
      inner.classList.add("fx-flip-out");
      fxDelay(inner);
    }
    inner.append(el("span", "memory-back", "？"));
    const face = el("span", "memory-face" + (card.red ? " red" : ""),
      `${logic.RANKS[card.pair]}${card.suit}`);
    inner.append(face);
    b.append(inner);
    board.append(b);
  });
  return board;
}

// ---------- PWA ----------
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  });
}
(function setupInstall() {
  const btn = document.getElementById("install");
  const hint = document.getElementById("install-hint");
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  if (standalone) return;
  let deferred = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e;
    btn.classList.remove("hidden");
  });
  btn.addEventListener("click", async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    btn.classList.add("hidden");
  });
  window.addEventListener("appinstalled", () => {
    btn.classList.add("hidden");
    hint.classList.add("hidden");
  });
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const isSafari = /safari/i.test(navigator.userAgent) && !/crios|fxios|edgios/i.test(navigator.userAgent);
  if (isIOS && isSafari) hint.classList.remove("hidden");
})();

renderHub();
