const Targeting = require('./Targeting');
const LegalMoves = require('./LegalMoves');

/**
 * Piece values for evaluation
 */
const PIECE_VALUES = {
  character: 1000,  // Losing this loses the game
  archer: 15,
  knight: 20,
  farmer: 8,
  lumberjack: 8,
  miner: 10,
  fisher: 8
};

/**
 * Building values for evaluation
 */
const BUILDING_VALUES = {
  wall: 3,
  farm: 12,
  mine: 15,
  'fishing hut': 10
};

/**
 * Resource values for evaluation
 */
const RESOURCE_VALUES = {
  coins: 1,
  wood: 0.8,
  iron: 1.5,
  fish: 0.8,
  food: 1.2
};

/**
 * Evaluate material advantage
 */
function evaluateMaterial(state, player) {
  let score = 0;
  const opponent = player === 1 ? 2 : 1;

  // Piece values
  for (const piece of state.pieces) {
    const value = PIECE_VALUES[piece.type] || 5;
    const hpBonus = (piece.hp - 1) * 2; // Extra HP is valuable

    if (piece.owner === player) {
      score += value + hpBonus;
    } else {
      score -= value + hpBonus;
    }
  }

  // Building values
  for (const building of state.buildings) {
    const value = BUILDING_VALUES[building.type] || 5;

    if (building.owner === player) {
      score += value;
    } else {
      score -= value;
    }
  }

  // Resource values
  const myResources = state.resources[player];
  const theirResources = state.resources[opponent];

  for (const [resource, value] of Object.entries(RESOURCE_VALUES)) {
    score += (myResources[resource] || 0) * value;
    score -= (theirResources[resource] || 0) * value;
  }

  return score;
}

/**
 * Evaluate positional factors
 */
function evaluatePosition(state, player) {
  let score = 0;
  const opponent = player === 1 ? 2 : 1;

  const myChar = state.pieces.find(p => p.type === 'character' && p.owner === player);
  const theirChar = state.pieces.find(p => p.type === 'character' && p.owner === opponent);

  if (!myChar || !theirChar) return 0;

  // Distance between characters (closer might be good for aggressive play)
  const charDistance = Targeting.distance(myChar.x, myChar.y, theirChar.x, theirChar.y);

  // Count threats to enemy character
  let threatCount = 0;
  for (const piece of state.pieces) {
    if (piece.owner !== player) continue;

    const dist = Targeting.distance(piece.x, piece.y, theirChar.x, theirChar.y);

    // Piece threatening enemy character
    if (piece.ranged) {
      if (dist <= (piece.rangedRange || 8)) {
        threatCount += 3;
      }
    } else {
      if (dist <= piece.moveRange) {
        threatCount += 2;
      }
    }
  }

  // Count threats to our character (negative)
  let dangerCount = 0;
  for (const piece of state.pieces) {
    if (piece.owner === player) continue;

    const dist = Targeting.distance(piece.x, piece.y, myChar.x, myChar.y);

    if (piece.ranged) {
      if (dist <= (piece.rangedRange || 8)) {
        dangerCount += 3;
      }
    } else {
      if (dist <= piece.moveRange) {
        dangerCount += 2;
      }
    }
  }

  score += threatCount * 5;
  score -= dangerCount * 5;

  // Character safety (HP)
  score += (myChar.hp - 1) * 20;
  score -= (theirChar.hp - 1) * 20;

  // Mobility (number of legal moves is generally good)
  // This is expensive to compute, so we approximate
  const myPieceCount = state.pieces.filter(p => p.owner === player).length;
  const theirPieceCount = state.pieces.filter(p => p.owner === opponent).length;
  score += myPieceCount * 2;
  score -= theirPieceCount * 2;

  return score;
}

/**
 * Evaluate economic factors
 */
function evaluateEconomy(state, player) {
  let score = 0;
  const opponent = player === 1 ? 2 : 1;

  // Count workers
  const workerTypes = ['farmer', 'lumberjack', 'miner', 'fisher'];
  let myWorkers = 0;
  let theirWorkers = 0;

  for (const piece of state.pieces) {
    if (workerTypes.includes(piece.type)) {
      if (piece.owner === player) {
        myWorkers++;
      } else {
        theirWorkers++;
      }
    }
  }

  // More workers = better economy potential
  score += myWorkers * 3;
  score -= theirWorkers * 3;

  // Production buildings
  const productionBuildings = ['farm', 'mine', 'fishing hut'];
  for (const building of state.buildings) {
    if (productionBuildings.includes(building.type)) {
      if (building.owner === player) {
        score += 5;
      } else {
        score -= 5;
      }
    }
  }

  // Gather progress (closer to resource = better)
  const myProgress = state.gatherProgress[player];
  const theirProgress = state.gatherProgress[opponent];

  for (const resource of Object.keys(myProgress)) {
    score += (myProgress[resource] || 0) * 0.1;
    score -= (theirProgress[resource] || 0) * 0.1;
  }

  return score;
}

/**
 * Main evaluation function
 * Returns a score from the perspective of the given player
 * Positive = good for player, Negative = bad for player
 */
function evaluate(state, player) {
  // Check for game over
  if (state.winner === player) return 10000;
  if (state.winner !== null) return -10000;

  const materialScore = evaluateMaterial(state, player);
  const positionScore = evaluatePosition(state, player);
  const economyScore = evaluateEconomy(state, player);

  // Weights can be tuned
  return materialScore * 1.0 + positionScore * 0.5 + economyScore * 0.3;
}

/**
 * Evaluate all legal moves and return them sorted by score
 */
function evaluateMoves(state, player) {
  const Simulation = require('./Simulation');
  const moves = LegalMoves.getLegalMoves(state, player);

  const evaluatedMoves = moves.map(move => {
    const { state: newState } = Simulation.applyAction(state, player, move);
    const score = evaluate(newState, player);
    return { move, score };
  });

  // Sort by score (highest first)
  evaluatedMoves.sort((a, b) => b.score - a.score);

  return evaluatedMoves;
}

/**
 * Simple greedy policy - always pick the best immediate move
 */
function greedyPolicy(state, player) {
  const evaluated = evaluateMoves(state, player);
  if (evaluated.length === 0) return null;
  return evaluated[0].move;
}

module.exports = {
  PIECE_VALUES,
  BUILDING_VALUES,
  RESOURCE_VALUES,
  evaluateMaterial,
  evaluatePosition,
  evaluateEconomy,
  evaluate,
  evaluateMoves,
  greedyPolicy
};
