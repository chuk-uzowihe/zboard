const { MAP_WIDTH, MAP_HEIGHT } = require('./GameState');

/**
 * Target types for abilities
 */
const TargetType = {
  TILE: 'tile',           // Any tile (may have constraints)
  PIECE: 'piece',         // A specific piece
  SELF: 'self',           // The piece using the ability
  NONE: 'none',           // No target needed (passive, aura, etc)
  DIRECTION: 'direction'  // Cardinal direction (for line effects)
};

/**
 * Valid target categories
 */
const TargetCategory = {
  EMPTY: 'empty',
  ENEMY_PIECE: 'enemy_piece',
  ALLY_PIECE: 'ally_piece',
  ANY_PIECE: 'any_piece',
  SELF: 'self',
  BUILDING: 'building',
  ENEMY_BUILDING: 'enemy_building',
  ALLY_BUILDING: 'ally_building',
  TERRAIN: 'terrain'
};

/**
 * Area of effect shapes
 */
const AoeShape = {
  SINGLE: 'single',       // Just the target tile
  CIRCLE: 'circle',       // Radius around target
  LINE: 'line',           // Line from caster to target
  CONE: 'cone',           // Cone in direction
  CROSS: 'cross'          // + shape
};

/**
 * Calculate Manhattan distance
 */
function distance(x1, y1, x2, y2) {
  return Math.abs(x1 - x2) + Math.abs(y1 - y2);
}

/**
 * Check if position is within map bounds
 */
function isValidPosition(x, y) {
  return x >= 0 && x < MAP_WIDTH && y >= 0 && y < MAP_HEIGHT;
}

/**
 * Check if there's line of sight between two points (for ranged attacks)
 * @param {Object} state - Game state
 * @param {number} fromX - Start X
 * @param {number} fromY - Start Y
 * @param {number} toX - End X
 * @param {number} toY - End Y
 * @param {Object} options - Options for what blocks LoS
 */
function hasLineOfSight(state, fromX, fromY, toX, toY, options = {}) {
  const {
    blockedByPieces = true,
    blockedByBuildings = true,
    pattern = 'rook' // 'rook' = straight lines only, 'any' = any direction
  } = options;

  // Check pattern restriction
  if (pattern === 'rook') {
    if (fromX !== toX && fromY !== toY) return false;
  }

  const dx = Math.sign(toX - fromX);
  const dy = Math.sign(toY - fromY);

  // For diagonal movement, step diagonally
  let x = fromX + dx;
  let y = fromY + dy;

  while (x !== toX || y !== toY) {
    if (!isValidPosition(x, y)) return false;

    // Check for blocking pieces
    if (blockedByPieces && state.pieces.some(p => p.x === x && p.y === y)) {
      return false;
    }

    // Check for blocking buildings
    if (blockedByBuildings && state.buildings.some(b => b.x === x && b.y === y)) {
      return false;
    }

    x += dx;
    y += dy;
  }

  return true;
}

/**
 * Get all tiles within range of a position
 */
function getTilesInRange(state, centerX, centerY, range, options = {}) {
  const {
    includeCenter = false,
    requireLoS = false,
    losOptions = {}
  } = options;

  const tiles = [];

  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      if (!includeCenter && x === centerX && y === centerY) continue;

      const dist = distance(centerX, centerY, x, y);
      if (dist <= range) {
        if (requireLoS && !hasLineOfSight(state, centerX, centerY, x, y, losOptions)) {
          continue;
        }
        tiles.push({ x, y, distance: dist });
      }
    }
  }

  return tiles;
}

/**
 * Get tiles affected by an area of effect
 */
