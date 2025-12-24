// Game constants
const MAP_WIDTH = 20;
const MAP_HEIGHT = 16;
const STARTING_WOOD = 10;
const STARTING_COINS = 25;
const TIMER_SECONDS = 300; // 5 minutes per player

/**
 * Clone game state (deep copy)
 */
function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

/**
 * Generate terrain map
 */
function generateTerrain() {
  const terrain = [];
  for (let y = 0; y < MAP_HEIGHT; y++) {
    const row = [];
    for (let x = 0; x < MAP_WIDTH; x++) {
      // Ocean on bottom (y = MAP_HEIGHT - 1 to MAP_HEIGHT - 3)
      if (y >= MAP_HEIGHT - 3) {
        row.push('ocean');
      }
      // Forest on top (y = 0 to 2)
      else if (y <= 2) {
        row.push('forest');
      }
      // Mountains scattered in middle (adjusted for smaller board)
      else if ((x + y) % 7 === 0 && y > 3 && y < MAP_HEIGHT - 4) {
        row.push('mountain');
      }
      // Grass everywhere else
      else {
        row.push('grass');
      }
    }
    terrain.push(row);
  }
  return terrain;
}

/**
 * Create initial game state
 */
function createInitialGameState(roomId) {
  return {
    roomId,
    terrain: generateTerrain(),
    pieces: [
      // Player 1 - King (character) moves 1 square like chess king
      {
        id: 'p1-king',
        type: 'character',
        owner: 1,
        x: 2,
        y: Math.floor(MAP_HEIGHT / 2),
        hp: 1,
        maxHp: 1,
        moveRange: 1,
        damage: 1,
        hasHorse: false
      },
      // Player 1 - Knight
      {
        id: 'p1-knight',
        type: 'knight',
        owner: 1,
        x: 3,
        y: Math.floor(MAP_HEIGHT / 2) - 1,
        hp: 1,
        maxHp: 1,
        moveRange: 5,
        damage: 1,
        hasHorse: false
      },
      // Player 1 - Archer
      {
        id: 'p1-archer',
        type: 'archer',
        owner: 1,
        x: 3,
        y: Math.floor(MAP_HEIGHT / 2) + 1,
        hp: 1,
        maxHp: 1,
        moveRange: 2,
        damage: 1,
        ranged: true,
        rangedRange: 8
      },
      // Player 1 - Farmer
      {
        id: 'p1-farmer',
        type: 'farmer',
        owner: 1,
        x: 2,
        y: Math.floor(MAP_HEIGHT / 2) + 1,
        hp: 1,
        maxHp: 1,
        moveRange: 2,
        damage: 1
      },
      // Player 2 - King (character) moves 1 square like chess king
      {
        id: 'p2-king',
        type: 'character',
        owner: 2,
        x: MAP_WIDTH - 3,
        y: Math.floor(MAP_HEIGHT / 2),
        hp: 1,
        maxHp: 1,
        moveRange: 1,
        damage: 1,
        hasHorse: false
      },
      // Player 2 - Knight
      {
        id: 'p2-knight',
        type: 'knight',
        owner: 2,
        x: MAP_WIDTH - 4,
        y: Math.floor(MAP_HEIGHT / 2) - 1,
        hp: 1,
        maxHp: 1,
        moveRange: 5,
        damage: 1,
        hasHorse: false
      },
      // Player 2 - Archer
      {
        id: 'p2-archer',
        type: 'archer',
        owner: 2,
        x: MAP_WIDTH - 4,
        y: Math.floor(MAP_HEIGHT / 2) + 1,
        hp: 1,
        maxHp: 1,
        moveRange: 2,
        damage: 1,
        ranged: true,
        rangedRange: 8
      },
      // Player 2 - Farmer
      {
        id: 'p2-farmer',
        type: 'farmer',
        owner: 2,
        x: MAP_WIDTH - 3,
        y: Math.floor(MAP_HEIGHT / 2) + 1,
        hp: 1,
        maxHp: 1,
        moveRange: 2,
        damage: 1
      }
    ],
    buildings: [],
    resources: {
      1: { wood: STARTING_WOOD, coins: STARTING_COINS, iron: 0, fish: 0, food: 0 },
      2: { wood: STARTING_WOOD, coins: STARTING_COINS, iron: 0, fish: 0, food: 0 }
    },
    gatherProgress: {
      1: { wood: 0, iron: 0, fish: 0, food: 0 },
      2: { wood: 0, iron: 0, fish: 0, food: 0 }
    },
    currentTurn: 1,
    timers: {
      1: TIMER_SECONDS,
      2: TIMER_SECONDS
    },
    turnStartTime: null,
    winner: null,
    phase: 'waiting' // waiting, playing, ended
  };
}

/**
 * Serialize state for transmission (removes any non-serializable data)
 */
function serializeState(state) {
  return JSON.parse(JSON.stringify(state));
}

module.exports = {
  MAP_WIDTH,
  MAP_HEIGHT,
  STARTING_WOOD,
  STARTING_COINS,
  TIMER_SECONDS,
  cloneState,
  generateTerrain,
  createInitialGameState,
  serializeState
};
