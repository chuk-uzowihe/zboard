# lean towards not creating class attributes unless they need to be accessed by other objects

from dataclasses import dataclass
from typing import Optional

# LIGHT = "\033[48;5;250m"
# DARK  = "\033[48;5;240m"
# RESET = "\033[0m"

# for row in range(8):
#     line = ""
#     for col in range(8):
#         bg = LIGHT if (row + col) % 2 == 0 else DARK
#         line += f"{bg}  {RESET}"
#     print(line)

@dataclass
class Position:
    x: int
    y: int

@dataclass
class Player:
    pass

@dataclass
class Piece:
    position: Position
    player: Optional[Player]
    repr: str
    hp: int = 1
    damage: int = 1

    def moveCondition(self, new_position, Game):
        raise NotImplementedError()

    def moveAction(self, new_position, Game):
        raise NotImplementedError()

    def threat(self, position, GameState):
        return self.damage if self.moveCondition(position, GameState) else 0

@dataclass
class GameSnap:
    threat_map: dict[Position, int]
    all_pieces: dict[Position, Piece]
    turn: int

@dataclass
class Game:
    history: list[GameSnap] = []

class Base(Piece):
    repr: str = "⌂"
    hp: int = 2

    def moveCondition(self, new_position, Game):
        return False