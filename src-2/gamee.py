from __future__ import annotations
from dataclasses import dataclass, field
from typing import Optional, Protocol, Callable
from abc import ABC, abstractmethod
from enum import Enum, auto
import math


# =============================================================================
# CORE DATA TYPES
# =============================================================================

@dataclass(frozen=True)
class Position:
    x: int
    y: int
    
    def __add__(self, other: Position) -> Position:
        return Position(self.x + other.x, self.y + other.y)
    
    def __sub__(self, other: Position) -> Position:
        return Position(self.x - other.x, self.y - other.y)
    
    def chebyshev(self, other: Position) -> int:
        """Max of horizontal/vertical distance (king moves)."""
        return max(abs(self.x - other.x), abs(self.y - other.y))
    
    def manhattan(self, other: Position) -> int:
        return abs(self.x - other.x) + abs(self.y - other.y)
    
    def neighbors_orthogonal(self) -> list[Position]:
        return [self + Position(dx, dy) for dx, dy in [(0,1), (0,-1), (1,0), (-1,0)]]
    
    def neighbors_diagonal(self) -> list[Position]:
        return [self + Position(dx, dy) for dx, dy in [(1,1), (1,-1), (-1,1), (-1,-1)]]
    
    def neighbors_all(self) -> list[Position]:
        return self.neighbors_orthogonal() + self.neighbors_diagonal()
    
    def __repr__(self) -> str:
        # Convert to chess-like notation: a1, b2, etc.
        return f"{chr(ord('a') + self.x)}{self.y}"


class CellType(Enum):
    LAND = auto()
    WATER = auto()


class PlayerSide(Enum):
    BOTTOM = auto()  # Moves "up" (increasing y)
    TOP = auto()      # Moves "down" (decreasing y)


# =============================================================================
# BOARD
# =============================================================================

@dataclass
class Board:
    """9x9 board with 1-cell water border, 7x7 playable land."""
    size: int = 9
    
    def cell_type(self, pos: Position) -> CellType:
        if pos.x <= 0 or pos.x >= self.size - 1 or pos.y <= 0 or pos.y >= self.size - 1:
            return CellType.WATER
        return CellType.LAND
    
    def in_bounds(self, pos: Position) -> bool:
        return 0 <= pos.x < self.size and 0 <= pos.y < self.size
    
    def is_land(self, pos: Position) -> bool:
        return self.in_bounds(pos) and self.cell_type(pos) == CellType.LAND
    
    def is_water(self, pos: Position) -> bool:
        return self.in_bounds(pos) and self.cell_type(pos) == CellType.WATER
    
    def is_shore(self, pos: Position) -> bool:
        if not self.is_land(pos):
            return False
        return any(self.is_water(adj) for adj in pos.neighbors_orthogonal())
    
    def all_land_positions(self) -> list[Position]:
        return [Position(x, y) for x in range(1, 8) for y in range(1, 8)]
    
    def all_water_positions(self) -> list[Position]:
        positions = []
        for x in range(self.size):
            for y in range(self.size):
                if self.cell_type(Position(x, y)) == CellType.WATER:
                    positions.append(Position(x, y))
        return positions


# =============================================================================
# PLAYER & RESOURCES
# =============================================================================

@dataclass
class Resources:
    grain: int = 0
    fish: int = 0
    wood: int = 0
    apples: int = 0


@dataclass
class Player:
    side: PlayerSide
    resources: Resources = field(default_factory=Resources)
    pact_moves_remaining: int = 4
    
    def forward_direction(self) -> int:
        """Returns +1 or -1 for y-direction of 'forward'."""
        return 1 if self.side == PlayerSide.BOTTOM else -1
    
    def relative_left(self) -> int:
        """Returns +1 or -1 for x-direction of 'left' from this player's POV."""
        return -1 if self.side == PlayerSide.BOTTOM else 1
    
    def relative_right(self) -> int:
        return -self.relative_left()


# =============================================================================
# PIECE BASE CLASS
# =============================================================================

@dataclass
class Piece(ABC):
    position: Position
    owner: Optional[Player]
    hp: float = 1.0
    base_damage: float = 1.0
    
    @property
    @abstractmethod
    def char(self) -> str:
        """Single character representation."""
        pass
    
    @abstractmethod
    def get_valid_moves(self, game: Game) -> list[Position]:
        """Returns list of positions this piece can move to."""
        pass
    
    def get_threat_map(self, game: Game) -> dict[Position, float]:
        """Returns map of position -> threat damage. Override for special cases like Archer."""
        return {pos: self.base_damage for pos in self.get_valid_moves(game)}
    
    def on_move(self, target: Position, game: Game) -> list[Position]:
        """
        Execute move to target. Returns list of positions where pieces were killed.
        Override for special behavior (e.g., Warrior collateral).
        """
        killed = []
        target_piece = game.piece_at(target)
        if target_piece and target_piece.owner != self.owner:
            target_piece.hp -= self.base_damage
            if target_piece.hp <= 0:
                killed.append(target)
        
        game.move_piece(self, target)
        return killed
    
    def take_damage(self, amount: float, source: Optional[Piece], game: Game):
        self.hp -= amount
        if self.hp <= 0:
            game.remove_piece(self)


