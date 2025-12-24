const { AbilityHandler, registerHandler } = require('./index');
const Targeting = require('../engine/Targeting');

/**
 * Buff/Equipment ability handler
 * Modifies stats on a piece
 */
class BuffHandler extends AbilityHandler {
  constructor() {
    super('buff');
  }

  execute(state, piece, ability, target) {
    // Determine target piece
    let targetPiece;

    if (target.type === 'self' || target.pieceId === piece.id) {
      targetPiece = piece;
    } else if (target.pieceId) {
      targetPiece = state.pieces.find(p => p.id === target.pieceId);
    } else if (target.x !== undefined && target.y !== undefined) {
      targetPiece = state.pieces.find(p => p.x === target.x && p.y === target.y);
    } else {
      targetPiece = piece; // Default to self
    }

    if (!targetPiece) {
      return { success: false, reason: 'No valid target piece' };
    }

    // Check piece type requirement
    if (ability.requiresPieceType && targetPiece.type !== ability.requiresPieceType) {
      return { success: false, reason: `Requires ${ability.requiresPieceType}`, forfeit: true };
    }

    // Check cost
    if (ability.cost) {
      const resources = state.resources[piece.owner];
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

    const result = {
      success: true,
      target: targetPiece,
      effects: []
    };

    // Apply effects
    if (ability.effect) {
      for (const [stat, value] of Object.entries(ability.effect)) {
        const oldValue = targetPiece[stat] || 0;
        targetPiece[stat] = oldValue + value;
        result.effects.push({ stat, oldValue, newValue: targetPiece[stat] });
      }
    }

    // Set flags
    if (ability.flags) {
      for (const flag of ability.flags) {
        targetPiece[flag] = true;
        result.effects.push({ flag, set: true });
      }
    }

    // Track equipment if permanent
    if (ability.permanent) {
      if (!targetPiece.equipment) {
        targetPiece.equipment = [];
      }
      targetPiece.equipment.push(ability.id);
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
const handler = new BuffHandler();
registerHandler('buff', handler);

module.exports = handler;
