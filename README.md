# ChessMate — Python Multiplayer Chess MVP

A private-room chess game built with **Python Flask**, **Flask-SocketIO**, and **python-chess**. The frontend is plain HTML, CSS, and JavaScript.

## Requirements

- Python 3.9 or newer
- pip
- Internet connection for the Socket.IO and chess.js browser libraries loaded from CDNs

## 1. Open the project

Extract the ZIP, open the `chessmate-python` folder in VS Code, then open **Terminal → New Terminal**.

## 2. Create a virtual environment (recommended)

Windows PowerShell:
```powershell
py -m venv .venv
.venv\Scripts\Activate.ps1
```

If PowerShell blocks activation, run:
```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.venv\Scripts\Activate.ps1
```

Windows Command Prompt:
```bat
py -m venv .venv
.venv\Scripts\activate.bat
```

macOS / Linux:
```bash
python3 -m venv .venv
source .venv/bin/activate
```

## 3. Install Python libraries

```bash
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

## 4. Start the app

Windows:
```bash
py app.py
```

macOS / Linux:
```bash
python3 app.py
```

Open **http://127.0.0.1:5000** in your browser.

## 5. Play with a friend

1. Open the page and enter a display name.
2. Click **Create a room**.
3. Copy the six-character room code and send it to your friend.
4. Your friend opens the same website, enters their name and the room code, then clicks **Join**.
5. White moves first. The server checks every move using python-chess and sends the updated position to both players.

For a quick local test, open two browser windows (or one normal and one incognito window) at `http://127.0.0.1:5000`.

## Notes about this MVP

- Rooms and games are stored in memory. Restarting the Python server clears all rooms.
- This is designed for local development. To let friends connect from different networks, deploy the app to a public Python hosting service and configure its WebSocket support.
- For production, set a strong `SECRET_KEY`, restrict CORS to your own domain, use a production WSGI server compatible with your Socket.IO async mode, and add persistent storage / reconnect handling.
- The browser loads Socket.IO client and chess.js from public CDNs. The authoritative legality check is performed by python-chess on the server.
- Pawn promotion currently defaults to a queen in the UI. Server-side move validation remains authoritative.
