const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(path.join(__dirname, 'public')));

// Game rooms storage
const rooms = new Map();

// Game constants
const MAP_WIDTH = 40;
const MAP_HEIGHT = 20;
const STARTING_WOOD = 10;
const STARTING_COINS = 25;
const TIMER_SECONDS = 300; // 5 minutes per player

function createInitialGameState(roomId) {
  // Generate terrain map
  const terrain = [];
  for (let y = 0; y < MAP_HEIGHT; y++) {
    const row = [];
    for (let x = 0; x < MAP_WIDTH; x++) {
      // Ocean on bottom (y = MAP_HEIGHT - 1 to MAP_HEIGHT - 3)
      if (y >= MAP_HEIGHT - 3) {
        row.push('ocean');
      }
      // Forest on top (y = 0 to 2)
      else if (y <= 2) {
        row.push('forest');
      }
      // Mountains scattered in middle
      else if ((x + y) % 13 === 0 && y > 5 && y < MAP_HEIGHT - 5) {
        row.push('mountain');
      }
      // Grass everywhere else
      else {
        row.push('grass');
      }
    }
    terrain.push(row);
  }

  return {
    roomId,
    terrain,
    pieces: [
      // Player 1 character starts on left side
      {
        id: 'p1-char',
        type: 'character',
        owner: 1,
        x: 3,
        y: Math.floor(MAP_HEIGHT / 2),
        hp: 1,
        maxHp: 1,
        moveRange: 3,
        hasHorse: false
      },
      // Player 2 character starts on right side
      {
        id: 'p2-char',
        type: 'character',
        owner: 2,
        x: MAP_WIDTH - 4,
        y: Math.floor(MAP_HEIGHT / 2),
        hp: 1,
        maxHp: 1,
        moveRange: 3,
        hasHorse: false
      }
    ],
    buildings: [],
    resources: {
      1: { wood: STARTING_WOOD, coins: STARTING_COINS, iron: 0, fish: 0, food: 0 },
      2: { wood: STARTING_WOOD, coins: STARTING_COINS, iron: 0, fish: 0, food: 0 }
    },
    gatherProgress: {
      1: { wood: 0, iron: 0, fish: 0, food: 0 },
      2: { wood: 0, iron: 0, fish: 0, food: 0 }
    },
    currentTurn: 1,
    timers: {
      1: TIMER_SECONDS,
      2: TIMER_SECONDS
    },
    turnStartTime: null,
    winner: null,
    phase: 'waiting' // waiting, playing, ended
  };
}

// Move definitions
const MOVES = {
  // Summons (cost in coins unless specified)
  'archer': { type: 'summon', piece: 'archer', cost: { coins: 1 } },
  'knight': { type: 'summon', piece: 'knight', cost: { coins: 2 } },
  'farmer': { type: 'summon', piece: 'farmer', cost: { coins: 1 } },
  'lumberjack': { type: 'summon', piece: 'lumberjack', cost: { coins: 1 } },
  'miner': { type: 'summon', piece: 'miner', cost: { coins: 1 } },
  'fisher': { type: 'summon', piece: 'fisher', cost: { coins: 1 } },

  // Buildings
  'wall': { type: 'build', building: 'wall', cost: { wood: 1 }, hp: 3 },
  'farm': { type: 'build', building: 'farm', cost: { wood: 3 }, hp: 2 },
  'mine': { type: 'build', building: 'mine', cost: { wood: 2, iron: 1 }, hp: 2 },
  'fishing hut': { type: 'build', building: 'fishing hut', cost: { wood: 2 }, hp: 2 },

  // Equipment
  'iron armor': { type: 'equip', equipment: 'armor', cost: { iron: 2 }, hpBonus: 1 },
  'horse': { type: 'equip', equipment: 'horse', cost: { food: 1 }, moveBonus: 2, requiresPiece: 'knight' },

  // Gather actions
  'chop': { type: 'gather', resource: 'wood', terrain: 'forest' },
  'dig': { type: 'gather', resource: 'iron', terrain: 'mountain', gatherBuilding: 'mine' },
  'fish': { type: 'gather', resource: 'fish', terrain: 'ocean', gatherBuilding: 'fishing hut' },
  'harvest': { type: 'gather', resource: 'food', requiresBuilding: 'farm', gatherBuilding: 'farm' }
};

