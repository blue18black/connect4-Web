// 画面の表示と対局の進行。
import { AI } from "./ai.js";
import { LEVELS } from "./levels.js";
import { HEIGHT, WIDTH, replay, toKifu } from "./rules.js";

const $ = id => document.getElementById(id);
const SIDE_JA = { first: "先手（赤）", second: "後手（黄）" };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ai = new AI();
let game = null;      // { human, level, state, evals: {手数: 先手の勝率} }
let gen = 0;          // 新しい対局・待ったのたびに増やす。古い応答を捨てるための世代番号
let busy = true;      // true の間は人間の着手を受け付けない

function fail(e) {
  $("status").textContent = e.message;
  $("status").classList.add("error");
  $("note").textContent = "";
}
function say(text, note = "") {
  $("status").classList.remove("error");
  $("status").textContent = text;
  $("note").textContent = note;
}

// ---------------------------------------------------------------- 盤の表示
const cols = [], slots = []; // slots[col][row]
function buildBoard() {
  for (let c = 0; c < WIDTH; c++) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "col";
    b.tabIndex = c === 3 ? 0 : -1;
    b.addEventListener("click", () => humanMove(c));
    b.addEventListener("keydown", e => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const n = c + d;
      if (n < 0 || n >= WIDTH) return;
      b.tabIndex = -1;
      cols[n].tabIndex = 0;
      cols[n].focus();
    });
    slots.push([]);
    for (let r = 0; r < HEIGHT; r++) {
      const s = document.createElement("span");
      s.className = "slot";
      b.append(s);
      slots[c].push(s);
    }
    $("board").append(b);
    cols.push(b);
  }
  // 数字キー 1〜7 でその列に打つ
  document.addEventListener("keydown", e => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.("input, textarea")) return;
    const n = "1234567".indexOf(e.key);
    if (n >= 0 && game) humanMove(n);
  });
}

/** 局面を表示する。新しく置かれた石だけ上から落とす。 */
function render() {
  const { state, human } = game, { grid, heights, moves } = state;
  const last = moves.length ? moves.at(-1) : -1;
  const canPlay = !busy && !state.over && state.turn === human;
  const win = new Set((state.winner ? state.line : []).map(([c, r]) => c * HEIGHT + r));
  clearHints();
  $("board").classList.toggle("over", !!state.winner);
  $("board").style.setProperty("--ghost", `var(--${human === "first" ? "red" : "yellow"})`);
  for (let c = 0; c < WIDTH; c++) {
    for (let r = 0; r < HEIGHT; r++) {
      const slot = slots[c][r], who = grid[c][r] === 1 ? "first" : grid[c][r] === 2 ? "second" : null;
      let d = slot.querySelector(".disc");
      if (!who) d?.remove();
      else if (!d || !d.classList.contains(who)) {
        d?.remove();
        d = document.createElement("span");
        d.className = `disc ${who} drop`;
        d.style.setProperty("--fall", HEIGHT - r);
        slot.append(d);
      }
      if (d) {
        d.classList.toggle("last", c === last && r === heights[c] - 1);
        d.classList.toggle("win", win.has(c * HEIGHT + r));
      }
      slot.classList.toggle("next", r === heights[c]);
    }
    const legal = canPlay && state.legal.includes(c);
    cols[c].classList.toggle("legal", legal);
    cols[c].ariaDisabled = String(!legal);
    cols[c].ariaLabel = `${c + 1} 列目（${heights[c]} 個${heights[c] === HEIGHT ? "、満杯" : legal ? "、打てます" : ""}）`;
  }
  for (const side of ["first", "second"]) {
    $("who-" + side).textContent = side === human ? "あなた" : "AI " + LEVELS.find(l => l.id === game.level).name;
    $("p-" + side).classList.toggle("turn", !state.over && state.turn === side);
  }
  $("undo").disabled = undoIndex() < 0;
  $("hint").disabled = !canPlay;
  $("kifu").textContent = moves.length ? toKifu(moves) : "まだ手がありません";
  $("kifu").scrollTop = $("kifu").scrollHeight;
  $("copy").disabled = !moves.length;
  renderEval();
}
function progress(p) {
  $("progress").style.transform = `scaleX(${p})`;
  $("progress").parentElement.classList.toggle("on", p > 0 && p < 1);
}

// ---------------------------------------------------------------- 形勢
function renderEval() {
  const show = $("show-eval").checked;
  $("eval-body").hidden = !show;
  if (!show) return;
  const pts = Object.entries(game.evals).map(([k, v]) => [+k, v]).sort((a, b) => a[0] - b[0]);
  const now = game.evals[game.state.ply];
  if (game.state.over) $("eval-text").textContent = game.state.winner ? `${SIDE_JA[game.state.winner]}の勝ち` : "引き分け";
  else if (now != null) {
    const side = now >= .5 ? "first" : "second";
    $("eval-text").textContent = `${SIDE_JA[side]}の勝率 ${Math.round((side === "first" ? now : 1 - now) * 100)}%`;
  } else if (!pts.length) $("eval-text").textContent = "—";
  const X = k => 30 + 264 * k / 42, Y = b => 4 + 76 * (1 - b);
  const xy = pts.map(([k, v]) => `${X(k).toFixed(1)},${Y(v).toFixed(1)}`);
  const end = pts.at(-1);
  $("graph").innerHTML = `<rect class="half" x="0" y="0" width="300" height="42"/><line class="mid" x1="0" x2="300" y1="42" y2="42"/>` +
    `<text x="4" y="24">先手</text><text x="4" y="68">後手</text>` +
    `<polyline class="line" points="${xy.join(" ")}"/>` + (end ? `<circle class="dot" cx="${X(end[0])}" cy="${Y(end[1])}" r="3.5"/>` : "");
}
async function updateEval() {
  const g = gen, { evals, state } = game, n = state.ply;
  if (evals[n] != null) return;
  if (state.over) evals[n] = state.winner === "first" ? 1 : state.winner === "second" ? 0 : .5;
  else {
    try {
      const { win } = await ai.call("evaluate", { cur: state.cur, mask: state.mask });
      if (g !== gen) return;
      evals[n] = state.turn === "first" ? win : 1 - win;
    } catch { return; /* 形勢が出ないだけなので、対局は続ける */ }
  }
  renderEval();
}

