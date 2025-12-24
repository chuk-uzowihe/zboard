const { MAP_WIDTH, MAP_HEIGHT, cloneState } = require('./GameState');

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

// Piece stats (damage defaults to 1)
const PIECE_STATS = {
  'character': { hp: 1, moveRange: 1, damage: 1, ranged: false }, // King - moves 1 square
  'archer': { hp: 1, moveRange: 2, damage: 1, ranged: true, rangedRange: 8 },
  'knight': { hp: 1, moveRange: 5, damage: 1, ranged: false },
  'farmer': { hp: 1, moveRange: 2, damage: 1, ranged: false },
  'lumberjack': { hp: 1, moveRange: 2, damage: 1, ranged: false },
  'miner': { hp: 1, moveRange: 2, damage: 1, ranged: false },
  'fisher': { hp: 1, moveRange: 2, damage: 1, ranged: false }
};

/**
 * Get stats for a piece type
 */
function getPieceStats(type) {
  return PIECE_STATS[type] || { hp: 1, moveRange: 2, ranged: false };
}

/**
 * Parse sell command: "sell N resource"
 */
function parseSellCommand(command) {
  const match = command.match(/^sell (\d+) (wood|iron|fish|food)$/);
  if (match) {
    return { type: 'sell', amount: parseInt(match[1]), resource: match[2] };
  }
  return null;
}

/**
 * Calculate Manhattan distance
 */
function distance(x1, y1, x2, y2) {
  return Math.abs(x1 - x2) + Math.abs(y1 - y2);
}

/**
 * Check if target is in piece's movement range
 */
function isInRange(piece, targetX, targetY) {
  return distance(piece.x, piece.y, targetX, targetY) <= piece.moveRange;
}

/**
 * Get player's character piece
 */
function getCharacter(state, player) {
  return state.pieces.find(p => p.type === 'character' && p.owner === player);
}

/**
 * Check line of sight (for ranged attacks)
 */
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

/**
 * Check if position is within map bounds
 */
function isValidPosition(x, y) {
  return x >= 0 && x < MAP_WIDTH && y >= 0 && y < MAP_HEIGHT;
}

/**
 * Check if position is occupied by piece or building
 */
function isOccupied(state, x, y, excludePieceId = null) {
  return state.pieces.some(p => p.x === x && p.y === y && p.id !== excludePieceId) ||
         state.buildings.some(b => b.x === x && b.y === y);
}

/**
 * Check if a piece can attack a position
 * For ranged: must have line of sight and be within range
 * For melee: must be adjacent (distance 1)
 */
function canAttackPosition(state, piece, targetX, targetY) {
  if (piece.ranged) {
    if (!hasLineOfSight(state, piece.x, piece.y, targetX, targetY)) return false;
    return distance(piece.x, piece.y, targetX, targetY) <= (piece.rangedRange || 8);
  } else {
    // Melee - must be adjacent
    return distance(piece.x, piece.y, targetX, targetY) === 1;
  }
}

/**
 * Calculate total available damage from friendly pieces that can attack a position
 * This is used for the new capture mechanic where multiple pieces
 * must combine damage to capture high-HP targets
 */
function getAvailableDamageAtPosition(state, player, targetX, targetY) {
  let totalDamage = 0;
  const piecesInPosition = [];

  for (const piece of state.pieces) {
    if (piece.owner !== player) continue;

    if (canAttackPosition(state, piece, targetX, targetY)) {
      const damage = piece.damage || 1;
      totalDamage += damage;
      piecesInPosition.push({ piece, damage });
    }
  }

  return { totalDamage, piecesInPosition };
}