# =============================================================================
# PIECE IMPLEMENTATIONS
# =============================================================================

@dataclass
class Base(Piece):
    hp: float = 2.0
    base_damage: float = 0.0
    
    @property
    def char(self) -> str:
        return "⌂"
    
    def get_valid_moves(self, game: Game) -> list[Position]:
        return []  # Base cannot move


@dataclass
class Archer(Piece):
    hp: float = 1.0
    base_damage: float = 0.5  # Move damage is 0.5, LOS adds another 0.5
    
    @property
    def char(self) -> str:
        return "A"
    
    def get_valid_moves(self, game: Game) -> list[Position]:
        """Diagonal moves, 1-2 steps."""
        moves = []
        for dx, dy in [(1,1), (1,-1), (-1,1), (-1,-1)]:
            for dist in [1, 2]:
                target = self.position + Position(dx * dist, dy * dist)
                if not game.board.is_land(target):
                    break
                occupant = game.piece_at(target)
                if occupant is None or occupant.owner != self.owner:
                    moves.append(target)
                if occupant is not None:
                    break  # Can't move through pieces
        return moves
    
    def get_threat_map(self, game: Game) -> dict[Position, float]:
        """
        Archer threatens:
        - Move positions with 0.5 + 0.5 = 1.0 damage
        - LOS positions (beyond move range) with 0.5 damage
        """
        threat = {}
        
        # Standard move threats
        for pos in self.get_valid_moves(game):
            threat[pos] = 1.0  # 0.5 base + 0.5 LOS
        
        # Extended LOS threats (Bresenham-style)
        for target in game.board.all_land_positions():
            if target == self.position or target in threat:
                continue
            if self._has_los(target, game):
                threat[target] = threat.get(target, 0) + 0.5
        
        return threat
    
    def _has_los(self, target: Position, game: Game) -> bool:
        """
        Check if archer has line of sight to target.
        Uses rational slope - target at (p, q) relative to archer is visible
        if no piece blocks at any (p*t/d, q*t/d) for t in 1..d-1 where d = gcd(p,q).
        """
        dx = target.x - self.position.x
        dy = target.y - self.position.y
        
        if dx == 0 and dy == 0:
            return False
        
        # Must be on a diagonal line (|dx| == |dy|) for LOS
        # Actually from the description, it's any rational slope
        # "p cells away horizontally and q cells away vertically"
        # with blocking at exact ratio distances
        
        g = math.gcd(abs(dx), abs(dy))
        step_x = dx // g
        step_y = dy // g
        
        # Check all intermediate positions
        for t in range(1, g):
            intermediate = Position(
                self.position.x + step_x * t,
                self.position.y + step_y * t
            )
            if game.piece_at(intermediate) is not None:
                return False
        
        return True


@dataclass
class Warrior(Piece):
    hp: float = 1.0
    base_damage: float = 1.0
    
    @property
    def char(self) -> str:
        return "W"
    
    def get_valid_moves(self, game: Game) -> list[Position]:
        """Orthogonal moves, 1-2 steps."""
        moves = []
        for dx, dy in [(0,1), (0,-1), (1,0), (-1,0)]:
            for dist in [1, 2]:
                target = self.position + Position(dx * dist, dy * dist)
                if not game.board.is_land(target):
                    break
                occupant = game.piece_at(target)
                if occupant is None or occupant.owner != self.owner:
                    moves.append(target)
                # Warrior can move through enemies (collateral), but not allies
                if occupant is not None and occupant.owner == self.owner:
                    break
        return moves
    
    def on_move(self, target: Position, game: Game) -> list[Position]:
        """Warrior deals collateral damage to all pieces in path."""
        killed = []
        
        dx = target.x - self.position.x
        dy = target.y - self.position.y
        dist = max(abs(dx), abs(dy))
        step_x = dx // dist if dx != 0 else 0
        step_y = dy // dist if dy != 0 else 0
        
        # Damage everything in path
        for t in range(1, dist + 1):
            pos = self.position + Position(step_x * t, step_y * t)
            piece = game.piece_at(pos)
            if piece and piece.owner != self.owner:
                piece.hp -= self.base_damage
                if piece.hp <= 0:
                    killed.append(pos)
        
        game.move_piece(self, target)
        return killed


@dataclass
class Farmer(Piece):
    hp: float = 1.0
    base_damage: float = 0.5
    
    @property
    def char(self) -> str:
        return "F"
    
    def get_valid_moves(self, game: Game) -> list[Position]:
        """1 step diagonal moves."""
        moves = []
        for pos in self.position.neighbors_diagonal():
            if game.board.is_land(pos):
                occupant = game.piece_at(pos)
                if occupant is None or occupant.owner != self.owner:
                    moves.append(pos)
        return moves


