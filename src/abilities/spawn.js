const { AbilityHandler, registerHandler } = require('./index');
const Targeting = require('../engine/Targeting');
const Data = require('../data');

/**
 * Spawn/Summon ability handler
 * Creates new pieces or buildings
 */
class SpawnHandler extends AbilityHandler {
  constructor() {
    super('spawn');
  }

  execute(state, piece, ability, target) {
    const { x: targetX, y: targetY } = target;
    const player = piece.owner;

    // Validate position
    if (!Targeting.isValidPosition(targetX, targetY)) {
      return { success: false, reason: 'Invalid position', retry: true };
    }

    // Check if position is occupied
    const occupied = state.pieces.some(p => p.x === targetX && p.y === targetY) ||
                    state.buildings.some(b => b.x === targetX && b.y === targetY);

    if (occupied) {
      return { success: false, reason: 'Position occupied', retry: true };
    }

    // Check range from spawner (usually the character)
    const spawner = ability.spawnerIsCharacter !== false ?
      state.pieces.find(p => p.type === 'character' && p.owner === player) :
      piece;

    if (!spawner) {
      return { success: false, reason: 'No spawner found' };
    }

    const range = ability.spawnRange || spawner.moveRange || 3;
    const dist = Targeting.distance(spawner.x, spawner.y, targetX, targetY);

    if (dist > range) {
      return { success: false, reason: 'Too far from spawner', retry: true };
    }

    // Check cost
    if (ability.cost) {
      const resources = state.resources[player];
      for (const [resource, amount] of Object.entries(ability.cost)) {
        if ((resources[resource] || 0) < amount) {
          return { success: false, reason: 'Not enough resources', forfeit: true };
        }
      }
      // Deduct cost
      for (const [resource, amount] of Object.entries(ability.cost)) {
        resources[resource] -= amount;
      }
    }

    const result = { success: true };

    // Spawn piece or building
    if (ability.spawnType === 'building' || ability.building) {
      const buildingType = ability.building || ability.piece;
      const building = Data.createBuildingFromDefinition(buildingType, player, targetX, targetY);

      if (!building) {
        return { success: false, reason: `Unknown building type: ${buildingType}` };
      }

      state.buildings.push(building);
      result.built = building;
    } else {
      const pieceType = ability.piece;
      const newPiece = Data.createPieceFromDefinition(pieceType, player, targetX, targetY);

      if (!newPiece) {
        return { success: false, reason: `Unknown piece type: ${pieceType}` };
      }

      // Apply any spawn modifiers
      if (ability.spawnModifiers) {
        for (const [stat, value] of Object.entries(ability.spawnModifiers)) {
          newPiece[stat] = value;
        }
      }

      state.pieces.push(newPiece);
      result.summoned = newPiece;
    }

    return result;
  }

  getValidTargets(state, piece, ability) {
    const player = piece.owner;

    // Get spawner position
    const spawner = ability.spawnerIsCharacter !== false ?
      state.pieces.find(p => p.type === 'character' && p.owner === player) :
      piece;

    if (!spawner) return [];

    const range = ability.spawnRange || spawner.moveRange || 3;

    // Get all tiles in range that are empty
    const tiles = Targeting.getTilesInRange(state, spawner.x, spawner.y, range, {
      includeCenter: false
    });

    return tiles.filter(tile => {
      const occupied = state.pieces.some(p => p.x === tile.x && p.y === tile.y) ||
                      state.buildings.some(b => b.x === tile.x && b.y === tile.y);
      return !occupied;
    }).map(tile => ({
      type: 'tile',
      x: tile.x,
      y: tile.y
    }));
  }

  canUse(state, piece, ability) {
    // Check cost
    if (ability.cost) {
      const resources = state.resources[piece.owner];
      for (const [resource, amount] of Object.entries(ability.cost)) {
        if ((resources[resource] || 0) < amount) {
          return { canUse: false, reason: `Not enough ${resource}` };
        }
      }
    }

    // Check if there are valid spawn locations
    const targets = this.getValidTargets(state, piece, ability);
    if (targets.length === 0) {
      return { canUse: false, reason: 'No valid spawn locations' };
    }

    return { canUse: true };
  }
}

// Register the handler
const handler = new SpawnHandler();
registerHandler('spawn', handler);

module.exports = handler;