// ---------------------------------------------------------------- 対局の進行
function finish() {
  const { state, human } = game;
  if (!state.winner) return say("引き分けです", "盤が埋まりました。");
  say(state.winner === human ? "あなたの勝ちです" : "AI の勝ちです", `${state.ply} 手で決着しました。`);
}
async function proceed() {
  const g = gen, { state, human } = game;
  busy = state.over || state.turn !== human;
  render();
  updateEval();
  if (state.over) return finish();
  if (state.turn === human) return say("あなたの番です", "石を落とす列を選んでください。");
  say("AI が考えています…");
  try {
    let loaded = false;
    ai.ready.then(() => loaded = true, () => {});
    await Promise.resolve();
    if (!loaded) say("AI を読み込んでいます…");
    await ai.ready;
    if (g !== gen) return;
    if (!loaded) say("AI が考えています…");
    const [m] = await Promise.all([
      ai.call("move", { cur: state.cur, mask: state.mask, ply: state.ply, level: game.level }, p => g === gen && progress(p)),
      sleep(450),
    ]);
    if (g !== gen) return;
    progress(0);
    game.state = replay([...state.moves, m]);
    await proceed();
  } catch (e) {
    if (g !== gen) return;
    progress(0);
    fail(e);
  }
}
function humanMove(c) {
  const { state, human } = game;
  if (busy || state.over || state.turn !== human || !state.legal.includes(c)) return;
  game.state = replay([...state.moves, c]);
  proceed();
}
/** 手順 moves の局面に移る（新しい対局・待った）。 */
function goTo(moves) {
  gen++;
  ai.cancel();
  progress(0);
  game.state = replay(moves);
  for (const k of Object.keys(game.evals)) if (+k > game.state.ply) delete game.evals[k];
  proceed();
}
/** 直前に自分が打った手の番号（無ければ -1）。偶数番目が先手の手。 */
function undoIndex() {
  const mine = game.human === "first" ? 0 : 1;
  return game.state.moves.findLastIndex((_, i) => i % 2 === mine);
}
function newGame() {
  const human = document.querySelector("input[name=side]:checked").value;
  const level = document.querySelector("input[name=level]:checked").value;
  try { localStorage.setItem("connect4", JSON.stringify({ human, level })); } catch { /* 保存できなくても困らない */ }
  slots.flat().forEach(s => s.querySelector(".disc")?.remove());
  game = { human, level, state: null, evals: {} };
  goTo([]);
}

// ---------------------------------------------------------------- ヒント
function clearHints() {
  document.querySelectorAll(".hint").forEach(h => h.remove());
}
async function showHints() {
  const g = gen, { state } = game;
  $("hint").disabled = true;
  $("note").textContent = "読んでいます…";
  try {
    const hints = await ai.call("hint", { cur: state.cur, mask: state.mask }, p => g === gen && state === game.state && progress(p));
    if (g !== gen || state !== game.state) return;
    progress(0);
    clearHints();
    for (const h of hints) {
      const e = document.createElement("span");
      e.className = "hint" + (h.best ? " best" : "");
      e.textContent = h.win != null ? Math.round(h.win * 100) : "—";
      slots[h.move][state.heights[h.move]].append(e);
    }
    $("note").textContent = "数字は、その列に打ったときのあなたの勝率（%）です。引き分けは 50% として数えます。";
  } catch (e) {
    if (g === gen && state === game.state) { progress(0); fail(e); }
  } finally {
    if (g === gen && state === game.state) $("hint").disabled = false;
  }
}

// ---------------------------------------------------------------- 起動
$("start").onclick = newGame;
$("undo").onclick = () => { const i = undoIndex(); if (i >= 0) goTo(game.state.moves.slice(0, i)); };
$("hint").onclick = showHints;
$("show-eval").onchange = renderEval;
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText(toKifu(game.state.moves)); $("copy").textContent = "コピーしました"; }
  catch { $("copy").textContent = "コピーできませんでした"; }
  setTimeout(() => $("copy").textContent = "コピー", 1500);
};

buildBoard();
let saved = {};
try { saved = JSON.parse(localStorage.getItem("connect4")) || {}; } catch { /* 無ければ既定値 */ }
$("levels").innerHTML = LEVELS.map(l => `<label><input type="radio" name="level" value="${l.id}">${l.name}</label>`).join("");
const showLevelNote = () => $("level-note").textContent = LEVELS.find(l => l.id === document.querySelector("input[name=level]:checked").value).note;
$("levels").onchange = showLevelNote;
(document.querySelector(`input[name=level][value="${saved.level}"]`) || document.querySelector("input[name=level][value='3']")).checked = true;
if (saved.human === "second") document.querySelector("input[name=side][value=second]").checked = true;
showLevelNote();
newGame();
ai.ready.catch(e => fail(new Error(`AI を読み込めませんでした。ブラウザを最新版にするか、ページを再読み込みしてください。（${e.message}）`)));
