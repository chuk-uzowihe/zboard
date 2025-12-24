const TILE_SIZE = 24;
const MAP_WIDTH = 20;
const MAP_HEIGHT = 16;

// Colors (8-bit style)
const COLORS = {
  grass: '#228b22',
  forest: '#006400',
  ocean: '#1e90ff',
  mountain: '#696969',
  gridLine: '#1a1a2e',

  // Pieces
  character1: '#ff6b6b',
  character2: '#4ecdc4',
  archer: '#ffa500',
  knight: '#c0c0c0',
  farmer: '#8b4513',
  lumberjack: '#a0522d',
  miner: '#708090',
  fisher: '#00ced1',

  // Buildings
  wall: '#808080',
  farm: '#daa520',
  mine: '#2f4f4f',
  'fishing hut': '#5f9ea0',

  // UI
  selected: '#ffff00',
  validMove: 'rgba(255, 255, 0, 0.3)',
  enemyHighlight: 'rgba(255, 0, 0, 0.3)'
};

let canvas, ctx;
let ws;
let gameState = null;
let myPlayer = null;
let selectedPiece = null;
let targetTile = null;
let inputMode = null; // null, 'action', 'attack'
let timerInterval = null;

// DOM elements
let menuEl, gameEl, roomInfoEl;
let actionInputEl, actionTextEl;
let statusBarEl, resourceDisplayEl;
let p1TimerEl, p2TimerEl, turnIndicatorEl;

function init() {
  canvas = document.getElementById('canvas');
  ctx = canvas.getContext('2d');
  canvas.width = MAP_WIDTH * TILE_SIZE;
  canvas.height = MAP_HEIGHT * TILE_SIZE;

  menuEl = document.getElementById('menu');
  gameEl = document.getElementById('game');
  roomInfoEl = document.getElementById('roomInfo');
  actionInputEl = document.getElementById('actionInput');
  actionTextEl = document.getElementById('actionText');
  statusBarEl = document.getElementById('statusBar');
  resourceDisplayEl = document.getElementById('resourceDisplay');
  p1TimerEl = document.getElementById('p1Timer');
  p2TimerEl = document.getElementById('p2Timer');
  turnIndicatorEl = document.getElementById('turnIndicator');

  document.getElementById('createBtn').onclick = createGame;
  document.getElementById('joinBtn').onclick = joinGame;
  document.getElementById('actionSubmit').onclick = submitAction;
  document.getElementById('actionCancel').onclick = cancelAction;

  canvas.addEventListener('click', handleClick);
  canvas.addEventListener('contextmenu', handleRightClick);
  canvas.addEventListener('auxclick', handleMiddleClick);

  actionTextEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitAction();
    if (e.key === 'Escape') cancelAction();
  });

  // Check URL for room code
  const params = new URLSearchParams(window.location.search);
  const roomCode = params.get('room');
  if (roomCode) {
    document.getElementById('roomInput').value = roomCode;
  }
}

function connectWS() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${protocol}//${window.location.host}`);

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    handleMessage(data);
  };

  ws.onerror = () => {
    roomInfoEl.textContent = 'Connection error';
  };

  ws.onclose = () => {
    setStatus('Disconnected', 'error');
  };

  return new Promise((resolve) => {
    ws.onopen = resolve;
  });
}

async function createGame() {
  await connectWS();
  ws.send(JSON.stringify({ type: 'create' }));
}

async function joinGame() {
  const roomId = document.getElementById('roomInput').value.trim();
  if (!roomId) {
    roomInfoEl.textContent = 'Enter a room code';
    return;
  }
  await connectWS();
  ws.send(JSON.stringify({ type: 'join', roomId }));
}

