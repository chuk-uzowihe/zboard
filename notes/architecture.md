# ZBoard Architecture

## Project Structure

```
zboard/
  server.js              # WebSocket server (thin layer, delegates to engine)
  package.json

  public/
    index.html           # Game UI
    style.css            # Styling
    game.js              # Client-side rendering & input

  src/
    engine/              # Core game logic
      GameState.js       # State creation, cloning, serialization
      GameEngine.js      # Move/attack/action processing
      Events.js          # Event system for triggered abilities
      Targeting.js       # Flexible targeting system
      LegalMoves.js      # Enumerate all legal moves
      Simulation.js      # Game simulation, MCTS search
      Evaluation.js      # Position evaluation for AI
      index.js           # Unified exports

    data/                # Data-driven definitions
      pieces.json        # All piece types
      buildings.json     # All building types
      abilities.json     # All ability definitions
      moves.json         # Text command -> action mapping
      index.js           # Data loader utilities

    abilities/           # Ability type handlers
      index.js           # Handler registry
      ranged.js          # Ranged attacks
      gather.js          # Resource gathering
      buff.js            # Stat modifications (armor, horse)
      spawn.js           # Summoning pieces/buildings
      damage.js          # Direct damage (fireball, etc)
      aura.js            # Proximity effects

  notes/
    description.md       # Original game concept
    scratchnotes.md      # Detailed design notes
    architecture.md      # This file
```

---

## Adding New Content

### Adding a New Piece

1. **Edit `src/data/pieces.json`:**
```json
{
  "necromancer": {
    "displayName": "Necromancer",
    "cost": { "coins": 5 },
    "stats": { "hp": 2, "moveRange": 2 },
    "abilities": ["raise_skeleton", "life_drain"],
    "tags": ["unit", "magic", "summon"]
  }
}
```

2. **If new abilities, edit `src/data/abilities.json`:**
```json
{
  "raise_skeleton": {
    "id": "raise_skeleton",
    "type": "spawn",
    "trigger": "piece_died",
    "triggerCondition": "killed_by_self",
    "piece": "skeleton",
    "spawnLocation": "target_position"
  }
}
```

3. **Add text command to `src/data/moves.json`:**
```json
{
  "necromancer": {
    "type": "summon",
    "piece": "necromancer",
    "description": "Summon a necromancer"
  }
}
```

4. **No code changes needed** if ability types already exist.

### Adding a New Ability Type

1. Create handler in `src/abilities/newtype.js`
2. Extend `AbilityHandler` class
3. Implement `execute()`, `getValidTargets()`, `canUse()`
4. Register with `registerHandler('newtype', handler)`
5. Add require to `src/abilities/index.js`

---

## Key Systems

### Event System (`Events.js`)

Abilities can trigger on game events:
- `PIECE_DIED` - when a piece is killed
- `PIECE_MOVED` - when a piece moves
- `PIECE_ATTACKED` - when a piece attacks
- `PIECE_DAMAGED` - when a piece takes damage
- `TURN_START` / `TURN_END`
- `BUILDING_DESTROYED`
- `RESOURCE_GAINED`

Example triggered ability:
```json
{
  "raise_skeleton": {
    "type": "spawn",
    "trigger": "piece_died",
    "triggerCondition": "killed_by_self",
    "piece": "skeleton"
  }
}
```

### Targeting System (`Targeting.js`)

Flexible targeting for abilities:
- `tile` - target a specific tile
- `piece` - target a specific piece
- `self` - affects the caster
- `none` - no target needed
- `direction` - cardinal direction

With constraints:
- `range` - max distance
- `requireLoS` - line of sight check
- `validTargets` - what can be targeted (enemy_piece, ally_piece, building, empty)
- `areaOfEffect` - splash damage shapes (circle, line, cross)

### Legal Move Enumeration (`LegalMoves.js`)

Get all legal actions for a player:
```javascript
const moves = getLegalMoves(state, player);
// Returns array of action objects with type, pieceId, targets, etc.
```

Action types:
- `MOVE` - move a piece
- `ATTACK` - attack (melee or ranged)
- `SUMMON` - summon a new piece
- `BUILD` - build a building
- `GATHER` - gather resources
- `EQUIP` - equip item to piece
- `SELL` - sell resources for coins

---

## AI Interface

### Simulation (`Simulation.js`)

```javascript
// Apply action immutably
const { state: newState, result } = applyAction(state, player, action);

// Simulate a game with policies
const gameResult = simulateGame(state, policy1, policy2, maxTurns);

// Run many simulations
const stats = runSimulations(state, 1000, randomPolicy, randomPolicy);

// MCTS search for best move
const bestAction = mctsSearch(state, player, iterations);
```

### Evaluation (`Evaluation.js`)

```javascript
// Evaluate position (positive = good for player)
const score = evaluate(state, player);

// Get moves sorted by evaluation
const rankedMoves = evaluateMoves(state, player);

// Greedy policy (picks highest-evaluated move)
const action = greedyPolicy(state, player);
```

Evaluation factors:
- **Material**: piece values, building values, resources
- **Position**: threats to enemy character, danger to own character
- **Economy**: worker count, production buildings, gather progress

---

## Usage Examples

### From Server
```javascript
const { createInitialGameState, processMove, processAction, endTurn } = require('./src/engine');

const state = createInitialGameState(roomId);
const result = processMove(state, player, pieceId, targetX, targetY);
if (result.success) endTurn(state);
```

### For AI Balancing
```javascript
const engine = require('./src/engine');

const state = engine.createInitialGameState('test');
state.phase = 'playing';

// Get all 250+ legal moves at game start
const moves = engine.getLegalMoves(state, 1);

// Simulate 1000 random games
const results = engine.runSimulations(state, 1000);
console.log(`P1 win rate: ${results.player1WinRate}`);

// Find best move with MCTS
const bestMove = engine.mctsSearch(state, 1, 5000);
```

### For Testing Balance
```javascript
// Compare greedy vs random
const results = engine.runSimulations(
  state,
  100,
  engine.greedyPolicy,  // P1
  engine.randomPolicy   // P2
);
// If greedyPolicy wins significantly more, evaluation is working
```
