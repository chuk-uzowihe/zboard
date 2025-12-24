const GameState = require('./GameState');
const GameEngine = require('./GameEngine');
const Events = require('./Events');
const Targeting = require('./Targeting');
const LegalMoves = require('./LegalMoves');
const Simulation = require('./Simulation');
const Evaluation = require('./Evaluation');
const Data = require('../data');

module.exports = {
  // Data exports
  Data,
  // GameState exports
  MAP_WIDTH: GameState.MAP_WIDTH,
  MAP_HEIGHT: GameState.MAP_HEIGHT,
  STARTING_WOOD: GameState.STARTING_WOOD,
  STARTING_COINS: GameState.STARTING_COINS,
  TIMER_SECONDS: GameState.TIMER_SECONDS,
  cloneState: GameState.cloneState,
  generateTerrain: GameState.generateTerrain,
  createInitialGameState: GameState.createInitialGameState,
  serializeState: GameState.serializeState,

  // GameEngine exports
  MOVES: GameEngine.MOVES,
  PIECE_STATS: GameEngine.PIECE_STATS,
  getPieceStats: GameEngine.getPieceStats,
  parseSellCommand: GameEngine.parseSellCommand,
  distance: GameEngine.distance,
  isInRange: GameEngine.isInRange,
  getCharacter: GameEngine.getCharacter,
  hasLineOfSight: GameEngine.hasLineOfSight,
  isValidPosition: GameEngine.isValidPosition,
  isOccupied: GameEngine.isOccupied,
  canAttackPosition: GameEngine.canAttackPosition,
  getAvailableDamageAtPosition: GameEngine.getAvailableDamageAtPosition,
  processMove: GameEngine.processMove,
  processAttack: GameEngine.processAttack,
  processAction: GameEngine.processAction,
  endTurn: GameEngine.endTurn,
  parsePosition: GameEngine.parsePosition,
  positionToNotation: GameEngine.positionToNotation,
  processTextCommand: GameEngine.processTextCommand,

  // Events exports
  EventType: Events.EventType,
  createEvent: Events.createEvent,
  EventQueue: Events.EventQueue,
  GameEvents: Events.GameEvents,

  // Targeting exports
  TargetType: Targeting.TargetType,
  TargetCategory: Targeting.TargetCategory,
  AoeShape: Targeting.AoeShape,
  getTilesInRange: Targeting.getTilesInRange,
  getAoeTiles: Targeting.getAoeTiles,
  isValidTarget: Targeting.isValidTarget,
  getValidTargets: Targeting.getValidTargets,
  getAffectedEntities: Targeting.getAffectedEntities,
  checkAffectedFilter: Targeting.checkAffectedFilter,

  // LegalMoves exports
  ActionType: LegalMoves.ActionType,
  getLegalMoves: LegalMoves.getLegalMoves,
  getLegalMoveCounts: LegalMoves.getLegalMoveCounts,
  isLegalAction: LegalMoves.isLegalAction,
  getMovementActions: LegalMoves.getMovementActions,
  getAttackActions: LegalMoves.getAttackActions,
  getSummonActions: LegalMoves.getSummonActions,
  getBuildActions: LegalMoves.getBuildActions,
  getGatherActions: LegalMoves.getGatherActions,
  getEquipActions: LegalMoves.getEquipActions,
  getSellActions: LegalMoves.getSellActions,

  // Simulation exports
  applyAction: Simulation.applyAction,
  randomPolicy: Simulation.randomPolicy,
  simulateGame: Simulation.simulateGame,
  runSimulations: Simulation.runSimulations,
  mctsSearch: Simulation.mctsSearch,

  // Evaluation exports
  evaluate: Evaluation.evaluate,
  evaluateMoves: Evaluation.evaluateMoves,
  greedyPolicy: Evaluation.greedyPolicy,
  PIECE_VALUES: Evaluation.PIECE_VALUES,
  BUILDING_VALUES: Evaluation.BUILDING_VALUES
};