@dataclass
class Fisherman(Piece):
    hp: float = 1.0
    base_damage: float = 1.0
    
    @property
    def char(self) -> str:
        return "V"
    
    def get_valid_moves(self, game: Game) -> list[Position]:
        """1 step orthogonal moves."""
        moves = []
        for pos in self.position.neighbors_orthogonal():
            if game.board.is_land(pos):
                occupant = game.piece_at(pos)
                if occupant is None or occupant.owner != self.owner:
                    moves.append(pos)
        return moves


@dataclass
class Chicken(Piece):
    """NPC piece that moves forward automatically."""
    hp: float = 1.0
    base_damage: float = 0.5
    moving_forward: bool = True  # False = moving backward
    
    @property
    def char(self) -> str:
        return "c"
    
    def get_valid_moves(self, game: Game) -> list[Position]:
        # Chickens don't have player-controlled moves
        return []
    
    def get_npc_move(self, game: Game) -> Optional[Position]:
        """Determine where chicken moves this turn."""
        fwd = self.owner.forward_direction() if self.moving_forward else -self.owner.forward_direction()
        target = self.position + Position(0, fwd)
        
        if not game.board.is_land(target):
            return None
        
        occupant = game.piece_at(target)
        if occupant is None:
            return target
        
        # Can't move into allies or uncapturable enemies
        if occupant.owner == self.owner:
            return None  # Blocked by ally
        
        # Enemy - can capture
        return target
    
    def try_reverse(self):
        self.moving_forward = not self.moving_forward


@dataclass 
class Fish(Piece):
    """Temporary protective piece, lasts one turn."""
    hp: float = 1.0
    base_damage: float = 0.5
    
    @property
    def char(self) -> str:
        return "𓆟"
    
    def get_valid_moves(self, game: Game) -> list[Position]:
        return []  # Fish don't move


@dataclass
class Tree(Piece):
    """Grows from twig to tree to apple-bearing."""
    hp: float = 2.0
    base_damage: float = 0.0
    age: int = 0  # 0 = just spawned (twig), 1 = tree, 2+ = has apples
    
    @property
    def char(self) -> str:
        return "t" if self.age == 0 else "T"
    
    @property
    def has_apples(self) -> bool:
        return self.age >= 2
    
    @property
    def is_choppable(self) -> bool:
        return self.age >= 1
    
    def get_valid_moves(self, game: Game) -> list[Position]:
        return []  # Trees don't move
    
    def grow(self):
        self.age += 1


@dataclass
class Tower(Piece):
    """Stationary, shoots exactly 2 cells away."""
    hp: float = 2.0
    base_damage: float = 1.0
    
    @property
    def char(self) -> str:
        return "♜"
    
    def get_valid_moves(self, game: Game) -> list[Position]:
        return []  # Towers don't move
    
    def get_attack_targets(self, game: Game) -> list[Position]:
        """Positions tower can shoot at (exactly 2 cells, ortho + diag)."""
        targets = []
        # Orthogonal at distance 2
        for dx, dy in [(0,2), (0,-2), (2,0), (-2,0)]:
            pos = self.position + Position(dx, dy)
            if game.board.is_land(pos):
                targets.append(pos)
        # Diagonal at distance 2
        for dx, dy in [(2,2), (2,-2), (-2,2), (-2,-2)]:
            pos = self.position + Position(dx, dy)
            if game.board.is_land(pos):
                targets.append(pos)
        return targets
    
    def get_threat_map(self, game: Game) -> dict[Position, float]:
        return {pos: self.base_damage for pos in self.get_attack_targets(game)}


@dataclass
class Pig(Piece):
    """Stationary, auto-attacks enemies entering range."""
    hp: float = 1.0
    base_damage: float = 0.5
    
    @property
    def char(self) -> str:
        return "p"
    
    def get_valid_moves(self, game: Game) -> list[Position]:
        return []  # Pigs don't move
    
    def get_attack_range(self, game: Game) -> list[Position]:
        """Cells the pig can auto-attack."""
        return [pos for pos in self.position.neighbors_all() 
                if game.board.is_land(pos) and pos != self.position]
    
    def get_threat_map(self, game: Game) -> dict[Position, float]:
        return {pos: self.base_damage for pos in self.get_attack_range(game)}


# =============================================================================
# EFFECTS SYSTEM
# =============================================================================

@dataclass
class Effect(ABC):
    source: Optional[Piece] = None
    duration: Optional[int] = None  # None = permanent
    
    @abstractmethod
    def on_tick(self, game: Game):
        """Called each turn."""
        pass
    
    def is_expired(self) -> bool:
        return self.duration is not None and self.duration <= 0
    
    def tick_duration(self):
        if self.duration is not None:
            self.duration -= 1


