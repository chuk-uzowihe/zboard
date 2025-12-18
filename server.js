const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

// Import game engine
const {
  createInitialGameState,
  TIMER_SECONDS,
  processMove,
  processAttack,
  processAction,
  endTurn,
  processTextCommand,
  positionToNotation
} = require('./src/engine');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(path.join(__dirname, 'public')));

// Game rooms storage
const rooms = new Map();

wss.on('connection', (ws) => {
  let currentRoom = null;
  let playerNumber = null;

  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);

      switch (data.type) {
        case 'create': {
          const roomId = uuidv4().slice(0, 8);
          const gameState = createInitialGameState(roomId);
          rooms.set(roomId, {
            state: gameState,
            players: [ws],
            timerInterval: null
          });
          currentRoom = roomId;
          playerNumber = 1;
          ws.send(JSON.stringify({
            type: 'created',
            roomId,
            player: 1,
            state: gameState
          }));
          break;
        }

        case 'join': {
          const room = rooms.get(data.roomId);
          if (!room) {
            ws.send(JSON.stringify({ type: 'error', message: 'Room not found' }));
            return;
          }
          if (room.players.length >= 2) {
            ws.send(JSON.stringify({ type: 'error', message: 'Room full' }));
            return;
          }
          room.players.push(ws);
          currentRoom = data.roomId;
          playerNumber = 2;
          room.state.phase = 'playing';
          room.state.turnStartTime = Date.now();

          // Start timer
          room.timerInterval = setInterval(() => {
            const currentPlayer = room.state.currentTurn;
            room.state.timers[currentPlayer] -= 1;

            if (room.state.timers[currentPlayer] <= 0) {
              room.state.winner = currentPlayer === 1 ? 2 : 1;
              room.state.phase = 'ended';
              clearInterval(room.timerInterval);
              broadcast(room, { type: 'timeout', winner: room.state.winner, state: room.state });
            }
          }, 1000);

          ws.send(JSON.stringify({
            type: 'joined',
            roomId: data.roomId,
            player: 2,
            state: room.state
          }));
          room.players[0].send(JSON.stringify({
            type: 'opponent_joined',
            state: room.state
          }));
          break;
        }

        case 'move': {
          const room = rooms.get(currentRoom);
          if (!room || room.state.currentTurn !== playerNumber) return;
          if (room.state.phase !== 'playing') return;

          const result = processMove(room.state, playerNumber, data.pieceId, data.x, data.y);
          if (result.success) {
            endTurn(room.state);
            broadcast(room, { type: 'moved', result, state: room.state });
          } else {
            ws.send(JSON.stringify({ type: 'move_failed', reason: result.reason }));
          }
          break;
        }

        case 'attack': {
          const room = rooms.get(currentRoom);
          if (!room || room.state.currentTurn !== playerNumber) return;
          if (room.state.phase !== 'playing') return;

          const result = processAttack(room.state, playerNumber, data.pieceId, data.x, data.y);
          if (result.success) {
            endTurn(room.state);
            broadcast(room, { type: 'attacked', result, state: room.state });
          } else {
            ws.send(JSON.stringify({ type: 'attack_failed', reason: result.reason }));
          }
          break;
        }

        case 'action': {
          const room = rooms.get(currentRoom);
          if (!room || room.state.currentTurn !== playerNumber) return;
          if (room.state.phase !== 'playing') return;

          const result = processAction(room.state, playerNumber, data.pieceId, data.x, data.y, data.command);
          if (result.success) {
            endTurn(room.state);
            broadcast(room, { type: 'action_complete', result, state: room.state });
          } else if (result.forfeit) {
            // Bad move, forfeit turn
            endTurn(room.state);
            broadcast(room, { type: 'turn_forfeit', reason: result.reason, state: room.state });
          } else if (result.retry) {
            ws.send(JSON.stringify({ type: 'action_retry', reason: result.reason }));
          } else {
            ws.send(JSON.stringify({ type: 'action_failed', reason: result.reason }));
          }
          break;
        }

        case 'text': {
          // Text-based command input (first-class citizen move system)
          // Formats: "a1 b2" (move), "a1 archer" (summon), "sell 5 wood", etc.
          const room = rooms.get(currentRoom);
          if (!room || room.state.currentTurn !== playerNumber) return;
          if (room.state.phase !== 'playing') return;

          const result = processTextCommand(room.state, playerNumber, data.command);
          if (result.success) {
            endTurn(room.state);
            broadcast(room, { type: 'text_complete', result, command: data.command, state: room.state });
          } else if (result.forfeit) {
            // Invalid command, forfeit turn
            endTurn(room.state);
            broadcast(room, { type: 'turn_forfeit', reason: result.reason, command: data.command, state: room.state });
          } else if (result.retry) {
            ws.send(JSON.stringify({ type: 'text_retry', reason: result.reason, command: data.command }));
          } else {
            ws.send(JSON.stringify({ type: 'text_failed', reason: result.reason, command: data.command }));
          }
          break;
        }
      }
    } catch (e) {
      console.error('Error processing message:', e);
    }
  });

  ws.on('close', () => {
    if (currentRoom) {
      const room = rooms.get(currentRoom);
      if (room) {
        if (room.timerInterval) clearInterval(room.timerInterval);
        room.players = room.players.filter(p => p !== ws);
        if (room.players.length === 0) {
          rooms.delete(currentRoom);
        } else {
          broadcast(room, { type: 'opponent_left' });
        }
      }
    }
  });
});

function broadcast(room, message) {
  const msg = JSON.stringify(message);
  room.players.forEach(p => {
    if (p.readyState === WebSocket.OPEN) {
      p.send(msg);
    }
  });
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
