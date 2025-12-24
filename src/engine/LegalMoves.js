const { MAP_WIDTH, MAP_HEIGHT } = require('./GameState');
const Targeting = require('./Targeting');
const Data = require('../data');

/**
 * Action types for legal moves
 */
const ActionType = {
  MOVE: 'move',           // Move a piece
  ATTACK: 'attack',       // Attack (melee or ranged)
  SUMMON: 'summon',       // Summon a new piece
  BUILD: 'build',         // Build a building
  GATHER: 'gather',       // Gather resources
  EQUIP: 'equip',         // Equip item to piece
  SELL: 'sell',           // Sell resources
  ABILITY: 'ability'      // Use a special ability
};

/**
 * Create an action object
 */
function createAction(type, data) {
  return {
    type,
    ...data
  };
}

/**
 * Get all legal movement actions for a piece
 */
function getMovementActions(state, piece) {
  const actions = [];
  const range = piece.moveRange || 3;

  for (let dy = -range; dy <= range; dy++) {
    for (let dx = -range; dx <= range; dx++) {
      if (dx === 0 && dy === 0) continue;

      const targetX = piece.x + dx;
      const targetY = piece.y + dy;

      // Check bounds
      if (!Targeting.isValidPosition(targetX, targetY)) continue;

      // Check Manhattan distance
      if (Math.abs(dx) + Math.abs(dy) > range) continue;

      // Check if occupied by friendly
      const friendlyPiece = state.pieces.find(
        p => p.x === targetX && p.y === targetY && p.owner === piece.owner
      );
      if (friendlyPiece) continue;

      const friendlyBuilding = state.buildings.find(
        b => b.x === targetX && b.y === targetY && b.owner === piece.owner
      );
      if (friendlyBuilding) continue;

      // Check for enemy piece (capture)
      const enemyPiece = state.pieces.find(
        p => p.x === targetX && p.y === targetY && p.owner !== piece.owner
      );

      // Check for enemy building
      const enemyBuilding = state.buildings.find(
        b => b.x === targetX && b.y === targetY && b.owner !== piece.owner
      );

      if (enemyPiece) {
        // Can only capture if HP <= 1
        if (enemyPiece.hp <= 1) {
          actions.push(createAction(ActionType.MOVE, {
            pieceId: piece.id,
            fromX: piece.x,
            fromY: piece.y,
            toX: targetX,
            toY: targetY,
            captures: enemyPiece.id
          }));
        }
      } else if (enemyBuilding) {
        // Can only destroy if HP <= 1
        if (enemyBuilding.hp <= 1) {
          actions.push(createAction(ActionType.MOVE, {
            pieceId: piece.id,
            fromX: piece.x,
            fromY: piece.y,
            toX: targetX,
            toY: targetY,
            destroys: enemyBuilding.id
          }));
        }
      } else {
        // Empty tile - simple move
        actions.push(createAction(ActionType.MOVE, {
          pieceId: piece.id,
          fromX: piece.x,
          fromY: piece.y,
          toX: targetX,
          toY: targetY
        }));
      }
    }
  }

  return actions;
}

/**
 * Get all legal attack actions for a piece
 */
function getAttackActions(state, piece) {
  const actions = [];

  // Check if piece can do ranged attacks
  if (piece.ranged) {
    const range = piece.rangedRange || 8;

    for (const targetPiece of state.pieces) {
      if (targetPiece.owner === piece.owner) continue;
      if (targetPiece.hp <= 0) continue;

      const dist = Targeting.distance(piece.x, piece.y, targetPiece.x, targetPiece.y);
      if (dist > range) continue;

      // Check line of sight (rook pattern)
      if (!Targeting.hasLineOfSight(state, piece.x, piece.y, targetPiece.x, targetPiece.y, { pattern: 'rook' })) {
        continue;
      }

      actions.push(createAction(ActionType.ATTACK, {
        pieceId: piece.id,
        targetX: targetPiece.x,
        targetY: targetPiece.y,
        targetId: targetPiece.id,
        ranged: true
      }));
    }

    // Also can attack buildings
    for (const building of state.buildings) {
      if (building.owner === piece.owner) continue;

      const dist = Targeting.distance(piece.x, piece.y, building.x, building.y);
      if (dist > range) continue;

      if (!Targeting.hasLineOfSight(state, piece.x, piece.y, building.x, building.y, { pattern: 'rook' })) {
        continue;
      }

      actions.push(createAction(ActionType.ATTACK, {
        pieceId: piece.id,
        targetX: building.x,
        targetY: building.y,
        targetId: building.id,
        ranged: true,
        isBuilding: true
      }));
    }
  }

  // Melee attacks (adjacent)
  for (const targetPiece of state.pieces) {
    if (targetPiece.owner === piece.owner) continue;
    if (targetPiece.hp <= 1) continue; // Would be a capture, not attack

    const dist = Targeting.distance(piece.x, piece.y, targetPiece.x, targetPiece.y);
    if (dist !== 1) continue; // Must be adjacent

    actions.push(createAction(ActionType.ATTACK, {
      pieceId: piece.id,
      targetX: targetPiece.x,
      targetY: targetPiece.y,
      targetId: targetPiece.id,
      ranged: false
    }));
  }

  // Melee attacks on buildings
  for (const building of state.buildings) {
    if (building.owner === piece.owner) continue;
    if (building.hp <= 1) continue; // Would be destroyed by move

    const dist = Targeting.distance(piece.x, piece.y, building.x, building.y);
    if (dist !== 1) continue;

    actions.push(createAction(ActionType.ATTACK, {
      pieceId: piece.id,
      targetX: building.x,
      targetY: building.y,
      targetId: building.id,
      ranged: false,
      isBuilding: true
    }));
  }

  return actions;
}

