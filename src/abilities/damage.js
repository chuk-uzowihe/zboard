const { AbilityHandler, registerHandler } = require('./index');
const Targeting = require('../engine/Targeting');

/**
 * Direct damage ability handler
 * For abilities like fireball that deal damage to a target area
 */
class DamageHandler extends AbilityHandler {
  constructor() {
    super('damage');
  }

  execute(state, piece, ability, target) {
    const { x: targetX, y: targetY } = target;
    const player = piece.owner;

    // Check range
    const range = ability.targeting && ability.targeting.range || Infinity;
    const dist = Targeting.distance(piece.x, piece.y, targetX, targetY);

    if (dist > range) {
      return { success: false, reason: 'Out of range' };
    }

    // Check line of sight if required
    if (ability.targeting && ability.targeting.requireLoS) {
      const losOptions = {
        pattern: ability.targeting.pattern || 'any',
        blockedByPieces: true,
        blockedByBuildings: true
      };

      if (!Targeting.hasLineOfSight(state, piece.x, piece.y, targetX, targetY, losOptions)) {
        return { success: false, reason: 'No line of sight' };
      }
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

    const damage = ability.damage || 1;
    const buildingDamage = ability.buildingDamage || damage;

    // Get affected entities
    const affected = Targeting.getAffectedEntities(state, piece, targetX, targetY, ability);

    const result = {
      success: true,
      damage,
      affected: {
        pieces: [],
        buildings: []
      }
    };

    // Apply damage to pieces
    for (const targetPiece of affected.pieces) {
      // Don't damage own pieces unless ability says so
      if (targetPiece.owner === player && !ability.damagesAllies) {
        continue;
      }

      targetPiece.hp -= damage;
      const pieceResult = { piece: targetPiece, damage };

      if (targetPiece.hp <= 0) {
        state.pieces = state.pieces.filter(p => p.id !== targetPiece.id);
        pieceResult.killed = true;

        // Check win condition
        if (targetPiece.type === 'character') {
          state.winner = player;
          state.phase = 'ended';
          result.gameOver = true;
        }
      }

      result.affected.pieces.push(pieceResult);
    }

    // Apply damage to buildings
    for (const building of affected.buildings) {
      // Don't damage own buildings unless ability says so
      if (building.owner === player && !ability.damagesAllies) {
        continue;
      }

      building.hp -= buildingDamage;
      const buildingResult = { building, damage: buildingDamage };

      if (building.hp <= 0) {
        state.buildings = state.buildings.filter(b => b.id !== building.id);
        buildingResult.destroyed = true;
      }

      result.affected.buildings.push(buildingResult);
    }

    return result;
  }

  getValidTargets(state, piece, ability) {
    return Targeting.getValidTargets(state, piece, ability);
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

    // Check if there are valid targets
    const targets = this.getValidTargets(state, piece, ability);
    if (targets.length === 0) {
      return { canUse: false, reason: 'No valid targets' };
    }

    return { canUse: true };
  }
}

// Register the handler
const handler = new DamageHandler();
registerHandler('damage', handler);

module.exports = handler;
