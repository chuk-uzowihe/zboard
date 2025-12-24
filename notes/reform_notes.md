1. reform the move system: basically, all moves should be representable in some text format, and the text input is more of a "first-class" citizen. basically all moves are either
position1 position2 (where position1 is a position that one of your pieces controls, and position2 is a move* action)
position1 action (position1 as above, action is a character-specific action)
position2 action (position2 is a non-controlled area, but close to a character that can perform that action; the character need not be selected)
action (there will be actions that aren't character or action specific, but haven't come up with them yet)
this format also gives us some slight creative restrictions, which is intentional. one thing: if there are 2 archers in position to hit something with a bow, its difficult to credit a single one of them. i like the idea of having default accreditation rules that matter because we have moves that e.g. can boost an archer with a certain amount of bow kills, and also having global moves that can change those accreditation rules. also, clicking on positions should still work, but as a shortcut to typing in (position) on the menu.

2. armor/hp attacks
i had stewed on this for a while; ive wanted to implement diverse character-specific traits, and had imagined that armor/hp would be good, but i had a difficult time squaring this with the relatively simple chess-like mechanics. here's what i want to do; basically if a character has 2 hp (extra hp may be granted through armor, or some characters could have more hp by default, or other mechanics), then to capture that character, you must have 2 pieces that are in a position to capture that piece - only one of them needs to do it though. some characters should also have extra damage; a character with 2 dmg should be able to capture pieces with 2 hp alone, or be able to capture pieces with 3 hp alongside a piece with 1 dmg, that 1 dmg piece can also capture the 3 hp piece, you get it. notably - a character never** loses hp in a skirmish without dying, or anything like that.

3. smaller board
somewhat self-explanatory, make the board 20 x 16.

4. starter pieces
i don't like the idea of just starting with the character. so now - the "character" is the king. he moves 1 piece at a time, like in chess. if he dies, game ends. the king starts alongside a knight, archer, and farmer.

\* since buildings can't move, i suppose something like a tower can have specifically credited range kills
\*\* never say never, but by default i guess