/**
 * Get all legal summon actions
 */
function getSummonActions(state, player) {
  const actions = [];
  const resources = state.resources[player];
  const character = state.pieces.find(p => p.type === 'character' && p.owner === player);

  if (!character) return actions;

  // Get all summonable pieces
  const summonablePieces = Data.getPiecesByTag('summon');

  for (const pieceDef of summonablePieces) {
    // Check cost
    if (pieceDef.cost) {
      let canAfford = true;
      for (const [resource, amount] of Object.entries(pieceDef.cost)) {
        if ((resources[resource] || 0) < amount) {
          canAfford = false;
          break;
        }
      }
      if (!canAfford) continue;
    }

    // Get valid spawn locations
    const range = character.moveRange || 3;
    for (let dy = -range; dy <= range; dy++) {
      for (let dx = -range; dx <= range; dx++) {
        const targetX = character.x + dx;
        const targetY = character.y + dy;

        if (!Targeting.isValidPosition(targetX, targetY)) continue;
        if (Math.abs(dx) + Math.abs(dy) > range) continue;

        // Check if occupied
        const occupied = state.pieces.some(p => p.x === targetX && p.y === targetY) ||
                        state.buildings.some(b => b.x === targetX && b.y === targetY);
        if (occupied) continue;

        actions.push(createAction(ActionType.SUMMON, {
          command: pieceDef.type,
          piece: pieceDef.type,
          targetX,
          targetY,
          cost: pieceDef.cost
        }));
      }
    }
  }

  return actions;
}

/**
 * Get all legal build actions
 */
function getBuildActions(state, player) {
  const actions = [];
  const resources = state.resources[player];
  const character = state.pieces.find(p => p.type === 'character' && p.owner === player);

  if (!character) return actions;

  const buildableBuildings = Data.getAllBuildingTypes();

  for (const buildingType of buildableBuildings) {
    const buildingDef = Data.getBuildingDefinition(buildingType);
    if (!buildingDef) continue;

    // Check cost
    if (buildingDef.cost) {
      let canAfford = true;
      for (const [resource, amount] of Object.entries(buildingDef.cost)) {
        if ((resources[resource] || 0) < amount) {
          canAfford = false;
          break;
        }
      }
      if (!canAfford) continue;
    }

    // Get valid build locations
    const range = character.moveRange || 3;
    for (let dy = -range; dy <= range; dy++) {
      for (let dx = -range; dx <= range; dx++) {
        const targetX = character.x + dx;
        const targetY = character.y + dy;

        if (!Targeting.isValidPosition(targetX, targetY)) continue;
        if (Math.abs(dx) + Math.abs(dy) > range) continue;

        const occupied = state.pieces.some(p => p.x === targetX && p.y === targetY) ||
                        state.buildings.some(b => b.x === targetX && b.y === targetY);
        if (occupied) continue;

        actions.push(createAction(ActionType.BUILD, {
          command: buildingType,
          building: buildingType,
          targetX,
          targetY,
          cost: buildingDef.cost
        }));
      }
    }
  }

  return actions;
}

/**
 * Get all legal gather actions for a piece
 */