function handleMessage(data) {
  switch (data.type) {
    case 'created':
      myPlayer = data.player;
      gameState = data.state;
      const shareUrl = `${window.location.origin}?room=${data.roomId}`;
      roomInfoEl.innerHTML = `Room: <strong>${data.roomId}</strong><br>Share: <a href="${shareUrl}" style="color:#4ecca3">${shareUrl}</a><br>Waiting for opponent...`;
      break;

    case 'joined':
      myPlayer = data.player;
      gameState = data.state;
      startGame();
      break;

    case 'opponent_joined':
      gameState = data.state;
      startGame();
      break;

    case 'moved':
    case 'attacked':
    case 'action_complete':
      gameState = data.state;
      if (data.result.captured) {
        setStatus(`Captured ${data.result.captured.type}!`, 'success');
      } else if (data.result.killed) {
        setStatus(`Killed ${data.result.killed.type}!`, 'success');
      } else if (data.result.damaged) {
        setStatus(`Damaged ${data.result.damaged.type}`, 'success');
      } else if (data.result.summoned) {
        setStatus(`Summoned ${data.result.summoned.type}`, 'success');
      } else if (data.result.built) {
        setStatus(`Built ${data.result.built.type}`, 'success');
      } else if (data.result.gathered) {
        const msg = data.result.complete
          ? `Gathered 1 ${data.result.gathered}!`
          : `Gathering ${data.result.gathered}... (${data.result.progress}/8)`;
        setStatus(msg, 'success');
      } else if (data.result.equipped) {
        setStatus(`Equipped ${data.result.equipped}`, 'success');
      } else if (data.result.sold) {
        setStatus(`Sold ${data.result.sold.amount} ${data.result.sold.resource}`, 'success');
      }
      selectedPiece = null;
      render();
      checkWinner();
      break;

    case 'turn_forfeit':
      gameState = data.state;
      setStatus(`Turn forfeit: ${data.reason}`, 'error');
      selectedPiece = null;
      render();
      break;

    case 'move_failed':
    case 'attack_failed':
    case 'action_failed':
      setStatus(data.reason, 'error');
      break;

    case 'action_retry':
      setStatus(`${data.reason} - try again`, 'error');
      break;

    case 'timeout':
      gameState = data.state;
      endGame(`Player ${data.winner} wins on time!`);
      break;

    case 'opponent_left':
      setStatus('Opponent disconnected', 'error');
      break;

    case 'error':
      setStatus(data.message, 'error');
      break;
  }
}

function startGame() {
  menuEl.style.display = 'none';
  gameEl.style.display = 'block';
  render();
  startTimerUpdate();
}

function startTimerUpdate() {
  timerInterval = setInterval(() => {
    if (!gameState || gameState.phase !== 'playing') return;
    updateTimerDisplay();
  }, 100);
}

function updateTimerDisplay() {
  const t1 = Math.max(0, gameState.timers[1]);
  const t2 = Math.max(0, gameState.timers[2]);

  p1TimerEl.textContent = `P1: ${formatTime(t1)}`;
  p2TimerEl.textContent = `P2: ${formatTime(t2)}`;

  const isMyTurn = gameState.currentTurn === myPlayer;
  turnIndicatorEl.textContent = isMyTurn ? '< YOUR TURN >' : '< WAITING >';
  turnIndicatorEl.style.color = isMyTurn ? '#4ecca3' : '#888';
}

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function updateResourceDisplay() {
  if (!gameState || !myPlayer) return;
  const res = gameState.resources[myPlayer];
  const parts = [];

  // Only show resources we have (hidden until acquired)
  if (res.coins > 0) parts.push(`<span class="resource resource-coins">Coins: ${res.coins}</span>`);
  if (res.wood > 0) parts.push(`<span class="resource resource-wood">Wood: ${res.wood}</span>`);
  if (res.iron > 0) parts.push(`<span class="resource resource-iron">Iron: ${res.iron}</span>`);
  if (res.fish > 0) parts.push(`<span class="resource resource-fish">Fish: ${res.fish}</span>`);
  if (res.food > 0) parts.push(`<span class="resource resource-food">Food: ${res.food}</span>`);

  resourceDisplayEl.innerHTML = parts.join('');
}