// Sell pattern: "sell N resource"
function parseSellCommand(command) {
  const match = command.match(/^sell (\d+) (wood|iron|fish|food)$/);
  if (match) {
    return { type: 'sell', amount: parseInt(match[1]), resource: match[2] };
  }
  return null;
}

function getPieceStats(type) {
  const stats = {
    'character': { hp: 1, moveRange: 3, ranged: false },
    'archer': { hp: 1, moveRange: 2, ranged: true, rangedRange: 8 },
    'knight': { hp: 1, moveRange: 5, ranged: false },
    'farmer': { hp: 1, moveRange: 2, ranged: false },
    'lumberjack': { hp: 1, moveRange: 2, ranged: false },
    'miner': { hp: 1, moveRange: 2, ranged: false },
    'fisher': { hp: 1, moveRange: 2, ranged: false }
  };
  return stats[type] || { hp: 1, moveRange: 2, ranged: false };
}

function distance(x1, y1, x2, y2) {
  return Math.abs(x1 - x2) + Math.abs(y1 - y2); // Manhattan distance
}

function isInRange(piece, targetX, targetY) {
  return distance(piece.x, piece.y, targetX, targetY) <= piece.moveRange;
}

function getCharacter(state, player) {
  return state.pieces.find(p => p.type === 'character' && p.owner === player);
}

function hasLineOfSight(state, fromX, fromY, toX, toY) {
  // Must be in straight line (rook movement)
  if (fromX !== toX && fromY !== toY) return false;

  const dx = Math.sign(toX - fromX);
  const dy = Math.sign(toY - fromY);

  let x = fromX + dx;
  let y = fromY + dy;

  while (x !== toX || y !== toY) {
    // Check for blocking pieces
    if (state.pieces.some(p => p.x === x && p.y === y)) return false;
    // Check for blocking buildings
    if (state.buildings.some(b => b.x === x && b.y === y)) return false;
    x += dx;
    y += dy;
  }

  return true;
}

function isValidPosition(x, y) {
  return x >= 0 && x < MAP_WIDTH && y >= 0 && y < MAP_HEIGHT;
}

function isOccupied(state, x, y, excludePieceId = null) {
  return state.pieces.some(p => p.x === x && p.y === y && p.id !== excludePieceId) ||
         state.buildings.some(b => b.x === x && b.y === y);
}

function processMove(state, player, selectedPiece, targetX, targetY) {
  const piece = state.pieces.find(p => p.id === selectedPiece && p.owner === player);
  if (!piece) return { success: false, reason: 'Invalid piece' };

  if (!isValidPosition(targetX, targetY)) {
    return { success: false, reason: 'Invalid position' };
  }

  if (!isInRange(piece, targetX, targetY)) {
    return { success: false, reason: 'Out of range' };
  }

  // Check if target has enemy piece (capture)
  const targetPiece = state.pieces.find(p => p.x === targetX && p.y === targetY && p.owner !== player);
  const targetBuilding = state.buildings.find(b => b.x === targetX && b.y === targetY && b.owner !== player);

  if (targetPiece) {
    // Capture
    if (targetPiece.hp > 1) {
      return { success: false, reason: 'Must attack first to reduce HP' };
    }
    // Remove captured piece
    state.pieces = state.pieces.filter(p => p.id !== targetPiece.id);
    piece.x = targetX;
    piece.y = targetY;

    // Check win condition
    if (targetPiece.type === 'character') {
      state.winner = player;
      state.phase = 'ended';
    }
    return { success: true, captured: targetPiece };
  }

  if (targetBuilding) {
    if (targetBuilding.hp > 1) {
      return { success: false, reason: 'Must attack first to reduce HP' };
    }
    state.buildings = state.buildings.filter(b => b.id !== targetBuilding.id);
    piece.x = targetX;
    piece.y = targetY;
    return { success: true, destroyed: targetBuilding };
  }

  // Check if blocked by own piece/building
  if (isOccupied(state, targetX, targetY)) {
    return { success: false, reason: 'Position occupied' };
  }

  // Simple move
  piece.x = targetX;
  piece.y = targetY;
  return { success: true };
}

