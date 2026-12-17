// あそび箱 UIシェル（ハブ／モード選択／対局画面）
// ゲームのルールは js/logic/ 側に分離してあり、ここは表示と進行だけを担当する。
import { GAMES } from "./games.js";

const app = document.getElementById("app");
const RECORD_KEY = "asobibako-records-v1";
const LEVEL_NAMES = { 1: "弱い", 2: "普通", 3: "強い" };

let screen = "hub"; // hub | mode | game
let current = null; // 選択中のゲーム定義
let mode = null; // {type:'cpu', level, human} | {type:'2p'}
let state = null;
let history = []; // [{state, mover}] 待った用スナップショット
let cpuTimer = 0;
let thinking = false;
let resultRecorded = false;
let humanFirst = true;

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

function playerName(p) {
  if (mode?.type === "cpu") return p === mode.human ? "あなた" : "CPU";
  return `プレイヤー${p}`;
}
const isCpuTurn = () =>
  mode?.type === "cpu" && state && state.turn !== mode.human && !current.logic.status(state).over;

// ---------- ハブ ----------
function renderHub() {
  screen = "hub";
  cancelCpu();
  app.innerHTML = "";
  const header = el("header", "hub-header");
  header.append(el("h1", null, "あそび箱"), el("p", "subtitle", "軽くて、オフラインでも遊べるボードゲーム集"));
  app.append(header);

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
  app.append(list);
}

// ---------- モード選択 ----------
function renderMode() {
  screen = "mode";
  app.innerHTML = "";
  const wrap = el("div", "panel");
  const back = el("button", "ghost-btn", "← ゲーム一覧");
  back.addEventListener("click", renderHub);
  const title = el("h2", "screen-title", current.title);
  title.style.color = current.accent;
  wrap.append(back, title, el("p", "howto", current.howto));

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
}

// ---------- 対局 ----------
function startGame(selectedMode) {
  mode = selectedMode;
  state = current.logic.createState();
  history = [];
  resultRecorded = false;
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
  if (!isCpuTurn()) return;
  thinking = true;
  renderGame();
  // 描画を先に済ませてから思考する（UIを固めない）
  cpuTimer = setTimeout(() => {
    cpuTimer = 0;
    const move = current.logic.cpuMove(state, mode.level);
    thinking = false;
    if (move != null) doMove(move);
    else renderGame();
  }, 380);
}

function doMove(move) {
  const next = current.logic.applyMove(state, move);
  if (!next) return; // 置けない場所のタップは無効
  history.push({ state, mover: state.turn });
  state = next;
  const st = current.logic.status(state);
  if (st.over && mode.type === "cpu" && !resultRecorded) {
    resultRecorded = true;
    saveRecord(current.id, st.winner === 0 ? "draw" : st.winner === mode.human ? "win" : "loss");
  }
  renderGame();
  maybeCpu();
}

function humanMove(move) {
  if (thinking || isCpuTurn() || current.logic.status(state).over) return;
  doMove(move);
}

function canUndo() {
  if (!history.length) return false;
  if (mode.type === "2p") return true;
  return history.some((h) => h.mover === mode.human);
}

function undo() {
  if (!canUndo()) return;
  cancelCpu();
  if (mode.type === "2p") {
    state = history.pop().state;
  } else {
    // CPU戦は自分の直前の手の前まで戻す（通常2手、連続手番があればその分も）
    let entry;
    do { entry = history.pop(); } while (entry && entry.mover !== mode.human);
    state = entry.state;
  }
  resultRecorded = false;
  renderGame();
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
  return `${playerName(state.turn)}（${current.players[state.turn - 1]}）の番です`;
}

function renderGame() {
  if (screen !== "game") return;
  const st = current.logic.status(state);
  app.innerHTML = "";
  const wrap = el("div", "panel game-panel");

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
    : "2人対戦";
  wrap.append(el("p", "mode-label", modeLabel));

  // 手番チップ（スコアがあるゲームは数字も出す）
  const chips = el("div", "chips");
  for (const p of [1, 2]) {
    const chip = el("div", "chip" + (!st.over && state.turn === p ? " active" : ""));
    chip.append(el("span", `dot dot-${current.id}-${p}`));
    chip.append(el("span", null, `${playerName(p)}・${current.players[p - 1]}`));
    if (st.scores) chip.append(el("span", "chip-score", String(st.scores[p - 1])));
    chips.append(chip);
  }
  wrap.append(chips);
  wrap.append(el("p", "status" + (st.over ? " result" : ""), statusMessage(st)));

  wrap.append(renderBoard(st));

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
}

// ---------- 盤面描画（ゲームごと） ----------
function renderBoard(st) {
  switch (current.id) {
    case "reversi": return renderReversi(st);
    case "gomoku": return renderGomoku(st);
    case "connect4": return renderConnect4(st);
    case "dots": return renderDots(st);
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
    if (v) cell.append(el("span", `disc disc-${v}`));
    else if (legal.has(i)) cell.append(el("span", "hint"));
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
    if (v) cell.append(el("span", `stone stone-${v}`));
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
    cell.append(el("span", `coin coin-${v}`));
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
    add("rect", {
      x: X(c) + 4, y: Y(r) + 4, width: STEP - 8, height: STEP - 8, rx: 8,
      class: `box-fill box-${owner}`,
    });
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
    add("line", {
      x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2,
      class: `edge edge-${e.owner}` + (isLast ? " last" : ""),
    });
  }
  if (!st.over && !isCpuTurn() && !thinking) {
    for (const e of edges) {
      if (e.owner) continue;
      const hit = add("line", { x1: e.x1, y1: e.y1, x2: e.x2, y2: e.y2, class: "edge-hit" });
      hit.addEventListener("click", () => humanMove(e.move));
    }
  }
  for (let r = 0; r <= 4; r++)
    for (let c = 0; c <= 4; c++)
      add("circle", { cx: X(c), cy: Y(r), r: 7, class: "dot-point" });
  return svg;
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