@dataclass
class FishEffect(Effect):
    """Tracks fish that need to be removed at end of turn."""
    fish_positions: list[Position] = field(default_factory=list)
    duration: int = 1
    
    def on_tick(self, game: Game):
        # Remove all fish at these positions
        for pos in self.fish_positions:
            piece = game.piece_at(pos)
            if isinstance(piece, Fish):
                game.remove_piece(piece)
        self.fish_positions.clear()
        self.tick_duration()


# =============================================================================
# SYSTEMS (Pre/Post Move)
# =============================================================================

@dataclass
class System(ABC):
    priority: int = 0  # Higher = executes first
    
    @abstractmethod
    def execute(self, game: Game):
        pass


class TreeGrowthSystem(System):
    """Trees grow each turn."""
    priority: int = 100
    
    def execute(self, game: Game):
        for piece in list(game.pieces.values()):
            if isinstance(piece, Tree):
                piece.grow()


class ChickenMoveSystem(System):
    """Chickens move forward (or reverse) each turn."""
    priority: int = 50
    
    def execute(self, game: Game):
        chickens = [p for p in game.pieces.values() if isinstance(p, Chicken)]
        # Sort by seniority (could track spawn order, for now just iterate)
        for chicken in chickens:
            target = chicken.get_npc_move(game)
            if target is None:
                chicken.try_reverse()
                target = chicken.get_npc_move(game)
            
            if target is not None:
                enemy = game.piece_at(target)
                if enemy and enemy.owner != chicken.owner:
                    enemy.take_damage(chicken.base_damage, chicken, game)
                if chicken.hp > 0:  # Chicken survived
                    game.move_piece(chicken, target)


class PigAttackSystem(System):
    """Pigs attack first enemy that entered their range this turn."""
    priority: int = 40
    
    def execute(self, game: Game):
        # This needs tracking of "what entered range this turn"
        # For now, pigs attack any enemy currently in range
        for piece in list(game.pieces.values()):
            if isinstance(piece, Pig) and piece.hp > 0:
                for pos in piece.get_attack_range(game):
                    target = game.piece_at(pos)
                    if target and target.owner != piece.owner:
                        target.take_damage(piece.base_damage, piece, game)
                        break  # Only attack first enemy found


class FishCleanupSystem(System):
    """Remove fish at end of turn."""
    priority: int = 10
    
    def execute(self, game: Game):
        fish_to_remove = [p for p in game.pieces.values() if isinstance(p, Fish)]
        for fish in fish_to_remove:
            game.remove_piece(fish)


class EffectTickSystem(System):
    """Tick all effects and remove expired ones."""
    priority: int = 0
    
    def execute(self, game: Game):
        for effect in list(game.effects):
            effect.on_tick(game)
            if effect.is_expired():
                game.effects.remove(effect)


# =============================================================================
# ACTIONS
# =============================================================================

@dataclass
class Action(ABC):
    @abstractmethod
    def is_valid(self, game: Game) -> bool:
        pass
    
    @abstractmethod
    def execute(self, game: Game) -> bool:
        """Returns True if action was successful."""
        pass


@dataclass
class MoveAction(Action):
    piece: Piece
    target: Position
    
    def is_valid(self, game: Game) -> bool:
        return self.target in self.piece.get_valid_moves(game)
    
    def execute(self, game: Game) -> bool:
        if not self.is_valid(game):
            return False
        self.piece.on_move(self.target, game)
        return True


@dataclass
class TowerShootAction(Action):
    tower: Tower
    target: Position
    
    def is_valid(self, game: Game) -> bool:
        if not isinstance(self.tower, Tower):
            return False
        return self.target in self.tower.get_attack_targets(game)
    
    def execute(self, game: Game) -> bool:
        if not self.is_valid(game):
            return False
        target_piece = game.piece_at(self.target)
        if target_piece and target_piece.owner != self.tower.owner:
            target_piece.take_damage(self.tower.base_damage, self.tower, game)
        return True


@dataclass
class FarmAction(Action):
    """Use farmer to gain 1 grain."""
    farmer: Farmer
    
    def is_valid(self, game: Game) -> bool:
        return isinstance(self.farmer, Farmer) and self.farmer.owner is not None
    
    def execute(self, game: Game) -> bool:
        if not self.is_valid(game):
            return False
        self.farmer.owner.resources.grain += 1
        return True