function processAttack(state, player, selectedPiece, targetX, targetY) {
  const piece = state.pieces.find(p => p.id === selectedPiece && p.owner === player);
  if (!piece) return { success: false, reason: 'Invalid piece' };

  const targetPiece = state.pieces.find(p => p.x === targetX && p.y === targetY && p.owner !== player);
  const targetBuilding = state.buildings.find(b => b.x === targetX && b.y === targetY && b.owner !== player);

  if (!targetPiece && !targetBuilding) {
    return { success: false, reason: 'No target' };
  }

  // Check if ranged attack
  if (piece.ranged) {
    if (!hasLineOfSight(state, piece.x, piece.y, targetX, targetY)) {
      return { success: false, reason: 'No line of sight' };
    }
    const dist = distance(piece.x, piece.y, targetX, targetY);
    if (dist > (piece.rangedRange || 8)) {
      return { success: false, reason: 'Out of range' };
    }
  } else {
    // Melee attack - must be adjacent (within move range and adjacent)
    if (!isInRange(piece, targetX, targetY) || distance(piece.x, piece.y, targetX, targetY) > 1) {
      return { success: false, reason: 'Must be adjacent to attack' };
    }
  }

  if (targetPiece) {
    targetPiece.hp -= 1;
    if (targetPiece.hp <= 0) {
      state.pieces = state.pieces.filter(p => p.id !== targetPiece.id);
      if (targetPiece.type === 'character') {
        state.winner = player;
        state.phase = 'ended';
      }
      return { success: true, killed: targetPiece };
    }
    return { success: true, damaged: targetPiece };
  }

  if (targetBuilding) {
    targetBuilding.hp -= 1;
    if (targetBuilding.hp <= 0) {
      state.buildings = state.buildings.filter(b => b.id !== targetBuilding.id);
      return { success: true, destroyed: targetBuilding };
    }
    return { success: true, damaged: targetBuilding };
  }

  return { success: false, reason: 'No target' };
}

