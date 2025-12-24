const { cloneState } = require('./GameState');
const GameEngine = require('./GameEngine');
const LegalMoves = require('./LegalMoves');

/**
 * Apply an action to a state (immutably)
 * Returns new state and result
 */
function applyAction(state, player, action) {
  const newState = cloneState(state);

  let result;

  switch (action.type) {
    case LegalMoves.ActionType.MOVE:
      result = GameEngine.processMove(newState, player, action.pieceId, action.toX, action.toY);
      break;

    case LegalMoves.ActionType.ATTACK:
      result = GameEngine.processAttack(newState, player, action.pieceId, action.targetX, action.targetY);
      break;

    case LegalMoves.ActionType.SUMMON:
    case LegalMoves.ActionType.BUILD:
    case LegalMoves.ActionType.GATHER:
    case LegalMoves.ActionType.EQUIP:
    case LegalMoves.ActionType.SELL:
      result = GameEngine.processAction(
        newState,
        player,
        action.pieceId || null,
        action.targetX || 0,
        action.targetY || 0,
        action.command
      );
      break;

    default:
      result = { success: false, reason: 'Unknown action type' };
  }

  if (result.success) {
    GameEngine.endTurn(newState);
  }

  return { state: newState, result };
}

/**
 * Random action selection policy
 */
function randomPolicy(state, player) {
  const moves = LegalMoves.getLegalMoves(state, player);
  if (moves.length === 0) return null;
  return moves[Math.floor(Math.random() * moves.length)];
}

/**
 * Simulate a single game from the current state
 * Returns: { winner, turns, finalState }
 */
function simulateGame(initialState, policy1 = randomPolicy, policy2 = randomPolicy, maxTurns = 200) {
  let state = cloneState(initialState);
  state.phase = 'playing';
  let turns = 0;

  while (state.phase === 'playing' && turns < maxTurns) {
    const player = state.currentTurn;
    const policy = player === 1 ? policy1 : policy2;

    const action = policy(state, player);

    if (!action) {
      // No legal moves - forfeit turn
      GameEngine.endTurn(state);
      turns++;
      continue;
    }

    const { state: newState, result } = applyAction(state, player, action);
    state = newState;
    turns++;

    // Check for game over
    if (state.winner || state.phase === 'ended') {
      break;
    }
  }

  return {
    winner: state.winner,
    turns,
    finalState: state,
    draw: turns >= maxTurns && !state.winner
  };
}

/**
 * Run multiple simulations and collect statistics
 */
function runSimulations(initialState, count, policy1 = randomPolicy, policy2 = randomPolicy) {
  const results = {
    player1Wins: 0,
    player2Wins: 0,
    draws: 0,
    totalTurns: 0,
    games: []
  };

  for (let i = 0; i < count; i++) {
    const gameResult = simulateGame(initialState, policy1, policy2);

    if (gameResult.winner === 1) {
      results.player1Wins++;
    } else if (gameResult.winner === 2) {
      results.player2Wins++;
    } else {
      results.draws++;
    }

    results.totalTurns += gameResult.turns;
    results.games.push({
      winner: gameResult.winner,
      turns: gameResult.turns,
      draw: gameResult.draw
    });
  }

  results.averageTurns = results.totalTurns / count;
  results.player1WinRate = results.player1Wins / count;
  results.player2WinRate = results.player2Wins / count;

  return results;
}

/**
 * Monte Carlo Tree Search node
 */
class MCTSNode {
  constructor(state, parent = null, action = null, player = null) {
    this.state = state;
    this.parent = parent;
    this.action = action;
    this.player = player || state.currentTurn;
    this.children = [];
    this.visits = 0;
    this.wins = 0;
    this.untriedActions = null;
  }

  isFullyExpanded() {
    if (this.untriedActions === null) {
      this.untriedActions = LegalMoves.getLegalMoves(this.state, this.player);
    }
    return this.untriedActions.length === 0;
  }

  isTerminal() {
    return this.state.phase === 'ended' || this.state.winner !== null;
  }

  ucb1(explorationParam = 1.414) {
    if (this.visits === 0) return Infinity;
    return (this.wins / this.visits) +
           explorationParam * Math.sqrt(Math.log(this.parent.visits) / this.visits);
  }

  bestChild(explorationParam = 1.414) {
    return this.children.reduce((best, child) => {
      const ucb = child.ucb1(explorationParam);
      return ucb > best.ucb ? { node: child, ucb } : best;
    }, { node: null, ucb: -Infinity }).node;
  }

  expand() {
    if (this.untriedActions === null) {
      this.untriedActions = LegalMoves.getLegalMoves(this.state, this.player);
    }

    if (this.untriedActions.length === 0) return null;

    const actionIndex = Math.floor(Math.random() * this.untriedActions.length);
    const action = this.untriedActions.splice(actionIndex, 1)[0];

    const { state: newState } = applyAction(this.state, this.player, action);
    const child = new MCTSNode(newState, this, action);
    this.children.push(child);

    return child;
  }

  backpropagate(winner) {
    this.visits++;
    if (winner === this.player) {
      this.wins++;
    } else if (winner !== null) {
      // Loss counts as negative (or we could track losses separately)
    }
    // Draw doesn't change wins

    if (this.parent) {
      this.parent.backpropagate(winner);
    }
  }
}

/**
 * Run MCTS to find best action
 */
function mctsSearch(state, player, iterations = 1000, explorationParam = 1.414) {
  const root = new MCTSNode(cloneState(state), null, null, player);

  for (let i = 0; i < iterations; i++) {
    let node = root;

    // Selection - traverse to a leaf
    while (!node.isTerminal() && node.isFullyExpanded()) {
      node = node.bestChild(explorationParam);
      if (!node) break;
    }

    // Expansion
    if (node && !node.isTerminal() && !node.isFullyExpanded()) {
      node = node.expand();
    }

    // Simulation
    let winner = null;
    if (node) {
      if (node.isTerminal()) {
        winner = node.state.winner;
      } else {
        const simResult = simulateGame(node.state, randomPolicy, randomPolicy, 100);
        winner = simResult.winner;
      }

      // Backpropagation
      node.backpropagate(winner);
    }
  }

  // Return best action (most visited child)
  if (root.children.length === 0) {
    return randomPolicy(state, player);
  }

  const bestChild = root.children.reduce((best, child) => {
    return child.visits > best.visits ? child : best;
  }, root.children[0]);

  return bestChild.action;
}

module.exports = {
  applyAction,
  randomPolicy,
  simulateGame,
  runSimulations,
  MCTSNode,
  mctsSearch
};
