const { AbilityHandler, registerHandler } = require('./index');
const Targeting = require('../engine/Targeting');

/**
 * Ranged attack ability handler
 */
class RangedHandler extends AbilityHandler {
  constructor() {
    super('ranged');
  }

  execute(state, piece, ability, target) {
    const { x: targetX, y: targetY } = target;

    // Find target at position
    const targetPiece = state.pieces.find(p => p.x === targetX && p.y === targetY && p.owner !== piece.owner);
    const targetBuilding = state.buildings.find(b => b.x === targetX && b.y === targetY && b.owner !== piece.owner);

    if (!targetPiece && !targetBuilding) {
      return { success: false, reason: 'No valid target' };
    }

    // Validate line of sight
    const losOptions = {
      pattern: ability.targeting.pattern || 'rook',
      blockedByPieces: true,
      blockedByBuildings: true
    };

    if (!Targeting.hasLineOfSight(state, piece.x, piece.y, targetX, targetY, losOptions)) {
      return { success: false, reason: 'No line of sight' };
    }

    // Check range
    const range = ability.targeting.range || 8;
    const dist = Targeting.distance(piece.x, piece.y, targetX, targetY);
    if (dist > range) {
      return { success: false, reason: 'Out of range' };
    }

    const damage = ability.damage || 1;
    const result = { success: true, damage };

    if (targetPiece) {
      targetPiece.hp -= damage;
      result.target = targetPiece;

      if (targetPiece.hp <= 0) {
        state.pieces = state.pieces.filter(p => p.id !== targetPiece.id);
        result.killed = targetPiece;

        // Check win condition
        if (targetPiece.type === 'character') {
          state.winner = piece.owner;
          state.phase = 'ended';
          result.gameOver = true;
        }
      } else {
        result.damaged = targetPiece;
      }
    } else if (targetBuilding) {
      targetBuilding.hp -= damage;
      result.target = targetBuilding;

      if (targetBuilding.hp <= 0) {
        state.buildings = state.buildings.filter(b => b.id !== targetBuilding.id);
        result.destroyed = targetBuilding;
      } else {
        result.damaged = targetBuilding;
      }
    }

    return result;
  }

  getValidTargets(state, piece, ability) {
    return Targeting.getValidTargets(state, piece, ability);
  }

  canUse(state, piece, ability) {
    // Check if there are any valid targets
    const targets = this.getValidTargets(state, piece, ability);
    if (targets.length === 0) {
      return { canUse: false, reason: 'No valid targets' };
    }
    return { canUse: true };
  }
}

// Register the handler
const handler = new RangedHandler();
registerHandler('ranged', handler);

module.exports = handler;
