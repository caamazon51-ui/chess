import secrets
import string
from threading import Lock

import chess
from flask import Flask, render_template, request
from flask_socketio import SocketIO, emit, join_room, leave_room

app = Flask(__name__)
app.config["SECRET_KEY"] = secrets.token_hex(24)
socketio = SocketIO(app, cors_allowed_origins="*", async_mode="threading")

rooms = {}
sid_rooms = {}
lock = Lock()


def new_code():
    alphabet = string.ascii_uppercase + string.digits
    while True:
        code = "".join(secrets.choice(alphabet) for _ in range(6))
        if code not in rooms:
            return code


def game_status(board):
    if board.is_checkmate():
        winner = "White" if board.turn == chess.BLACK else "Black"
        return f"Checkmate — {winner} wins"
    if board.is_stalemate():
        return "Draw — stalemate"
    if board.is_insufficient_material():
        return "Draw — insufficient material"
    if board.can_claim_threefold_repetition() or board.can_claim_fifty_moves():
        return "Draw available — claim not automatic"
    if board.is_check():
        return "Check!"
    return "Game in progress"


def state_for(room):
    board = room["board"]
    return {
        "fen": board.fen(),
        "players": dict(room["players"]),
        "moves": list(room["moves"]),
        "turn": "White" if board.turn == chess.WHITE else "Black",
        "status": game_status(board),
        "last_move": room["last_move"],
    }


def send_state(code):
    room = rooms.get(code)
    if room:
        socketio.emit("game_state", state_for(room), to=code)


@app.route("/")
def index():
    return render_template("index.html")


@socketio.on("create_game")
def create_game(data):
    name = (data.get("name") or "Guest").strip()[:20] or "Guest"
    chosen_color = data.get("color", "white")
    if chosen_color not in ("white", "black"):
        chosen_color = "white"
    other_color = "black" if chosen_color == "white" else "white"
    with lock:
        code = new_code()
        rooms[code] = {
            "board": chess.Board(),
            "players": {chosen_color: name, other_color: None},
            "sids": {chosen_color: request.sid, other_color: None},
            "moves": [],
            "last_move": None,
            "chat": [],
        }
        sid_rooms[request.sid] = code
    join_room(code)
    emit("joined_game", {"code": code, "color": chosen_color, "name": name})
    send_state(code)


@socketio.on("join_game")
def join_game(data):
    code = (data.get("code") or "").strip().upper()
    name = (data.get("name") or "Guest").strip()[:20] or "Guest"
    with lock:
        room = rooms.get(code)
        if not room:
            emit("error_message", {"message": "Room not found. Check the code."})
            return
        if all(room["sids"][side] is not None for side in ("white", "black")):
            emit("error_message", {"message": "This room already has two players."})
            return
        open_color = "white" if room["sids"]["white"] is None else "black"
        room["players"][open_color] = name
        room["sids"][open_color] = request.sid
        sid_rooms[request.sid] = code
    join_room(code)
    emit("joined_game", {"code": code, "color": open_color, "name": name})
    emit("chat_history", {"messages": room["chat"]})
    send_state(code)


@socketio.on("make_move")
def make_move(data):
    code = (data.get("code") or "").strip().upper()
    room = rooms.get(code)
    if not room:
        emit("error_message", {"message": "Room no longer exists."})
        return
    color = "white" if room["sids"]["white"] == request.sid else (
        "black" if room["sids"]["black"] == request.sid else None
    )
    if color is None:
        emit("error_message", {"message": "You are not a player in this room."})
        return
    board = room["board"]
    expected_turn = chess.WHITE if color == "white" else chess.BLACK
    if board.turn != expected_turn:
        emit("error_message", {"message": "It is not your turn."})
        return
    try:
        move = chess.Move.from_uci(data.get("uci", ""))
        if move not in board.legal_moves:
            raise ValueError("Illegal move")
        san = board.san(move)
        board.push(move)
        room["moves"].append(san)
        room["last_move"] = move.uci()
    except (ValueError, TypeError):
        emit("error_message", {"message": "That move is not legal."})
        return
    send_state(code)


@socketio.on("send_chat")
def send_chat(data):
    code = (data.get("code") or "").strip().upper()
    room = rooms.get(code)
    if not room or request.sid not in room["sids"].values():
        emit("error_message", {"message": "Only players in this room can chat."})
        return
    message = (data.get("message") or "").strip()
    if not message:
        return
    message = message[:300]
    color = "white" if room["sids"]["white"] == request.sid else "black"
    item = {
        "name": room["players"][color] or "Guest",
        "color": color,
        "message": message,
    }
    room["chat"].append(item)
    room["chat"] = room["chat"][-100:]
    socketio.emit("new_chat", item, to=code)


@socketio.on("restart_game")
def restart_game(data):
    code = (data.get("code") or "").strip().upper()
    room = rooms.get(code)
    if not room or request.sid not in room["sids"].values():
        emit("error_message", {"message": "You are not in that room."})
        return
    room["board"] = chess.Board()
    room["moves"] = []
    room["last_move"] = None
    send_state(code)


@socketio.on("leave_game")
def leave_game(data):
    code = (data.get("code") or "").strip().upper()
    room = rooms.get(code)
    if not room:
        sid_rooms.pop(request.sid, None)
        return
    color = "white" if room["sids"]["white"] == request.sid else (
        "black" if room["sids"]["black"] == request.sid else None
    )
    if color:
        room["sids"][color] = None
        room["players"][color] = None
    sid_rooms.pop(request.sid, None)
    leave_room(code)
    if all(value is None for value in room["sids"].values()):
        rooms.pop(code, None)
    else:
        socketio.emit("opponent_left", {"message": "Your friend left the room."}, to=code)
        send_state(code)


@socketio.on("disconnect")
def disconnect():
    code = sid_rooms.pop(request.sid, None)
    if not code:
        return
    room = rooms.get(code)
    if not room:
        return
    color = "white" if room["sids"]["white"] == request.sid else (
        "black" if room["sids"]["black"] == request.sid else None
    )
    if color:
        room["sids"][color] = None
        room["players"][color] = None
    if all(value is None for value in room["sids"].values()):
        rooms.pop(code, None)
    else:
        socketio.emit("opponent_left", {"message": "Your friend disconnected."}, to=code)
        send_state(code)


# if __name__ == "__main__":
#     print("ChessMate is starting...")
#     print("Open http://127.0.0.1:5000 in your browser")
#     socketio.run(app, host="127.0.0.1", port=5000, debug=True, allow_unsafe_werkzeug=True)
import os
# ...
if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    print("ChessMate is starting...")
    print(f"Open http://0.0.0.0:{port} in your browser")
    socketio.run(app, host="0.0.0.0", port=port, debug=False, allow_unsafe_werkzeug=True)
