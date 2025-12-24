const { AbilityHandler, registerHandler } = require('./index');
const Targeting = require('../engine/Targeting');

/**
 * Resource gathering ability handler
 */
class GatherHandler extends AbilityHandler {
  constructor() {
    super('gather');
  }

  execute(state, piece, ability, target) {
    const player = piece.owner;
    const resources = state.resources[player];
    const gatherProgress = state.gatherProgress[player];

    // Check terrain requirement
    if (ability.terrain) {
      const terrain = state.terrain[piece.y][piece.x];
      if (terrain !== ability.terrain) {
        return { success: false, reason: `Must be on ${ability.terrain}`, forfeit: true };
      }
    }

    // Check building requirement
    if (ability.requiresBuilding) {
      const onBuilding = state.buildings.some(
        b => b.x === piece.x && b.y === piece.y && b.type === ability.requiresBuilding && b.owner === player
      );
      if (!onBuilding) {
        return { success: false, reason: `Must be on ${ability.requiresBuilding}`, forfeit: true };
      }
    }

    // Calculate gather rate
    let gatherRate = ability.gatherRate || 1;

    // Check for nearby building bonus
    if (ability.bonusBuilding) {
      const nearbyBuilding = state.buildings.some(
        b => Targeting.distance(piece.x, piece.y, b.x, b.y) <= 2 &&
             b.type === ability.bonusBuilding &&
             b.owner === player
      );
      if (nearbyBuilding) {
        gatherRate *= 2;
      }
    }

    const resource = ability.resource;
    const threshold = ability.gatherThreshold || 8;

    // Initialize gather progress if needed
    if (!gatherProgress[resource]) {
      gatherProgress[resource] = 0;
    }

    gatherProgress[resource] += gatherRate;

    const result = {
      success: true,
      gathered: resource,
      progress: gatherProgress[resource],
      rate: gatherRate
    };

    // Check if we've reached the threshold
    if (gatherProgress[resource] >= threshold) {
      gatherProgress[resource] -= threshold;
      resources[resource] = (resources[resource] || 0) + 1;
      result.complete = true;
      result.gained = 1;
    }

    return result;
  }

  getValidTargets(state, piece, ability) {
    // Gather abilities don't need a target - they use the piece's position
    return [{ type: 'none', target: null }];
  }

  canUse(state, piece, ability) {
    // Check terrain requirement
    if (ability.terrain) {
      const terrain = state.terrain[piece.y][piece.x];
      if (terrain !== ability.terrain) {
        return { canUse: false, reason: `Must be on ${ability.terrain}` };
      }
    }

    // Check building requirement
    if (ability.requiresBuilding) {
      const onBuilding = state.buildings.some(
        b => b.x === piece.x && b.y === piece.y && b.type === ability.requiresBuilding && b.owner === piece.owner
      );
      if (!onBuilding) {
        return { canUse: false, reason: `Must be on ${ability.requiresBuilding}` };
      }
    }

    return { canUse: true };
  }
}

// Register the handler
const handler = new GatherHandler();
registerHandler('gather', handler);

module.exports = handler;