function render() {
  if (!gameState) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Draw terrain
  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      const terrain = gameState.terrain[y][x];
      ctx.fillStyle = COLORS[terrain];
      ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);

      // Grid lines
      ctx.strokeStyle = COLORS.gridLine;
      ctx.strokeRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
    }
  }

  // Draw valid moves if piece selected
  if (selectedPiece && isMyTurn()) {
    const piece = gameState.pieces.find(p => p.id === selectedPiece);
    if (piece) {
      for (let y = 0; y < MAP_HEIGHT; y++) {
        for (let x = 0; x < MAP_WIDTH; x++) {
          const dist = Math.abs(x - piece.x) + Math.abs(y - piece.y);
          if (dist > 0 && dist <= piece.moveRange) {
            const occupied = gameState.pieces.some(p => p.x === x && p.y === y) ||
                           gameState.buildings.some(b => b.x === x && b.y === y);
            if (!occupied) {
              ctx.fillStyle = COLORS.validMove;
              ctx.fillRect(x * TILE_SIZE, y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
            }
          }
        }
      }
    }
  }

  // Draw buildings
  for (const building of gameState.buildings) {
    drawBuilding(building);
  }

  // Draw pieces
  for (const piece of gameState.pieces) {
    drawPiece(piece);
  }

  updateResourceDisplay();
  updateTimerDisplay();
}

function drawPiece(piece) {
  const x = piece.x * TILE_SIZE;
  const y = piece.y * TILE_SIZE;
  const size = TILE_SIZE - 4;

  // Selection highlight
  if (piece.id === selectedPiece) {
    ctx.strokeStyle = COLORS.selected;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    ctx.lineWidth = 1;
  }

  // Piece body
  let color;
  if (piece.type === 'character') {
    color = piece.owner === 1 ? COLORS.character1 : COLORS.character2;
  } else {
    color = COLORS[piece.type] || '#fff';
  }

  ctx.fillStyle = color;

  // Draw as 8-bit style shape
  if (piece.type === 'character') {
    // Star shape for main character
    drawStar(x + TILE_SIZE/2, y + TILE_SIZE/2, 5, size/2, size/4);
  } else if (piece.type === 'archer') {
    // Triangle for archer
    ctx.beginPath();
    ctx.moveTo(x + TILE_SIZE/2, y + 2);
    ctx.lineTo(x + TILE_SIZE - 2, y + TILE_SIZE - 2);
    ctx.lineTo(x + 2, y + TILE_SIZE - 2);
    ctx.closePath();
    ctx.fill();
  } else if (piece.type === 'knight') {
    // Diamond for knight
    ctx.beginPath();
    ctx.moveTo(x + TILE_SIZE/2, y + 2);
    ctx.lineTo(x + TILE_SIZE - 2, y + TILE_SIZE/2);
    ctx.lineTo(x + TILE_SIZE/2, y + TILE_SIZE - 2);
    ctx.lineTo(x + 2, y + TILE_SIZE/2);
    ctx.closePath();
    ctx.fill();
  } else {
    // Circle for workers
    ctx.beginPath();
    ctx.arc(x + TILE_SIZE/2, y + TILE_SIZE/2, size/2 - 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Owner indicator (border)
  ctx.strokeStyle = piece.owner === 1 ? COLORS.character1 : COLORS.character2;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
  ctx.lineWidth = 1;

  // HP indicator
  if (piece.hp > 1 || piece.maxHp > 1) {
    ctx.fillStyle = '#fff';
    ctx.font = '10px monospace';
    ctx.fillText(piece.hp.toString(), x + 2, y + TILE_SIZE - 2);
  }

  // Horse indicator
  if (piece.hasHorse) {
    ctx.fillStyle = '#ffd700';
    ctx.font = '8px monospace';
    ctx.fillText('H', x + TILE_SIZE - 10, y + 10);
  }

  // Ranged indicator
  if (piece.ranged) {
    ctx.fillStyle = '#ff0';
    ctx.font = '8px monospace';
    ctx.fillText('R', x + TILE_SIZE - 10, y + TILE_SIZE - 2);
  }
}

function drawStar(cx, cy, spikes, outerRadius, innerRadius) {
  let rot = Math.PI / 2 * 3;
  let step = Math.PI / spikes;

  ctx.beginPath();
  ctx.moveTo(cx, cy - outerRadius);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerRadius, cy + Math.sin(rot) * outerRadius);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerRadius, cy + Math.sin(rot) * innerRadius);
    rot += step;
  }
  ctx.lineTo(cx, cy - outerRadius);
  ctx.closePath();
  ctx.fill();
}