@dataclass
class FishAction(Action):
    """Fisherman at shore spawns fish around them."""
    fisherman: Fisherman
    
    def is_valid(self, game: Game) -> bool:
        if not isinstance(self.fisherman, Fisherman):
            return False
        return game.board.is_shore(self.fisherman.position)
    
    def execute(self, game: Game) -> bool:
        if not self.is_valid(game):
            return False
        
        fish_positions = []
        for pos in self.fisherman.position.neighbors_all():
            if not game.board.in_bounds(pos):
                continue
            
            existing = game.piece_at(pos)
            if existing is None:
                # Spawn fish
                fish = Fish(position=pos, owner=self.fisherman.owner)
                game.add_piece(fish)
                fish_positions.append(pos)
            elif existing.owner != self.fisherman.owner:
                # Enemy - deal 0.5 damage and spawn fish (fish overrides)
                existing.take_damage(0.5, self.fisherman, game)
                if game.piece_at(pos) is None:  # Enemy died
                    fish = Fish(position=pos, owner=self.fisherman.owner)
                    game.add_piece(fish)
                    fish_positions.append(pos)
        
        # Track fish for cleanup
        game.effects.append(FishEffect(fish_positions=fish_positions))
        return True


@dataclass
class SpawnChickenAction(Action):
    """Spend 1 grain to spawn chicken next to farmer."""
    farmer: Farmer
    
    def is_valid(self, game: Game) -> bool:
        if not isinstance(self.farmer, Farmer):
            return False
        if self.farmer.owner is None:
            return False
        if self.farmer.owner.resources.grain < 1:
            return False
        # Check if farmer is alive (implicit from being in game)
        return self._get_spawn_position(game) is not None
    
    def _get_spawn_position(self, game: Game) -> Optional[Position]:
        """Spawn towards enemy side."""
        fwd = self.farmer.owner.forward_direction()
        target = self.farmer.position + Position(0, fwd)
        if game.board.is_land(target) and game.piece_at(target) is None:
            return target
        return None
    
    def execute(self, game: Game) -> bool:
        if not self.is_valid(game):
            return False
        pos = self._get_spawn_position(game)
        self.farmer.owner.resources.grain -= 1
        chicken = Chicken(position=pos, owner=self.farmer.owner)
        game.add_piece(chicken)
        return True


@dataclass
class SpawnTreeAction(Action):
    """Spawn tree on farmer's relative left."""
    farmer: Farmer
    
    def is_valid(self, game: Game) -> bool:
        if not isinstance(self.farmer, Farmer):
            return False
        if self.farmer.owner is None:
            return False
        return self._get_spawn_position(game) is not None
    
    def _get_spawn_position(self, game: Game) -> Optional[Position]:
        left = self.farmer.owner.relative_left()
        target = self.farmer.position + Position(left, 0)
        if game.board.is_land(target) and game.piece_at(target) is None:
            return target
        return None
    
    def execute(self, game: Game) -> bool:
        if not self.is_valid(game):
            return False
        pos = self._get_spawn_position(game)
        tree = Tree(position=pos, owner=self.farmer.owner)
        game.add_piece(tree)
        return True


@dataclass
class SpawnPigAction(Action):
    """Spend 1 apple to spawn pig on farmer's relative right."""
    farmer: Farmer
    
    def is_valid(self, game: Game) -> bool:
        if not isinstance(self.farmer, Farmer):
            return False
        if self.farmer.owner is None:
            return False
        if self.farmer.owner.resources.apples < 1:
            return False
        return self._get_spawn_position(game) is not None
    
    def _get_spawn_position(self, game: Game) -> Optional[Position]:
        right = self.farmer.owner.relative_right()
        target = self.farmer.position + Position(right, 0)
        if game.board.is_land(target) and game.piece_at(target) is None:
            return target
        return None
    
    def execute(self, game: Game) -> bool:
        if not self.is_valid(game):
            return False
        pos = self._get_spawn_position(game)
        self.farmer.owner.resources.apples -= 1
        pig = Pig(position=pos, owner=self.farmer.owner)
        game.add_piece(pig)
        return True


@dataclass
class ChopTreeAction(Action):
    """Chop a tree to get 1 wood."""
    chopper: Piece
    tree: Tree
    
    def is_valid(self, game: Game) -> bool:
        if not isinstance(self.tree, Tree):
            return False
        if not self.tree.is_choppable:
            return False
        # Must be adjacent
        return self.chopper.position.chebyshev(self.tree.position) == 1
    
    def execute(self, game: Game) -> bool:
        if not self.is_valid(game):
            return False
        self.chopper.owner.resources.wood += 1
        game.remove_piece(self.tree)
        return True


@dataclass
class HarvestApplesAction(Action):
    """Harvest apples from adjacent tree."""
    harvester: Piece
    tree: Tree
    
    def is_valid(self, game: Game) -> bool:
        if not isinstance(self.tree, Tree):
            return False
        if not self.tree.has_apples:
            return False
        return self.harvester.position.chebyshev(self.tree.position) == 1
    
    def execute(self, game: Game) -> bool:
        if not self.is_valid(game):
            return False
        self.harvester.owner.resources.apples += 1
        # Apples consumed, tree resets apple timer? Or keeps producing?
        # Assuming tree keeps producing each turn it has apples
        return True