function getAoeTiles(centerX, centerY, aoe) {
  if (!aoe) return [{ x: centerX, y: centerY }];

  const tiles = [];
  const { shape, radius = 1 } = aoe;

  switch (shape) {
    case AoeShape.SINGLE:
      tiles.push({ x: centerX, y: centerY });
      break;

    case AoeShape.CIRCLE:
      for (let y = centerY - radius; y <= centerY + radius; y++) {
        for (let x = centerX - radius; x <= centerX + radius; x++) {
          if (isValidPosition(x, y) && distance(centerX, centerY, x, y) <= radius) {
            tiles.push({ x, y });
          }
        }
      }
      break;

    case AoeShape.CROSS:
      tiles.push({ x: centerX, y: centerY });
      for (let i = 1; i <= radius; i++) {
        if (isValidPosition(centerX + i, centerY)) tiles.push({ x: centerX + i, y: centerY });
        if (isValidPosition(centerX - i, centerY)) tiles.push({ x: centerX - i, y: centerY });
        if (isValidPosition(centerX, centerY + i)) tiles.push({ x: centerX, y: centerY + i });
        if (isValidPosition(centerX, centerY - i)) tiles.push({ x: centerX, y: centerY - i });
      }
      break;

    case AoeShape.LINE:
      // Line requires direction, handled separately
      tiles.push({ x: centerX, y: centerY });
      break;

    default:
      tiles.push({ x: centerX, y: centerY });
  }

  return tiles;
}

/**
 * Check if a target is valid for an ability
 */
function isValidTarget(state, piece, targetX, targetY, targeting) {
  const {
    type,
    range = Infinity,
    validTargets = [],
    requireLoS = false,
    losOptions = {},
    terrain = null
  } = targeting;

  // Check range
  if (range !== Infinity && distance(piece.x, piece.y, targetX, targetY) > range) {
    return { valid: false, reason: 'Out of range' };
  }

  // Check line of sight
  if (requireLoS || targeting.mustBeVisible) {
    if (!hasLineOfSight(state, piece.x, piece.y, targetX, targetY, losOptions)) {
      return { valid: false, reason: 'No line of sight' };
    }
  }

  // Check terrain requirement
  if (terrain) {
    const row = state.terrain[targetY];
    const tileTerrain = row ? row[targetX] : null;
    if (tileTerrain !== terrain) {
      return { valid: false, reason: `Must target ${terrain}` };
    }
  }

  // Check target category
  if (validTargets.length > 0) {
    const targetPiece = state.pieces.find(p => p.x === targetX && p.y === targetY);
    const targetBuilding = state.buildings.find(b => b.x === targetX && b.y === targetY);
    const isEmpty = !targetPiece && !targetBuilding;

    let categoryMatch = false;

    for (const category of validTargets) {
      switch (category) {
        case TargetCategory.EMPTY:
          if (isEmpty) categoryMatch = true;
          break;

        case TargetCategory.ENEMY_PIECE:
          if (targetPiece && targetPiece.owner !== piece.owner) categoryMatch = true;
          break;

        case TargetCategory.ALLY_PIECE:
          if (targetPiece && targetPiece.owner === piece.owner) categoryMatch = true;
          break;

        case TargetCategory.ANY_PIECE:
          if (targetPiece) categoryMatch = true;
          break;

        case TargetCategory.SELF:
          if (targetPiece && targetPiece.id === piece.id) categoryMatch = true;
          break;

        case TargetCategory.BUILDING:
          if (targetBuilding) categoryMatch = true;
          break;

        case TargetCategory.ENEMY_BUILDING:
          if (targetBuilding && targetBuilding.owner !== piece.owner) categoryMatch = true;
          break;

        case TargetCategory.ALLY_BUILDING:
          if (targetBuilding && targetBuilding.owner === piece.owner) categoryMatch = true;
          break;
      }
    }

    if (!categoryMatch) {
      return { valid: false, reason: 'Invalid target' };
    }
  }

  return { valid: true };
}

/**
 * Get all valid targets for an ability
 */
