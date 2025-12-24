/**
 * Event types that abilities can trigger on
 */
const EventType = {
  PIECE_SPAWNED: 'piece_spawned',
  PIECE_MOVED: 'piece_moved',
  PIECE_ATTACKED: 'piece_attacked',
  PIECE_DAMAGED: 'piece_damaged',
  PIECE_DIED: 'piece_died',
  PIECE_CAPTURED: 'piece_captured',
  BUILDING_BUILT: 'building_built',
  BUILDING_DAMAGED: 'building_damaged',
  BUILDING_DESTROYED: 'building_destroyed',
  TURN_START: 'turn_start',
  TURN_END: 'turn_end',
  RESOURCE_GAINED: 'resource_gained',
  RESOURCE_SPENT: 'resource_spent',
  ABILITY_USED: 'ability_used',
  EQUIPMENT_ADDED: 'equipment_added'
};

/**
 * Create an event object
 */
function createEvent(type, payload) {
  return {
    type,
    timestamp: Date.now(),
    ...payload
  };
}

/**
 * Event queue for processing triggered effects
 */
class EventQueue {
  constructor() {
    this.queue = [];
    this.listeners = new Map();
  }

  /**
   * Register a listener for an event type
   */
  on(eventType, callback) {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, []);
    }
    this.listeners.get(eventType).push(callback);
  }

  /**
   * Remove a listener
   */
  off(eventType, callback) {
    if (this.listeners.has(eventType)) {
      const callbacks = this.listeners.get(eventType);
      const index = callbacks.indexOf(callback);
      if (index > -1) {
        callbacks.splice(index, 1);
      }
    }
  }

  /**
   * Emit an event
   */
  emit(event) {
    this.queue.push(event);
  }

  /**
   * Process all queued events
   * Returns array of triggered effects
   */
  processQueue(state, getAbilityHandler) {
    const triggeredEffects = [];

    while (this.queue.length > 0) {
      const event = this.queue.shift();

      // Call registered listeners
      if (this.listeners.has(event.type)) {
        for (const callback of this.listeners.get(event.type)) {
          callback(event, state);
        }
      }

      // Check all pieces for triggered abilities
      for (const piece of state.pieces) {
        const triggers = this.checkPieceTriggeredAbilities(state, piece, event, getAbilityHandler);
        triggeredEffects.push(...triggers);
      }

      // Check buildings for triggered abilities
      for (const building of state.buildings) {
        const triggers = this.checkBuildingTriggeredAbilities(state, building, event, getAbilityHandler);
        triggeredEffects.push(...triggers);
      }

      // Check global effects
      if (state.globalEffects) {
        for (const effect of state.globalEffects) {
          if (effect.trigger === event.type) {
            if (this.checkTriggerCondition(state, null, effect, event)) {
              triggeredEffects.push({
                source: null,
                ability: effect,
                event
              });
            }
          }
        }
      }
    }

    return triggeredEffects;
  }

  /**
   * Check if a piece has any abilities triggered by this event
   */
  checkPieceTriggeredAbilities(state, piece, event, getAbilityHandler) {
    const triggers = [];

    // Get piece abilities from definition (to be implemented with data system)
    const abilities = piece.abilities || [];

    for (const abilityId of abilities) {
      const handler = getAbilityHandler ? getAbilityHandler(abilityId) : null;
      if (handler && handler.trigger === event.type) {
        if (this.checkTriggerCondition(state, piece, handler, event)) {
          triggers.push({
            source: piece,
            ability: handler,
            event
          });
        }
      }
    }

    return triggers;
  }

  /**
   * Check if a building has any abilities triggered by this event
   */
  checkBuildingTriggeredAbilities(state, building, event, getAbilityHandler) {
    const triggers = [];

    const abilities = building.abilities || [];

    for (const abilityId of abilities) {
      const handler = getAbilityHandler ? getAbilityHandler(abilityId) : null;
      if (handler && handler.trigger === event.type) {
        if (this.checkTriggerCondition(state, building, handler, event)) {
          triggers.push({
            source: building,
            ability: handler,
            event
          });
        }
      }
    }

    return triggers;
  }

  /**
   * Check if a trigger condition is met
   */
  checkTriggerCondition(state, source, ability, event) {
    if (!ability.triggerCondition) return true;

    const condition = ability.triggerCondition;

    switch (condition) {
      case 'killed_by_self':
        return event.killer && source && event.killer.id === source.id;

      case 'killed_ally':
        return event.piece && source && event.piece.owner === source.owner;

      case 'killed_enemy':
        return event.piece && source && event.piece.owner !== source.owner;

      case 'self_damaged':
        return event.target && source && event.target.id === source.id;

      case 'ally_damaged':
        return event.target && source && event.target.owner === source.owner;

      case 'nearby':
        if (!event.position || !source) return false;
        const dist = Math.abs(event.position.x - source.x) + Math.abs(event.position.y - source.y);
        return dist <= (ability.triggerRange || 3);

      default:
        // Custom condition function
        if (typeof condition === 'function') {
          return condition(state, source, event);
        }
        return true;
    }
  }

  /**
   * Clear the queue
   */
  clear() {
    this.queue = [];
  }
}

