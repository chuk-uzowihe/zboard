# ZBoard Game Design Notes

## Core Concept
- 1v1 board game, each player controls a single character
- Win condition: kill the opponent's character
- Key hook: massive variety of moves (1000+ eventual), constraint is memory not resources
- Input is free text for actions (exact phrase matching - typos forfeit turn)
- Aesthetic: sandbox/low fantasy (Minecraft-ish), with rare high fantasy/sci-fi/modern elements

## Map
- 40x20 grid, full visibility
- 2-sided: players start on opposite ends
- Terrain types:
  - Forest (top edge) - lumberjacks chop here
  - Ocean (bottom edge) - fishers fish here
  - Mountain (scattered middle) - miners dig here
  - Grass (default)

## Turns & Movement
- Alternating turns with chess-style timer (5 min per player)
- Move OR action, not both
- Grid-based movement, ~3 squares default (varies by piece)
- Knight moves 5 squares, workers move 2

## Combat
- Positional capture like chess (move onto square = kill if 1 HP)
- If target has >1 HP: must attack from adjacent (melee) or line-of-sight (ranged) to chip HP first
- Final kill requires moving onto the square
- Ranged attacks: rook-line (straight), blocked by pieces/buildings/walls
- Very little RNG

## Pieces
- Main character: on board, can fight, same rules as summons, 1 HP default, 3 move range
- Summons spawn on tile clicked, must be within character's movement range
- Invalid spawn location = can retry (doesn't forfeit)
- Basic summons are permanent, resource-limited only
- All pieces have 1 HP default (armor adds more)

### Piece Types (MVP)
| Piece | Cost | Move | Special |
|-------|------|------|---------|
| character | - | 3 | your main piece |
| archer | 1 coin | 2 | ranged (8 range, rook-line) |
| knight | 2 coins | 5 | melee only |
| farmer | 1 coin | 2 | harvests food at farms |
| lumberjack | 1 coin | 2 | chops wood in forest |
| miner | 1 coin | 2 | digs iron on mountains |
| fisher | 1 coin | 2 | fishes in ocean |

## Buildings
- Provide bonuses / collectible resources while active
- Can be destroyed by capture (most have >1 HP, chip first)
- Built within character's range

### Building Types (MVP)
| Building | Cost | HP | Effect |
|----------|------|----|--------|
| wall | 1 wood | 3 | blocks movement/LoS |
| farm | 3 wood | 2 | enables harvest, doubles harvest rate |
| mine | 2 wood + 1 iron | 2 | doubles dig rate |
| fishing hut | 2 wood | 2 | doubles fish rate |

## Resources
- Starting: 10 wood, 25 coins
- Persist across turns
- Hidden until acquired (don't show "iron: 0", just don't show iron)
- Rare resources = hidden knowledge layer (players can play many games without knowing they exist)

### Resource Types (MVP)
- coins (from selling other resources)
- wood (lumberjack chops in forest)
- iron (miner digs on mountain)
- fish (fisher fishes in ocean)
- food (farmer harvests at farm)

### Gathering
- 8 gather actions = 1 resource
- Nearby relevant building doubles rate (4 gathers = 1 resource)
- Gather actions: chop, dig, fish, harvest

## Equipment (MVP)
| Item | Cost | Effect | Notes |
|------|------|--------|-------|
| iron armor | 2 iron | +1 HP | any piece |
| horse | 1 food | +2 move range | knight only |

## Action Syntax
- Minimal verbs, noun-focused: "iron armor" not "craft iron armor", "archer" not "hire archer"
- Targeted at a tile (right-click to open text input)
- Wrong/unknown move = turn forfeit, no feedback
- Invalid location for valid move = can retry

### MVP Move List (19 moves)
1. archer
2. knight
3. farmer
4. lumberjack
5. miner
6. fisher
7. wall
8. farm
9. mine
10. fishing hut
11. iron armor
12. horse
13. chop
14. dig
15. fish
16. harvest
17. sell N wood
18. sell N iron
19. sell N fish
(also: sell N food)

## Controls
- Left-click piece to select, left-click destination to move
- Right-click destination to open action text input
- Middle-click destination for ranged attack (with ranged piece selected)

## Future Ideas (not in MVP)
- Temporary/unique summons (only 1 on board across both teams), bard extends their duration
- Vape shop: costs lots of iron, character passes through + spends coin = gets vape. Blow smoke at enemy to mildly annoy (temp hires leave 1 turn earlier, slight movement decrease next turn). Situationally useful.
- More resources: gold, red something, blue something, benzos
- More rare/fancy moves - should be situational, not strictly better
- Accent mechanic: long isolation = spelling changes on outside-help moves
- Plumber / plumbing system
- Professor (accelerates studying - if studying returns)
- Bard (motivates temp hires to stay longer)
- Doctor
- Fireball (expensive, effective vs buildings)
- Observatory, knowledge/info mechanics

## Technical
- Web game with HTML5 canvas
- 8-bit pixel art style
- Networked multiplayer (share link, no matchmaking)
- ~20 minute games (chess blitz timer)

## Removed/Changed Ideas
- ~~Starting base~~ - removed, win by killing character only
- ~~Weight mechanic~~ - removed
- ~~Day/night cycle~~ - removed
- ~~Studying mechanic~~ - removed
- ~~Gold in MVP~~ - deferred