@dataclass
class BuildTowerAction(Action):
    """Transform archer into tower (costs 2 wood)."""
    archer: Archer
    
    def is_valid(self, game: Game) -> bool:
        if not isinstance(self.archer, Archer):
            return False
        if self.archer.owner is None:
            return False
        return self.archer.owner.resources.wood >= 2
    
    def execute(self, game: Game) -> bool:
        if not self.is_valid(game):
            return False
        pos = self.archer.position
        owner = self.archer.owner
        owner.resources.wood -= 2
        game.remove_piece(self.archer)
        tower = Tower(position=pos, owner=owner)
        game.add_piece(tower)
        return True


@dataclass
class PactAction(Action):
    """Sacrifice a piece to give base +1 HP (first 4 moves only)."""
    piece: Piece
    
    def is_valid(self, game: Game) -> bool:
        if self.piece.owner is None:
            return False
        if self.piece.owner.pact_moves_remaining <= 0:
            return False
        if isinstance(self.piece, Base):
            return False  # Can't sacrifice base
        return True
    
    def execute(self, game: Game) -> bool:
        if not self.is_valid(game):
            return False
        owner = self.piece.owner
        owner.pact_moves_remaining -= 1
        
        # Find owner's base
        for p in game.pieces.values():
            if isinstance(p, Base) and p.owner == owner:
                p.hp += 1
                break
        
        game.remove_piece(self.piece)
        return True


@dataclass
class PassAction(Action):
    """Do nothing."""
    def is_valid(self, game: Game) -> bool:
        return True
    
    def execute(self, game: Game) -> bool:
        return True


# =============================================================================
# GAME STATE & HISTORY
# =============================================================================

@dataclass
class GameSnapshot:
    """Immutable snapshot of game state for history."""
    pieces: dict[Position, tuple[str, float, Optional[int]]]  # pos -> (char, hp, owner_id)
    resources: dict[int, Resources]  # player_id -> resources
    turn: int


@dataclass
class Game:
    board: Board = field(default_factory=Board)
    pieces: dict[Position, Piece] = field(default_factory=dict)
    players: list[Player] = field(default_factory=list)
    effects: list[Effect] = field(default_factory=list)
    turn: int = 0
    history: list[GameSnapshot] = field(default_factory=list)
    
    pre_move_systems: list[System] = field(default_factory=list)
    post_move_systems: list[System] = field(default_factory=list)
    
    def __post_init__(self):
        # Set up default systems
        self.pre_move_systems = sorted([
            TreeGrowthSystem(),
        ], key=lambda s: -s.priority)
        
        self.post_move_systems = sorted([
            ChickenMoveSystem(),
            PigAttackSystem(),
            FishCleanupSystem(),
            EffectTickSystem(),
        ], key=lambda s: -s.priority)
    
    def current_player(self) -> Player:
        return self.players[self.turn % 2]
    
    def piece_at(self, pos: Position) -> Optional[Piece]:
        return self.pieces.get(pos)
    
    def add_piece(self, piece: Piece):
        self.pieces[piece.position] = piece
    
    def remove_piece(self, piece: Piece):
        if piece.position in self.pieces and self.pieces[piece.position] is piece:
            del self.pieces[piece.position]
    
    def move_piece(self, piece: Piece, new_pos: Position):
        """Move a piece, handling the position bookkeeping."""
        if piece.position in self.pieces:
            del self.pieces[piece.position]
        
        # Remove any piece at destination
        if new_pos in self.pieces:
            del self.pieces[new_pos]
        
        piece.position = new_pos
        self.pieces[new_pos] = piece
    
    def get_threat_map(self, for_player: Player) -> dict[Position, float]:
        """Get cumulative threat from all enemy pieces."""
        threat = {}
        for piece in self.pieces.values():
            if piece.owner != for_player:
                for pos, dmg in piece.get_threat_map(self).items():
                    threat[pos] = threat.get(pos, 0) + dmg
        return threat
    
    def save_snapshot(self):
        pieces_snap = {}
        for pos, piece in self.pieces.items():
            owner_id = self.players.index(piece.owner) if piece.owner else None
            pieces_snap[pos] = (piece.char, piece.hp, owner_id)
        
        resources_snap = {
            i: Resources(
                grain=p.resources.grain,
                fish=p.resources.fish,
                wood=p.resources.wood,
                apples=p.resources.apples
            )
            for i, p in enumerate(self.players)
        }
        
        self.history.append(GameSnapshot(
            pieces=pieces_snap,
            resources=resources_snap,
            turn=self.turn
        ))
    
    def run_pre_move_phase(self):
        for system in self.pre_move_systems:
            system.execute(self)
    
    def run_post_move_phase(self):
        for system in self.post_move_systems:
            system.execute(self)
    
    def check_winner(self) -> Optional[Player]:
        """Check if a player has won (destroyed enemy base)."""
        bases = [p for p in self.pieces.values() if isinstance(p, Base)]
        
        if len(bases) == 0:
            return None  # Draw - both destroyed
        
        for player in self.players:
            has_base = any(b.owner == player for b in bases)
            if not has_base:
                # This player lost, other player wins
                return [p for p in self.players if p != player][0]
        
        return None  # Game continues
    
    def process_turn(self, action: Action) -> bool:
        """Process a full turn: pre-move, action, post-move."""
        self.save_snapshot()
        
        self.run_pre_move_phase()
        
        if not action.execute(self):
            return False
        
        self.run_post_move_phase()
        
        # Clean up dead pieces
        dead = [pos for pos, piece in list(self.pieces.items()) if piece.hp <= 0]
        for pos in dead:
            del self.pieces[pos]
        
        self.turn += 1
        return True