/**
 * Process a move action (piece movement/capture)
 * NEW CAPTURE MECHANIC:
 * - To capture a piece with N HP, you need pieces with combined damage >= N
 * - All pieces contributing damage must be in position to attack
 * - One piece does the actual capture/move, others just need to be threatening
 * - No HP reduction - pieces either die or survive
 * Returns: { success, reason?, captured?, destroyed?, assistingPieces? }
 */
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
    const targetHp = targetPiece.hp || 1;

    // Calculate available damage from all pieces in position to attack
    const { totalDamage, piecesInPosition } = getAvailableDamageAtPosition(state, player, targetX, targetY);

    if (totalDamage < targetHp) {
      return {
        success: false,
        reason: `Need ${targetHp} damage to capture (have ${totalDamage} in position)`
      };
    }

    // Capture succeeds - remove target piece
    state.pieces = state.pieces.filter(p => p.id !== targetPiece.id);
    piece.x = targetX;
    piece.y = targetY;

    // Check win condition
    if (targetPiece.type === 'character') {
      state.winner = player;
      state.phase = 'ended';
    }

    return {
      success: true,
      captured: targetPiece,
      assistingPieces: piecesInPosition.filter(p => p.piece.id !== piece.id)
    };
  }

  if (targetBuilding) {
    const targetHp = targetBuilding.hp || 1;

    // Calculate available damage
    const { totalDamage, piecesInPosition } = getAvailableDamageAtPosition(state, player, targetX, targetY);

    if (totalDamage < targetHp) {
      return {
        success: false,
        reason: `Need ${targetHp} damage to destroy (have ${totalDamage} in position)`
      };
    }

    state.buildings = state.buildings.filter(b => b.id !== targetBuilding.id);
    piece.x = targetX;
    piece.y = targetY;
    return {
      success: true,
      destroyed: targetBuilding,
      assistingPieces: piecesInPosition.filter(p => p.piece.id !== piece.id)
    };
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

/**
 * Process an attack action (ranged capture)
 * NEW CAPTURE MECHANIC:
 * - Attack is now used for ranged captures (piece doesn't move)
 * - Same rules as move capture: need combined damage >= target HP
 * - Attacker must be in position to attack (ranged: LOS + range, melee: adjacent)
 * Returns: { success, reason?, killed?, destroyed?, assistingPieces? }
 */
function processAttack(state, player, selectedPiece, targetX, targetY) {
  const piece = state.pieces.find(p => p.id === selectedPiece && p.owner === player);
  if (!piece) return { success: false, reason: 'Invalid piece' };

  const targetPiece = state.pieces.find(p => p.x === targetX && p.y === targetY && p.owner !== player);
  const targetBuilding = state.buildings.find(b => b.x === targetX && b.y === targetY && b.owner !== player);

  if (!targetPiece && !targetBuilding) {
    return { success: false, reason: 'No target' };
  }

  // Check if this piece can attack the position
  if (!canAttackPosition(state, piece, targetX, targetY)) {
    if (piece.ranged) {
      return { success: false, reason: 'No line of sight or out of range' };
    } else {
      return { success: false, reason: 'Must be adjacent to attack' };
    }
  }

  if (targetPiece) {
    const targetHp = targetPiece.hp || 1;

    // Calculate available damage from all pieces in position
    const { totalDamage, piecesInPosition } = getAvailableDamageAtPosition(state, player, targetX, targetY);

    if (totalDamage < targetHp) {
      return {
        success: false,
        reason: `Need ${targetHp} damage to capture (have ${totalDamage} in position)`
      };
    }

    // Capture succeeds - remove target (attacker stays in place)
    state.pieces = state.pieces.filter(p => p.id !== targetPiece.id);

    if (targetPiece.type === 'character') {
      state.winner = player;
      state.phase = 'ended';
    }

    return {
      success: true,
      killed: targetPiece,
      assistingPieces: piecesInPosition.filter(p => p.piece.id !== piece.id)
    };
  }

  if (targetBuilding) {
    const targetHp = targetBuilding.hp || 1;

    const { totalDamage, piecesInPosition } = getAvailableDamageAtPosition(state, player, targetX, targetY);

    if (totalDamage < targetHp) {
      return {
        success: false,
        reason: `Need ${targetHp} damage to destroy (have ${totalDamage} in position)`
      };
    }

    state.buildings = state.buildings.filter(b => b.id !== targetBuilding.id);
    return {
      success: true,
      destroyed: targetBuilding,
      assistingPieces: piecesInPosition.filter(p => p.piece.id !== piece.id)
    };
  }

  return { success: false, reason: 'No target' };
}

/**
 * Process a text action (summon, build, equip, gather, sell)
 * Returns: { success, reason?, forfeit?, retry?, summoned?, built?, equipped?, gathered?, sold? }
 */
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
      damage: stats.damage || 1,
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

/**
 * End turn and switch to next player
 */
function endTurn(state) {
  state.currentTurn = state.currentTurn === 1 ? 2 : 1;
  state.turnStartTime = Date.now();
}

/**
 * Parse a position string like "a1", "b2", "t16" etc.
 * Uses chess-like notation: columns a-t (for 20 wide), rows 1-16
 * Returns { x, y } or null if invalid
 */
function parsePosition(posStr) {
  const match = posStr.toLowerCase().match(/^([a-t])(\d{1,2})$/);
  if (!match) return null;

  const col = match[1].charCodeAt(0) - 'a'.charCodeAt(0); // a=0, b=1, etc.
  const row = parseInt(match[2]) - 1; // 1-based to 0-based

  if (col < 0 || col >= MAP_WIDTH || row < 0 || row >= MAP_HEIGHT) {
    return null;
  }

  return { x: col, y: row };
}

/**
 * Convert x,y position to notation string like "a1", "b2", etc.
 */
function positionToNotation(x, y) {
  const col = String.fromCharCode('a'.charCodeAt(0) + x);
  const row = y + 1;
  return `${col}${row}`;
}

/**
 * Parse and execute a text command
 * Formats:
 *   - "position1 position2" - move piece from position1 to position2
 *   - "position1 action" - piece at position1 performs action
 *   - "position2 action" - action targeting position2 (nearby piece auto-selected)
 *   - "action" - global action (future)
 * Returns: { success, reason?, result?, type? }
 */
function processTextCommand(state, player, command) {
  const parts = command.trim().toLowerCase().split(/\s+/);

  if (parts.length === 0 || !parts[0]) {
    return { success: false, reason: 'Empty command' };
  }

  // Try to parse first part as position
  const pos1 = parsePosition(parts[0]);

  if (pos1 && parts.length >= 2) {
    // First part is a position
    const pos2 = parsePosition(parts[1]);

    if (pos2) {
      // Format: "position1 position2" - move from pos1 to pos2
      const piece = state.pieces.find(p => p.x === pos1.x && p.y === pos1.y && p.owner === player);
      if (!piece) {
        return { success: false, reason: `No piece at ${parts[0]}` };
      }

      // Check if target has enemy - this is a capture/move
      const targetPiece = state.pieces.find(p => p.x === pos2.x && p.y === pos2.y && p.owner !== player);
      const targetBuilding = state.buildings.find(b => b.x === pos2.x && b.y === pos2.y && b.owner !== player);

      if (targetPiece || targetBuilding) {
        // This is a capture attempt - use move for melee pieces, attack for ranged
        if (piece.ranged && distance(piece.x, piece.y, pos2.x, pos2.y) > 1) {
          const result = processAttack(state, player, piece.id, pos2.x, pos2.y);
          return { ...result, type: 'attack', piece, from: pos1, to: pos2 };
        } else {
          const result = processMove(state, player, piece.id, pos2.x, pos2.y);
          return { ...result, type: 'move', piece, from: pos1, to: pos2 };
        }
      } else {
        // Simple move
        const result = processMove(state, player, piece.id, pos2.x, pos2.y);
        return { ...result, type: 'move', piece, from: pos1, to: pos2 };
      }
    } else {
      // Format: "position1 action" - piece at position1 does action
      const actionName = parts.slice(1).join(' ');
      const piece = state.pieces.find(p => p.x === pos1.x && p.y === pos1.y && p.owner === player);
      if (!piece) {
        return { success: false, reason: `No piece at ${parts[0]}` };
      }
      const result = processAction(state, player, piece.id, pos1.x, pos1.y, actionName);
      return { ...result, type: 'action', piece, at: pos1, action: actionName };
    }
  }

  // Try format: "position action" where position is target for action
  if (parts.length >= 2) {
    const targetPos = parsePosition(parts[0]);
    if (targetPos) {
      const actionName = parts.slice(1).join(' ');

      // Find a piece that can perform this action at target position
      // For summon/build, use character; for gather, find appropriate worker
      const character = getCharacter(state, player);

      if (character && isInRange(character, targetPos.x, targetPos.y)) {
        const result = processAction(state, player, character.id, targetPos.x, targetPos.y, actionName);
        return { ...result, type: 'action', piece: character, target: targetPos, action: actionName };
      }

      return { success: false, reason: `No piece in range to perform ${actionName} at ${parts[0]}` };
    }
  }

  // Try as global action (single word or phrase)
  const actionName = parts.join(' ');

  // Check if it's a known move
  if (MOVES[actionName]) {
    // This is an action that needs a target position
    return { success: false, reason: `${actionName} requires a target position`, retry: true };
  }

  // Check sell command
  const sellCmd = parseSellCommand(actionName);
  if (sellCmd) {
    const resources = state.resources[player];
    if (resources[sellCmd.resource] >= sellCmd.amount) {
      resources[sellCmd.resource] -= sellCmd.amount;
      resources.coins += sellCmd.amount;
      return { success: true, type: 'sell', sold: sellCmd };
    }
    return { success: false, reason: 'Not enough resources' };
  }

  return { success: false, reason: `Unknown command: ${command}`, forfeit: true };
}

module.exports = {
  MOVES,
  PIECE_STATS,
  getPieceStats,
  parseSellCommand,
  distance,
  isInRange,
  getCharacter,
  hasLineOfSight,
  isValidPosition,
  isOccupied,
  canAttackPosition,
  getAvailableDamageAtPosition,
  processMove,
  processAttack,
  processAction,
  endTurn,
  parsePosition,
  positionToNotation,
  processTextCommand
};
