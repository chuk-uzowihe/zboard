const { AbilityHandler, registerHandler } = require('./index');
const Targeting = require('../engine/Targeting');

/**
 * Aura ability handler
 * For abilities that affect nearby pieces passively
 */
class AuraHandler extends AbilityHandler {
  constructor() {
    super('aura');
  }

  /**
   * Auras typically don't execute as actions - they provide passive effects
   * This execute is for activating/toggling an aura
   */
  execute(state, piece, ability, target) {
    // Toggle aura if it's toggleable
    if (ability.toggleable) {
      if (!piece.activeAuras) {
        piece.activeAuras = [];
      }

      const index = piece.activeAuras.indexOf(ability.id);
      if (index > -1) {
        piece.activeAuras.splice(index, 1);
        return { success: true, deactivated: ability.id };
      } else {
        piece.activeAuras.push(ability.id);
        return { success: true, activated: ability.id };
      }
    }

    // For non-toggleable auras, this might trigger an immediate effect
    if (ability.immediateEffect) {
      return this.applyAuraEffect(state, piece, ability);
    }

    return { success: true, message: 'Aura is passive' };
  }

  /**
   * Apply aura effects to affected pieces
   * Called during game state updates
   */
  applyAuraEffect(state, piece, ability) {
    const range = ability.aura && ability.aura.range || ability.range || 3;
    const affects = ability.aura && ability.aura.affects || ability.affects || 'ally_pieces';
    const effect = ability.aura && ability.aura.effect || ability.effect || {};

    const result = {
      success: true,
      affected: []
    };

    // Get pieces in range
    for (const targetPiece of state.pieces) {
      if (targetPiece.id === piece.id) continue;

      const dist = Targeting.distance(piece.x, piece.y, targetPiece.x, targetPiece.y);
      if (dist > range) continue;

      // Check if this piece should be affected
      const isAlly = targetPiece.owner === piece.owner;
      const isEnemy = targetPiece.owner !== piece.owner;

      let shouldAffect = false;
      switch (affects) {
        case 'ally_pieces':
        case 'allies':
          shouldAffect = isAlly;
          break;
        case 'enemy_pieces':
        case 'enemies':
          shouldAffect = isEnemy;
          break;
        case 'all':
        case 'all_pieces':
          shouldAffect = true;
          break;
      }

      if (!shouldAffect) continue;

      // Apply effect
      const pieceResult = { piece: targetPiece, effects: [] };

      for (const [stat, value] of Object.entries(effect)) {
        // Aura effects are typically temporary modifiers
        // Store as auraModifiers so they can be recalculated
        if (!targetPiece.auraModifiers) {
          targetPiece.auraModifiers = {};
        }
        if (!targetPiece.auraModifiers[ability.id]) {
          targetPiece.auraModifiers[ability.id] = {};
        }
        targetPiece.auraModifiers[ability.id][stat] = value;
        pieceResult.effects.push({ stat, value });
      }

      result.affected.push(pieceResult);
    }

    return result;
  }

  /**
   * Calculate total aura modifiers for a piece
   */
  static calculateAuraModifiers(state, targetPiece) {
    const modifiers = {};

    // Check all pieces with auras
    for (const piece of state.pieces) {
      const abilities = piece.abilities || [];

      for (const abilityId of abilities) {
        // This would need to look up ability definitions
        // For now, check if piece has activeAuras
        if (piece.activeAuras && piece.activeAuras.includes(abilityId)) {
          // Apply aura if in range
          // This is a simplified version - full implementation would look up ability definitions
        }
      }
    }

    return modifiers;
  }

  getValidTargets(state, piece, ability) {
    // Auras typically don't need targeting
    if (ability.toggleable) {
      return [{ type: 'self', pieceId: piece.id }];
    }
    return [{ type: 'none', target: null }];
  }

  canUse(state, piece, ability) {
    // Auras are typically always available
    return { canUse: true };
  }
}

// Register the handler
const handler = new AuraHandler();
registerHandler('aura', handler);

module.exports = handler;