# =============================================================================
# COMMAND PARSER
# =============================================================================

class CommandParser:
    """Parse simple commands like 'b2 d2' or 'farm' or 'fish'."""
    
    @staticmethod
    def parse_position(s: str) -> Optional[Position]:
        """Parse 'b2' -> Position(1, 2)."""
        s = s.lower().strip()
        if len(s) < 2:
            return None
        
        col = ord(s[0]) - ord('a')
        try:
            row = int(s[1:])
        except ValueError:
            return None
        
        return Position(col, row)
    
    @staticmethod
    def parse(command: str, game: Game) -> Optional[Action]:
        """Parse command string into an Action."""
        parts = command.strip().lower().split()
        player = game.current_player()
        
        if not parts:
            return None
        
        if parts[0] == "pass":
            return PassAction()
        
        if parts[0] == "farm":
            # Find player's farmer
            for piece in game.pieces.values():
                if isinstance(piece, Farmer) and piece.owner == player:
                    return FarmAction(farmer=piece)
            return None
        
        if parts[0] == "fish":
            for piece in game.pieces.values():
                if isinstance(piece, Fisherman) and piece.owner == player:
                    return FishAction(fisherman=piece)
            return None
        
        if parts[0] == "chicken":
            for piece in game.pieces.values():
                if isinstance(piece, Farmer) and piece.owner == player:
                    return SpawnChickenAction(farmer=piece)
            return None
        
        if parts[0] == "tree":
            for piece in game.pieces.values():
                if isinstance(piece, Farmer) and piece.owner == player:
                    return SpawnTreeAction(farmer=piece)
            return None
        
        if parts[0] == "pig":
            for piece in game.pieces.values():
                if isinstance(piece, Farmer) and piece.owner == player:
                    return SpawnPigAction(farmer=piece)
            return None
        
        if parts[0] == "tower" and len(parts) >= 2:
            pos = CommandParser.parse_position(parts[1])
            if pos:
                piece = game.piece_at(pos)
                if isinstance(piece, Archer) and piece.owner == player:
                    return BuildTowerAction(archer=piece)
            return None
        
        if parts[0] == "pact" and len(parts) >= 2:
            pos = CommandParser.parse_position(parts[1])
            if pos:
                piece = game.piece_at(pos)
                if piece and piece.owner == player:
                    return PactAction(piece=piece)
            return None
        
        if parts[0] == "chop" and len(parts) >= 3:
            chopper_pos = CommandParser.parse_position(parts[1])
            tree_pos = CommandParser.parse_position(parts[2])
            if chopper_pos and tree_pos:
                chopper = game.piece_at(chopper_pos)
                tree = game.piece_at(tree_pos)
                if chopper and chopper.owner == player and isinstance(tree, Tree):
                    return ChopTreeAction(chopper=chopper, tree=tree)
            return None
        
        if parts[0] == "harvest" and len(parts) >= 3:
            harvester_pos = CommandParser.parse_position(parts[1])
            tree_pos = CommandParser.parse_position(parts[2])
            if harvester_pos and tree_pos:
                harvester = game.piece_at(harvester_pos)
                tree = game.piece_at(tree_pos)
                if harvester and harvester.owner == player and isinstance(tree, Tree):
                    return HarvestApplesAction(harvester=harvester, tree=tree)
            return None
        
        if parts[0] == "shoot" and len(parts) >= 3:
            tower_pos = CommandParser.parse_position(parts[1])
            target_pos = CommandParser.parse_position(parts[2])
            if tower_pos and target_pos:
                tower = game.piece_at(tower_pos)
                if isinstance(tower, Tower) and tower.owner == player:
                    return TowerShootAction(tower=tower, target=target_pos)
            return None
        
        # Default: movement command "b2 d2"
        if len(parts) >= 2:
            from_pos = CommandParser.parse_position(parts[0])
            to_pos = CommandParser.parse_position(parts[1])
            if from_pos and to_pos:
                piece = game.piece_at(from_pos)
                if piece and piece.owner == player:
                    return MoveAction(piece=piece, target=to_pos)
        
        return None


