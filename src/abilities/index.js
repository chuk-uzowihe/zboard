/**
 * Ability handler registry
 *
 * Each ability type has a handler with:
 * - execute(state, piece, ability, target): Apply the ability effect
 * - getValidTargets(state, piece, ability): Get valid targets for the ability
 * - canUse(state, piece, ability): Check if the ability can be used
 */

const handlers = {};

/**
 * Register an ability handler
 */
function registerHandler(type, handler) {
  handlers[type] = handler;
}

/**
 * Get handler for ability type
 */
function getHandler(type) {
  return handlers[type] || null;
}

/**
 * Execute an ability
 */
function executeAbility(state, piece, ability, target) {
  const handler = handlers[ability.type];
  if (!handler) {
    return { success: false, reason: `Unknown ability type: ${ability.type}` };
  }
  return handler.execute(state, piece, ability, target);
}

/**
 * Get valid targets for an ability
 */
function getAbilityTargets(state, piece, ability) {
  const handler = handlers[ability.type];
  if (!handler) {
    return [];
  }
  return handler.getValidTargets(state, piece, ability);
}

/**
 * Check if an ability can be used
 */
function canUseAbility(state, piece, ability) {
  const handler = handlers[ability.type];
  if (!handler) {
    return { canUse: false, reason: `Unknown ability type: ${ability.type}` };
  }
  if (handler.canUse) {
    return handler.canUse(state, piece, ability);
  }
  return { canUse: true };
}

/**
 * Base ability handler class
 */
class AbilityHandler {
  constructor(type) {
    this.type = type;
  }

  /**
   * Execute the ability
   * @param {Object} state - Game state
   * @param {Object} piece - The piece using the ability
   * @param {Object} ability - Ability definition
   * @param {Object} target - Target information
   * @returns {Object} Result with success/failure and effects
   */
  execute(state, piece, ability, target) {
    throw new Error('execute() must be implemented by subclass');
  }

  /**
   * Get valid targets for this ability
   * @param {Object} state - Game state
   * @param {Object} piece - The piece using the ability
   * @param {Object} ability - Ability definition
   * @returns {Array} Array of valid targets
   */
  getValidTargets(state, piece, ability) {
    // Use the targeting system by default
    const Targeting = require('../engine/Targeting');
    return Targeting.getValidTargets(state, piece, ability);
  }

  /**
   * Check if the ability can be used
   * @param {Object} state - Game state
   * @param {Object} piece - The piece using the ability
   * @param {Object} ability - Ability definition
   * @returns {Object} { canUse: boolean, reason?: string }
   */
  canUse(state, piece, ability) {
    // Check cooldown
    if (ability.cooldown && piece.cooldowns) {
      const lastUsed = piece.cooldowns[ability.id];
      if (lastUsed && state.turnNumber - lastUsed < ability.cooldown) {
        return { canUse: false, reason: 'On cooldown' };
      }
    }

    // Check uses per turn
    if (ability.usesPerTurn && piece.abilityUses) {
      const uses = piece.abilityUses[ability.id] || 0;
      if (uses >= ability.usesPerTurn) {
        return { canUse: false, reason: 'No uses remaining' };
      }
    }

    // Check resource cost
    if (ability.cost) {
      const resources = state.resources[piece.owner];
      for (const [resource, amount] of Object.entries(ability.cost)) {
        if ((resources[resource] || 0) < amount) {
          return { canUse: false, reason: `Not enough ${resource}` };
        }
      }
    }

    return { canUse: true };
  }
}

module.exports = {
  registerHandler,
  getHandler,
  executeAbility,
  getAbilityTargets,
  canUseAbility,
  AbilityHandler,
  handlers
};

// Load all ability handlers after exporting
// This avoids circular dependency issues
require('./ranged');
require('./gather');
require('./buff');
require('./spawn');
require('./damage');
require('./aura');