function drawBuilding(building) {
  const x = building.x * TILE_SIZE;
  const y = building.y * TILE_SIZE;

  ctx.fillStyle = COLORS[building.type] || '#888';
  ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);

  // Owner border
  ctx.strokeStyle = building.owner === 1 ? COLORS.character1 : COLORS.character2;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4);
  ctx.lineWidth = 1;

  // HP indicator
  if (building.hp > 0) {
    ctx.fillStyle = '#fff';
    ctx.font = '10px monospace';
    ctx.fillText(building.hp.toString(), x + 2, y + TILE_SIZE - 2);
  }

  // Type initial
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 12px monospace';
  const initial = building.type[0].toUpperCase();
  ctx.fillText(initial, x + TILE_SIZE/2 - 4, y + TILE_SIZE/2 + 4);
}

function handleClick(e) {
  if (!isMyTurn()) return;

  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - rect.left) / TILE_SIZE);
  const y = Math.floor((e.clientY - rect.top) / TILE_SIZE);

  // Check if clicking own piece
  const clickedPiece = gameState.pieces.find(p => p.x === x && p.y === y && p.owner === myPlayer);

  if (clickedPiece) {
    selectedPiece = clickedPiece.id;
    setStatus(`Selected ${clickedPiece.type}`);
    render();
    return;
  }

  // If piece is selected, try to move
  if (selectedPiece) {
    ws.send(JSON.stringify({
      type: 'move',
      pieceId: selectedPiece,
      x, y
    }));
  }
}

function handleRightClick(e) {
  e.preventDefault();
  if (!isMyTurn()) return;

  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - rect.left) / TILE_SIZE);
  const y = Math.floor((e.clientY - rect.top) / TILE_SIZE);

  targetTile = { x, y };
  inputMode = 'action';
  actionInputEl.style.display = 'flex';
  actionTextEl.value = '';
  actionTextEl.focus();
}

function handleMiddleClick(e) {
  if (e.button !== 1) return;
  e.preventDefault();
  if (!isMyTurn() || !selectedPiece) return;

  const rect = canvas.getBoundingClientRect();
  const x = Math.floor((e.clientX - rect.left) / TILE_SIZE);
  const y = Math.floor((e.clientY - rect.top) / TILE_SIZE);

  // Ranged attack
  ws.send(JSON.stringify({
    type: 'attack',
    pieceId: selectedPiece,
    x, y
  }));
}

function submitAction() {
  const command = actionTextEl.value.trim().toLowerCase();
  if (!command) return;

  actionInputEl.style.display = 'none';

  ws.send(JSON.stringify({
    type: 'action',
    pieceId: selectedPiece,
    x: targetTile.x,
    y: targetTile.y,
    command
  }));

  inputMode = null;
  targetTile = null;
}

function cancelAction() {
  actionInputEl.style.display = 'none';
  inputMode = null;
  targetTile = null;
}

function isMyTurn() {
  return gameState && gameState.phase === 'playing' && gameState.currentTurn === myPlayer;
}

function setStatus(msg, type = '') {
  statusBarEl.textContent = msg;
  statusBarEl.className = type ? `status-${type}` : '';
}

function checkWinner() {
  if (gameState.winner) {
    endGame(`Player ${gameState.winner} wins!`);
  }
}

function endGame(message) {
  if (timerInterval) clearInterval(timerInterval);
  setStatus(message, gameState.winner === myPlayer ? 'success' : 'error');
}

// Start
init();
