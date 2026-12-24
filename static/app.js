const socket = io();
const $ = (id) => document.getElementById(id);
let roomCode = null;
let myColor = null;
let playerName = "Guest";
let game = new Chess();
let selected = null;
let legalTargets = [];
let lastMove = null;
let currentState = null;

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2200);
}
function showError(message, target = "lobbyError") {
  $(target).textContent = message || "";
}
function nameValue() {
  return $("playerName").value.trim().slice(0, 20) || "Guest";
}
function enterGame() {
  $("lobby").classList.add("hidden");
  $("game").classList.remove("hidden");
  $("roomCode").textContent = roomCode;
  $("yourName").textContent = playerName;
  $("yourColor").textContent = myColor.toUpperCase();
  $("opponentColor").textContent = (myColor === "white" ? "BLACK" : "WHITE");
  $("chatMessages").innerHTML = '<div class="chat-empty">Say hello to your friend 👋</div>';
  renderBoard();
}
function createGame() {
  playerName = nameValue();
  showError("");
  socket.emit("create_game", {name: playerName, color: $("colorChoice").value});
}
function joinGame() {
  playerName = nameValue();
  const code = $("roomCodeInput").value.trim().toUpperCase();
  if (code.length !== 6) {
    showError("Please enter the 6-character room code.");
    return;
  }
  showError("");
  socket.emit("join_game", {code, name: playerName});
}
$("createBtn").addEventListener("click", createGame);
$("joinBtn").addEventListener("click", joinGame);
$("roomCodeInput").addEventListener("input", e => e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6));
$("roomCodeInput").addEventListener("keydown", e => { if (e.key === "Enter") joinGame(); });
$("playerName").addEventListener("keydown", e => { if (e.key === "Enter") createGame(); });

socket.on("joined_game", data => {
  roomCode = data.code;
  myColor = data.color;
  playerName = data.name;
  enterGame();
});
socket.on("chat_history", data => {
  $("chatMessages").innerHTML = "";
  (data.messages || []).forEach(addChatMessage);
});
socket.on("new_chat", addChatMessage);
socket.on("game_state", state => {
  currentState = state;
  game.load(state.fen);
  lastMove = state.last_move;
  selected = null;
  legalTargets = [];
  updateGameInfo(state);
  renderBoard();
});
socket.on("error_message", data => {
  const target = $("game").classList.contains("hidden") ? "lobbyError" : "gameError";
  showError(data.message, target);
});
socket.on("opponent_left", data => {
  showToast(data.message);
  if (currentState) {
    currentState.players[myColor === "white" ? "black" : "white"] = null;
    updateGameInfo(currentState);
  }
});

function updateGameInfo(state) {
  const opponentColor = myColor === "white" ? "black" : "white";
  $("opponentName").textContent = state.players[opponentColor] || "Waiting for friend…";
  $("gameStatus").textContent = state.status;
  $("turnText").textContent = state.turn + " to move";
  $("turnDot").style.opacity = game.turn() === (myColor === "white" ? "w" : "b") ? "1" : ".35";
  const list = $("moveList");
  list.innerHTML = "";
  if (!state.moves.length) {
    const li = document.createElement("li");
    li.className = "empty-moves";
    li.textContent = "Moves will appear here";
    list.appendChild(li);
  } else {
    for (let i = 0; i < state.moves.length; i += 2) {
      const li = document.createElement("li");
      li.textContent = `${Math.floor(i / 2) + 1}. ${state.moves[i]}${state.moves[i + 1] ? "   " + state.moves[i + 1] : ""}`;
      list.appendChild(li);
    }
  }
}
function renderBoard() {
  const boardEl = $("chessboard");
  boardEl.innerHTML = "";
  const rows = myColor === "black" ? [...Array(8).keys()].reverse() : [...Array(8).keys()];
  const cols = myColor === "black" ? [...Array(8).keys()].reverse() : [...Array(8).keys()];
  const files = "abcdefgh";
  const symbols = {
    wp:"♙", wn:"♘", wb:"♗", wr:"♖", wq:"♕", wk:"♔",
    bp:"♟︎", bn:"♞", bb:"♝", br:"♜", bq:"♛", bk:"♚"
  };
  rows.forEach((rank, ri) => cols.forEach((file, ci) => {
    const square = files[file] + (8 - rank);
    const piece = game.get(square);
    const button = document.createElement("button");
    button.className = "square " + ((rank + file) % 2 === 0 ? "light" : "dark");
    if (selected === square) button.classList.add("selected");
    if (lastMove && (lastMove.slice(0,2) === square || lastMove.slice(2,4) === square)) button.classList.add("last");
    if (legalTargets.includes(square)) button.classList.add(piece ? "capture" : "legal");
    button.dataset.square = square;
    button.setAttribute("aria-label", square + (piece ? " " + piece.color + " " + piece.type : ""));
    button.textContent = piece ? symbols[piece.color + piece.type] : "";
    if ((myColor !== "black" && file === 0) || (myColor === "black" && file === 7)) {
      const coord = document.createElement("span");
      coord.className = "coord";
      coord.textContent = 8 - rank;
      button.appendChild(coord);
    }
    button.addEventListener("click", () => onSquareClick(square));
    boardEl.appendChild(button);
  }));
}
function onSquareClick(square) {
  if (!currentState || currentState.status.startsWith("Checkmate") || currentState.status.startsWith("Draw")) return;
  if (game.turn() !== (myColor === "white" ? "w" : "b")) {
    showError("Wait for your turn.", "gameError");
    return;
  }
  const piece = game.get(square);
  if (selected && legalTargets.includes(square)) {
    const move = game.move({from: selected, to: square, promotion: "q"});
    if (move) {
      socket.emit("make_move", {code: roomCode, uci: move.from + move.to + (move.promotion || "")});
      selected = null;
      legalTargets = [];
      renderBoard();
      showError("");
      return;
    }
  }
  if (piece && piece.color === game.turn()) {
    selected = square;
    legalTargets = game.moves({square, verbose: true}).map(m => m.to);
    renderBoard();
  } else {
    selected = null;
    legalTargets = [];
    renderBoard();
  }
}
function addChatMessage(item) {
  const box = $("chatMessages");
  const empty = box.querySelector(".chat-empty");
  if (empty) empty.remove();
  const row = document.createElement("div");
  row.className = "chat-message" + (item.color === myColor ? " mine" : "");
  const meta = document.createElement("div");
  meta.className = "chat-meta";
  meta.textContent = item.name + (item.color === myColor ? " · You" : "");
  const body = document.createElement("div");
  body.className = "chat-bubble";
  body.textContent = item.message;
  row.append(meta, body);
  box.appendChild(row);
  box.scrollTop = box.scrollHeight;
}
$("chatForm").addEventListener("submit", event => {
  event.preventDefault();
  const input = $("chatInput");
  const message = input.value.trim();
  if (!message || !roomCode) return;
  socket.emit("send_chat", {code: roomCode, message});
  input.value = "";
  input.focus();
});

$("copyBtn").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(roomCode);
    showToast("Room code copied!");
  } catch {
    showToast("Room code: " + roomCode);
  }
});
$("restartBtn").addEventListener("click", () => {
  if (confirm("Start a new game for both players?")) socket.emit("restart_game", {code: roomCode});
});
$("leaveBtn").addEventListener("click", () => {
  if (roomCode) socket.emit("leave_game", {code: roomCode});
  roomCode = null; myColor = null; currentState = null; game.reset();
  $("game").classList.add("hidden");
  $("lobby").classList.remove("hidden");
  showError(""); showError("", "gameError");
});