# =============================================================================
# RENDERER
# =============================================================================

class TerminalRenderer:
    """Render game state to terminal with checkered background."""
    
    LIGHT = "\033[48;5;250m"
    DARK = "\033[48;5;240m"
    RESET = "\033[0m"
    
    # Player colors
    P1_FG = "\033[38;5;21m"   # Blue
    P2_FG = "\033[38;5;196m"  # Red
    NEUTRAL_FG = "\033[38;5;22m"  # Green for trees etc
    
    def __init__(self, game: Game):
        self.game = game
    
    def render(self) -> str:
        lines = []
        
        # Header with resources
        for i, player in enumerate(self.game.players):
            r = player.resources
            side = "Bottom" if player.side == PlayerSide.BOTTOM else "Top"
            lines.append(f"Player {i+1} ({side}): 🌾{r.grain} 🐟{r.fish} 🪵{r.wood} 🍎{r.apples}")
        
        lines.append("")
        
        # Column labels
        col_labels = "   " + " ".join(f" {chr(ord('a') + i)} " for i in range(self.game.board.size))
        lines.append(col_labels)
        
        # Board (render from top to bottom, so high y first)
        for y in range(self.game.board.size - 1, -1, -1):
            row_str = f"{y:2} "
            for x in range(self.game.board.size):
                pos = Position(x, y)
                bg = self.LIGHT if (x + y) % 2 == 0 else self.DARK
                
                cell_type = self.game.board.cell_type(pos)
                piece = self.game.piece_at(pos)
                
                if cell_type == CellType.WATER:
                    char = "~"
                    fg = "\033[38;5;39m"  # Water blue
                elif piece:
                    char = piece.char
                    if piece.owner is None:
                        fg = self.NEUTRAL_FG
                    elif piece.owner == self.game.players[0]:
                        fg = self.P1_FG
                    else:
                        fg = self.P2_FG
                else:
                    char = " "
                    fg = ""
                
                row_str += f"{bg}{fg} {char} {self.RESET}"
            
            row_str += f" {y}"
            lines.append(row_str)
        
        lines.append(col_labels)
        lines.append("")
        lines.append(f"Turn {self.game.turn + 1}, {['Player 1', 'Player 2'][self.game.turn % 2]} to move")
        
        return "\n".join(lines)


# =============================================================================
# GAME SETUP
# =============================================================================

def create_standard_game() -> Game:
    """Create a new game with standard starting positions."""
    game = Game()
    
    p1 = Player(side=PlayerSide.BOTTOM)
    p2 = Player(side=PlayerSide.TOP)
    game.players = [p1, p2]
    
    # Player 1 setup (bottom, y=1-2)
    game.add_piece(Base(position=Position(4, 1), owner=p1))
    game.add_piece(Warrior(position=Position(3, 1), owner=p1))
    game.add_piece(Warrior(position=Position(5, 1), owner=p1))
    game.add_piece(Archer(position=Position(2, 1), owner=p1))
    game.add_piece(Archer(position=Position(6, 1), owner=p1))
    game.add_piece(Farmer(position=Position(4, 2), owner=p1))
    game.add_piece(Fisherman(position=Position(1, 1), owner=p1))
    
    # Player 2 setup (top, y=7-6)
    game.add_piece(Base(position=Position(4, 7), owner=p2))
    game.add_piece(Warrior(position=Position(3, 7), owner=p2))
    game.add_piece(Warrior(position=Position(5, 7), owner=p2))
    game.add_piece(Archer(position=Position(2, 7), owner=p2))
    game.add_piece(Archer(position=Position(6, 7), owner=p2))
    game.add_piece(Farmer(position=Position(4, 6), owner=p2))
    game.add_piece(Fisherman(position=Position(7, 7), owner=p2))
    
    return game


# =============================================================================
# MAIN GAME LOOP
# =============================================================================

def main():
    game = create_standard_game()
    renderer = TerminalRenderer(game)
    parser = CommandParser()
    
    print("=== STRATEGY GAME ===")
    print("Commands: 'b2 d4' (move), 'farm', 'fish', 'chicken', 'tree', 'pig',")
    print("          'tower b2', 'pact c1', 'chop b2 a2', 'harvest b2 a2',")
    print("          'shoot d4 d6', 'pass'")
    print()
    
    while True:
        print(renderer.render())
        
        winner = game.check_winner()
        if winner:
            idx = game.players.index(winner) + 1
            print(f"Player {idx} wins!")
            break
        
        command = input("> ").strip()
        if command.lower() == "quit":
            break
        
        action = parser.parse(command, game)
        if action is None:
            print("Invalid command. Try again.")
            continue
        
        if not action.is_valid(game):
            print("Invalid action. Try again.")
            continue
        
        game.process_turn(action)
        print()


if __name__ == "__main__":
    main()