function processAction(state, player, selectedPiece, targetX, targetY, command) {
  const character = getCharacter(state, player);
  if (!character) return { success: false, reason: 'No character' };

  const resources = state.resources[player];
  const gatherProgress = state.gatherProgress[player];

  // Check sell command
  const sellCmd = parseSellCommand(command);
  if (sellCmd) {
    if (resources[sellCmd.resource] >= sellCmd.amount) {
      resources[sellCmd.resource] -= sellCmd.amount;
      resources.coins += sellCmd.amount;
      return { success: true, sold: sellCmd };
    }
    return { success: false, reason: 'Not enough resources' };
  }

  const move = MOVES[command];
  if (!move) {
    return { success: false, reason: 'Unknown move', forfeit: true };
  }

  // Check costs
  if (move.cost) {
    for (const [resource, amount] of Object.entries(move.cost)) {
      if ((resources[resource] || 0) < amount) {
        return { success: false, reason: 'Not enough resources', forfeit: true };
      }
    }
  }

  // Process by type
  if (move.type === 'summon') {
    // Must be within character's range
    if (!isInRange(character, targetX, targetY)) {
      return { success: false, reason: 'Too far from character', retry: true };
    }
    if (isOccupied(state, targetX, targetY)) {
      return { success: false, reason: 'Position occupied', retry: true };
    }
    if (!isValidPosition(targetX, targetY)) {
      return { success: false, reason: 'Invalid position', retry: true };
    }

    // Deduct costs
    for (const [resource, amount] of Object.entries(move.cost)) {
      resources[resource] -= amount;
    }

    const stats = getPieceStats(move.piece);
    const newPiece = {
      id: `p${player}-${move.piece}-${Date.now()}`,
      type: move.piece,
      owner: player,
      x: targetX,
      y: targetY,
      hp: stats.hp,
      maxHp: stats.hp,
      moveRange: stats.moveRange,
      ranged: stats.ranged,
      rangedRange: stats.rangedRange
    };
    state.pieces.push(newPiece);
    return { success: true, summoned: newPiece };
  }

  if (move.type === 'build') {
    if (!isInRange(character, targetX, targetY)) {
      return { success: false, reason: 'Too far from character', retry: true };
    }
    if (isOccupied(state, targetX, targetY)) {
      return { success: false, reason: 'Position occupied', retry: true };
    }

    for (const [resource, amount] of Object.entries(move.cost)) {
      resources[resource] -= amount;
    }

    const newBuilding = {
      id: `b${player}-${move.building}-${Date.now()}`,
      type: move.building,
      owner: player,
      x: targetX,
      y: targetY,
      hp: move.hp,
      maxHp: move.hp
    };
    state.buildings.push(newBuilding);
    return { success: true, built: newBuilding };
  }

  if (move.type === 'equip') {
    const piece = state.pieces.find(p => p.id === selectedPiece && p.owner === player);
    if (!piece) return { success: false, reason: 'No piece selected', forfeit: true };

    if (move.requiresPiece && piece.type !== move.requiresPiece) {
      return { success: false, reason: `Requires ${move.requiresPiece}`, forfeit: true };
    }

    for (const [resource, amount] of Object.entries(move.cost)) {
      resources[resource] -= amount;
    }

    if (move.hpBonus) {
      piece.maxHp += move.hpBonus;
      piece.hp += move.hpBonus;
    }
    if (move.moveBonus) {
      piece.moveRange += move.moveBonus;
      piece.hasHorse = true;
    }
    return { success: true, equipped: move.equipment };
  }

  if (move.type === 'gather') {
    const piece = state.pieces.find(p => p.id === selectedPiece && p.owner === player);
    if (!piece) return { success: false, reason: 'No piece selected', forfeit: true };

    // Check terrain requirement
    if (move.terrain) {
      const terrain = state.terrain[piece.y][piece.x];
      if (terrain !== move.terrain) {
        return { success: false, reason: `Must be on ${move.terrain}`, forfeit: true };
      }
    }

    // Check building requirement
    if (move.requiresBuilding) {
      const onBuilding = state.buildings.some(
        b => b.x === piece.x && b.y === piece.y && b.type === move.requiresBuilding && b.owner === player
      );
      if (!onBuilding) {
        return { success: false, reason: `Must be on ${move.requiresBuilding}`, forfeit: true };
      }
    }

    // Check for nearby building bonus
    let gatherRate = 1;
    if (move.gatherBuilding) {
      const nearbyBuilding = state.buildings.some(
        b => distance(piece.x, piece.y, b.x, b.y) <= 2 && b.type === move.gatherBuilding && b.owner === player
      );
      if (nearbyBuilding) {
        gatherRate = 2;
      }
    }

    gatherProgress[move.resource] += gatherRate;
    if (gatherProgress[move.resource] >= 8) {
      gatherProgress[move.resource] -= 8;
      resources[move.resource] += 1;
      return { success: true, gathered: move.resource, complete: true };
    }
    return { success: true, gathered: move.resource, progress: gatherProgress[move.resource] };
  }

  return { success: false, reason: 'Invalid move type', forfeit: true };
}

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
            const elapsed = (Date.now() - room.state.turnStartTime) / 1000;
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
            endTurn(room);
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
            endTurn(room);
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
            endTurn(room);
            broadcast(room, { type: 'action_complete', result, state: room.state });
          } else if (result.forfeit) {
            // Bad move, forfeit turn
            endTurn(room);
            broadcast(room, { type: 'turn_forfeit', reason: result.reason, state: room.state });
          } else if (result.retry) {
            ws.send(JSON.stringify({ type: 'action_retry', reason: result.reason }));
          } else {
            ws.send(JSON.stringify({ type: 'action_failed', reason: result.reason }));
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

function endTurn(room) {
  room.state.currentTurn = room.state.currentTurn === 1 ? 2 : 1;
  room.state.turnStartTime = Date.now();
}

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
