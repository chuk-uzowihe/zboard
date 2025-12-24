const path = require('path');

// Load JSON data
const pieces = require('./pieces.json');
const buildings = require('./buildings.json');
const abilities = require('./abilities.json');
const moves = require('./moves.json');

/**
 * Get piece definition by type
 */
function getPieceDefinition(type) {
  return pieces[type] || null;
}

/**
 * Get building definition by type
 */
function getBuildingDefinition(type) {
  return buildings[type] || null;
}

/**
 * Get ability definition by id
 */
function getAbilityDefinition(id) {
  return abilities[id] || null;
}

/**
 * Get move definition by command text
 */
function getMoveDefinition(command) {
  return moves[command] || null;
}

/**
 * Get all piece types
 */
function getAllPieceTypes() {
  return Object.keys(pieces);
}

/**
 * Get all building types
 */
function getAllBuildingTypes() {
  return Object.keys(buildings);
}

/**
 * Get all ability ids
 */
function getAllAbilityIds() {
  return Object.keys(abilities);
}

/**
 * Get all move commands
 */
function getAllMoveCommands() {
  return Object.keys(moves).filter(k => !k.startsWith('_'));
}

/**
 * Get pieces by tag
 */
function getPiecesByTag(tag) {
  return Object.entries(pieces)
    .filter(([_, def]) => def.tags && def.tags.includes(tag))
    .map(([type, def]) => ({ type, ...def }));
}

/**
 * Get abilities by type
 */
function getAbilitiesByType(type) {
  return Object.entries(abilities)
    .filter(([_, def]) => def.type === type)
    .map(([id, def]) => ({ id, ...def }));
}

/**
 * Create piece instance from definition
 */
function createPieceFromDefinition(type, owner, x, y, idSuffix) {
  const def = getPieceDefinition(type);
  if (!def) return null;

  return {
    id: `p${owner}-${type}-${idSuffix || Date.now()}`,
    type,
    owner,
    x,
    y,
    hp: def.stats.hp,
    maxHp: def.stats.hp,
    moveRange: def.stats.moveRange,
    ranged: def.tags && def.tags.includes('ranged'),
    rangedRange: def.stats.rangedRange || (def.tags && def.tags.includes('ranged') ? 8 : 0),
    abilities: def.abilities || []
  };
}

/**
 * Create building instance from definition
 */
function createBuildingFromDefinition(type, owner, x, y, idSuffix) {
  const def = getBuildingDefinition(type);
  if (!def) return null;

  return {
    id: `b${owner}-${type}-${idSuffix || Date.now()}`,
    type,
    owner,
    x,
    y,
    hp: def.stats.hp,
    maxHp: def.stats.hp,
    abilities: def.abilities || []
  };
}

/**
 * Get cost for a summon/build action
 */
function getCostForMove(command) {
  const moveDef = getMoveDefinition(command);
  if (!moveDef) return null;

  if (moveDef.type === 'summon') {
    const pieceDef = getPieceDefinition(moveDef.piece);
    return pieceDef ? pieceDef.cost : null;
  }

  if (moveDef.type === 'build') {
    const buildingDef = getBuildingDefinition(moveDef.building);
    return buildingDef ? buildingDef.cost : null;
  }

  if (moveDef.type === 'equip') {
    const abilityDef = getAbilityDefinition(moveDef.ability);
    return abilityDef ? abilityDef.cost : null;
  }

  return null;
}

module.exports = {
  // Raw data
  pieces,
  buildings,
  abilities,
  moves,

  // Getters
  getPieceDefinition,
  getBuildingDefinition,
  getAbilityDefinition,
  getMoveDefinition,

  // List functions
  getAllPieceTypes,
  getAllBuildingTypes,
  getAllAbilityIds,
  getAllMoveCommands,

  // Query functions
  getPiecesByTag,
  getAbilitiesByType,

  // Factory functions
  createPieceFromDefinition,
  createBuildingFromDefinition,

  // Utility
  getCostForMove
};