function getValidTargets(state, piece, ability) {
  const targeting = ability.targeting;

  if (!targeting) {
    return [{ type: 'none', target: null }];
  }

  switch (targeting.type) {
    case TargetType.TILE: {
      const range = targeting.range || piece.moveRange || 3;
      const tiles = getTilesInRange(state, piece.x, piece.y, range, {
        includeCenter: targeting.includeCenter,
        requireLoS: targeting.requireLoS || targeting.mustBeVisible,
        losOptions: targeting.losOptions || { pattern: targeting.pattern }
      });

      return tiles
        .filter(tile => {
          const result = isValidTarget(state, piece, tile.x, tile.y, targeting);
          return result.valid;
        })
        .map(tile => ({
          type: 'tile',
          x: tile.x,
          y: tile.y,
          distance: tile.distance
        }));
    }

    case TargetType.PIECE: {
      const range = targeting.range || Infinity;
      const validPieces = [];

      for (const targetPiece of state.pieces) {
        if (distance(piece.x, piece.y, targetPiece.x, targetPiece.y) > range) continue;

        const result = isValidTarget(state, piece, targetPiece.x, targetPiece.y, targeting);
        if (result.valid) {
          validPieces.push({
            type: 'piece',
            pieceId: targetPiece.id,
            piece: targetPiece,
            x: targetPiece.x,
            y: targetPiece.y
          });
        }
      }

      return validPieces;
    }

    case TargetType.SELF:
      return [{
        type: 'self',
        pieceId: piece.id,
        piece,
        x: piece.x,
        y: piece.y
      }];

    case TargetType.NONE:
      return [{ type: 'none', target: null }];

    case TargetType.DIRECTION:
      return [
        { type: 'direction', direction: 'north', dx: 0, dy: -1 },
        { type: 'direction', direction: 'south', dx: 0, dy: 1 },
        { type: 'direction', direction: 'east', dx: 1, dy: 0 },
        { type: 'direction', direction: 'west', dx: -1, dy: 0 }
      ];

    default:
      return [];
  }
}

/**
 * Get pieces/buildings affected by an ability at a target
 */
function getAffectedEntities(state, piece, targetX, targetY, ability) {
  const aoe = ability.areaOfEffect || (ability.targeting && ability.targeting.areaOfEffect);
  const tiles = getAoeTiles(targetX, targetY, aoe);

  const affected = {
    pieces: [],
    buildings: [],
    tiles
  };

  for (const tile of tiles) {
    const hitPiece = state.pieces.find(p => p.x === tile.x && p.y === tile.y);
    if (hitPiece) {
      // Check if this piece should be affected based on ability settings
      const shouldAffect = checkAffectedFilter(piece, hitPiece, ability);
      if (shouldAffect) {
        affected.pieces.push(hitPiece);
      }
    }

    const hitBuilding = state.buildings.find(b => b.x === tile.x && b.y === tile.y);
    if (hitBuilding) {
      const shouldAffect = checkAffectedFilter(piece, hitBuilding, ability);
      if (shouldAffect) {
        affected.buildings.push(hitBuilding);
      }
    }
  }

  return affected;
}

/**
 * Check if an entity should be affected based on ability filters
 */
function checkAffectedFilter(source, target, ability) {
  const affects = ability.affects || (ability.targeting && ability.targeting.affects);

  if (!affects) return true;

  const isSelf = source && target.id === source.id;
  const isAlly = source && target.owner === source.owner;
  const isEnemy = source && target.owner !== source.owner;

  switch (affects) {
    case 'enemies':
    case 'enemy_pieces':
      return isEnemy;

    case 'allies':
    case 'ally_pieces':
      return isAlly && !isSelf;

    case 'allies_and_self':
      return isAlly;

    case 'self':
      return isSelf;

    case 'all':
    case 'any':
      return true;

    case 'others':
      return !isSelf;

    default:
      return true;
  }
}

module.exports = {
  TargetType,
  TargetCategory,
  AoeShape,
  distance,
  isValidPosition,
  hasLineOfSight,
  getTilesInRange,
  getAoeTiles,
  isValidTarget,
  getValidTargets,
  getAffectedEntities,
  checkAffectedFilter
};