function getGatherActions(state, piece) {
  const actions = [];
  const terrain = state.terrain[piece.y][piece.x];

  // Check what this piece can gather based on type
  const gatherAbilities = {
    'lumberjack': { command: 'chop', terrain: 'forest', resource: 'wood' },
    'miner': { command: 'dig', terrain: 'mountain', resource: 'iron' },
    'fisher': { command: 'fish', terrain: 'ocean', resource: 'fish' },
    'farmer': { command: 'harvest', requiresBuilding: 'farm', resource: 'food' }
  };

  const gatherInfo = gatherAbilities[piece.type];
  if (!gatherInfo) return actions;

  // Check terrain requirement
  if (gatherInfo.terrain && terrain !== gatherInfo.terrain) {
    return actions;
  }

  // Check building requirement
  if (gatherInfo.requiresBuilding) {
    const onBuilding = state.buildings.some(
      b => b.x === piece.x && b.y === piece.y &&
           b.type === gatherInfo.requiresBuilding &&
           b.owner === piece.owner
    );
    if (!onBuilding) return actions;
  }

  actions.push(createAction(ActionType.GATHER, {
    pieceId: piece.id,
    command: gatherInfo.command,
    resource: gatherInfo.resource
  }));

  return actions;
}

/**
 * Get all legal equip actions
 */
function getEquipActions(state, player) {
  const actions = [];
  const resources = state.resources[player];

  // Iron armor - can be equipped to any piece
  if ((resources.iron || 0) >= 2) {
    for (const piece of state.pieces) {
      if (piece.owner !== player) continue;

      actions.push(createAction(ActionType.EQUIP, {
        command: 'iron armor',
        pieceId: piece.id,
        equipment: 'armor',
        cost: { iron: 2 }
      }));
    }
  }

  // Horse - only for knights
  if ((resources.food || 0) >= 1) {
    for (const piece of state.pieces) {
      if (piece.owner !== player) continue;
      if (piece.type !== 'knight') continue;
      if (piece.hasHorse) continue;

      actions.push(createAction(ActionType.EQUIP, {
        command: 'horse',
        pieceId: piece.id,
        equipment: 'horse',
        cost: { food: 1 }
      }));
    }
  }

  return actions;
}

/**
 * Get all legal sell actions
 */
function getSellActions(state, player) {
  const actions = [];
  const resources = state.resources[player];

  const sellableResources = ['wood', 'iron', 'fish', 'food'];

  for (const resource of sellableResources) {
    const amount = resources[resource] || 0;
    if (amount <= 0) continue;

    // Can sell any amount from 1 to all
    for (let i = 1; i <= amount; i++) {
      actions.push(createAction(ActionType.SELL, {
        command: `sell ${i} ${resource}`,
        resource,
        amount: i
      }));
    }
  }

  return actions;
}

/**
 * Get all legal moves for a player
 */
function getLegalMoves(state, player) {
  const allActions = [];

  // Get actions for each owned piece
  for (const piece of state.pieces) {
    if (piece.owner !== player) continue;

    // Movement actions
    allActions.push(...getMovementActions(state, piece));

    // Attack actions
    allActions.push(...getAttackActions(state, piece));

    // Gather actions (for workers)
    allActions.push(...getGatherActions(state, piece));
  }

  // Summon actions
  allActions.push(...getSummonActions(state, player));

  // Build actions
  allActions.push(...getBuildActions(state, player));

  // Equip actions
  allActions.push(...getEquipActions(state, player));

  // Sell actions
  allActions.push(...getSellActions(state, player));

  return allActions;
}

/**
 * Get count of legal moves by type
 */
function getLegalMoveCounts(state, player) {
  const moves = getLegalMoves(state, player);
  const counts = {};

  for (const move of moves) {
    counts[move.type] = (counts[move.type] || 0) + 1;
  }

  return {
    total: moves.length,
    byType: counts
  };
}

/**
 * Check if a specific action is legal
 */
function isLegalAction(state, player, action) {
  const legalMoves = getLegalMoves(state, player);

  return legalMoves.some(move => {
    if (move.type !== action.type) return false;

    switch (action.type) {
      case ActionType.MOVE:
        return move.pieceId === action.pieceId &&
               move.toX === action.toX &&
               move.toY === action.toY;

      case ActionType.ATTACK:
        return move.pieceId === action.pieceId &&
               move.targetX === action.targetX &&
               move.targetY === action.targetY;

      case ActionType.SUMMON:
      case ActionType.BUILD:
        return move.command === action.command &&
               move.targetX === action.targetX &&
               move.targetY === action.targetY;

      case ActionType.GATHER:
        return move.pieceId === action.pieceId &&
               move.command === action.command;

      case ActionType.EQUIP:
        return move.command === action.command &&
               move.pieceId === action.pieceId;

      case ActionType.SELL:
        return move.command === action.command;

      default:
        return false;
    }
  });
}

module.exports = {
  ActionType,
  createAction,
  getMovementActions,
  getAttackActions,
  getSummonActions,
  getBuildActions,
  getGatherActions,
  getEquipActions,
  getSellActions,
  getLegalMoves,
  getLegalMoveCounts,
  isLegalAction
};