/**
 * Create events for common game actions
 */
const GameEvents = {
  pieceSpawned(piece, spawner) {
    return createEvent(EventType.PIECE_SPAWNED, {
      piece,
      spawner,
      position: { x: piece.x, y: piece.y }
    });
  },

  pieceMoved(piece, fromX, fromY, toX, toY) {
    return createEvent(EventType.PIECE_MOVED, {
      piece,
      from: { x: fromX, y: fromY },
      to: { x: toX, y: toY }
    });
  },

  pieceAttacked(attacker, target, damage) {
    return createEvent(EventType.PIECE_ATTACKED, {
      attacker,
      target,
      damage,
      position: { x: target.x, y: target.y }
    });
  },

  pieceDamaged(piece, damage, source) {
    return createEvent(EventType.PIECE_DAMAGED, {
      target: piece,
      damage,
      source,
      position: { x: piece.x, y: piece.y }
    });
  },

  pieceDied(piece, killer) {
    return createEvent(EventType.PIECE_DIED, {
      piece,
      killer,
      position: { x: piece.x, y: piece.y }
    });
  },

  pieceCaptured(piece, capturer) {
    return createEvent(EventType.PIECE_CAPTURED, {
      piece,
      capturer,
      position: { x: piece.x, y: piece.y }
    });
  },

  buildingBuilt(building, builder) {
    return createEvent(EventType.BUILDING_BUILT, {
      building,
      builder,
      position: { x: building.x, y: building.y }
    });
  },

  buildingDamaged(building, damage, source) {
    return createEvent(EventType.BUILDING_DAMAGED, {
      building,
      damage,
      source,
      position: { x: building.x, y: building.y }
    });
  },

  buildingDestroyed(building, destroyer) {
    return createEvent(EventType.BUILDING_DESTROYED, {
      building,
      destroyer,
      position: { x: building.x, y: building.y }
    });
  },

  turnStart(player) {
    return createEvent(EventType.TURN_START, { player });
  },

  turnEnd(player) {
    return createEvent(EventType.TURN_END, { player });
  },

  resourceGained(player, resource, amount) {
    return createEvent(EventType.RESOURCE_GAINED, {
      player,
      resource,
      amount
    });
  },

  resourceSpent(player, resource, amount) {
    return createEvent(EventType.RESOURCE_SPENT, {
      player,
      resource,
      amount
    });
  },

  abilityUsed(piece, ability, target) {
    return createEvent(EventType.ABILITY_USED, {
      piece,
      ability,
      target
    });
  },

  equipmentAdded(piece, equipment) {
    return createEvent(EventType.EQUIPMENT_ADDED, {
      piece,
      equipment
    });
  }
};

module.exports = {
  EventType,
  createEvent,
  EventQueue,
  GameEvents
};
