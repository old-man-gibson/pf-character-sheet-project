# Using the sheet: Overview, wealth, hit points, stats, skills

_Part of the [Pathfinder Character Sheet Program](../README.md) docs. How the sheet is edited and what its core tabs compute — the Overview and its panels, the d20 buttons that copy a roll for Roll20, the wallet, hit points, the Stats tab (point buy, enhancement cap, save and AC bonuses, progression picks, attunement), classes and traits, granted feats, skills, character colour, the Ctrl+K search palette, and the tab bar._

---

## Using it as a sheet

Everything is editable. There is no separate "edit mode" — click a field and change it,
and anything downstream recalculates immediately.

**Play tracking**
- Hit points as a meter that carries everything at once — what is left, the temporary
  points stacked past the maximum, and how much of what is left is nonlethal — with
  Damage, Nonlethal and Heal buttons, and three rests. Damage spends temporary hit points
  first. **End encounter** brings back trackers that refresh per encounter; **New day**
  does that and restores hit points (temporary and nonlethal cleared), daily trackers,
  spell slots and prepared spells, power points, temporary essence and companions' hit
  points; **New week** does all of that and brings back weekly trackers. A tracker with no
  refresh is left for you to move, and each rest is one step of undo. Unconscious, dying and dead are
  flagged automatically, and below zero the bar itself goes red and glows, harder the
  closer the character gets to dying. See *Hit points* below.
- **Undo, one action at a time.** Everything done at the table — damage, healing, a pip
  or a spell slot spent, power points, a card drawn or played, a session **Use**, a turn,
  a condition ticked, a buff switched, a companion hurt, a rest — puts **Undo** and its
  name on the tab rail: *Undo 5 damage*, *Undo Ki 5 → 4*, *Undo standard action*. It
  takes back that action and nothing else, so damage taken since, or a note typed since,
  stays. The ▾ beside it lists the thirty before it, each with its own Undo, for the spend
  noticed only after the next hit landed. One that a later action also changed — damage,
  then a heal — says which to take back first, and changes nothing until you do.
  <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> or <kbd>Ctrl</kbd>+<kbd>Y</kbd> (or **Redo**
  on the message after an undo) does it again; anything new done to the character clears
  what there was to redo. The undo list survives a reload of the same browser tab.
- **The play log.** Every action at the table is written to a dated log saved with the
  character — *5 damage*, *New day*, *Next round, Haste ended*, and each undo and redo of
  one (*Undid 5 damage*). Add your own lines ("Session 12: the hydra") in its box. It is on
  the Trackers tab and is a card on the session dashboard. The last 200 lines are kept and
  older ones drop off; lines are grouped by day, and the search box filters all of them.
- **Session notes** on Extras & Notes: one card a session, newest first, with its date, a
  title and your notes. Under each, folded, are the play log's lines from that day.
- Conditions are switches (negative levels and bleed a count) that show what they cost — tick
  one and every number it moves reads out its conditioned value beside the base.
- **Ability damage and drain** are entered under *Damage & drain* on the Overview's
  ability scores. Damage is −1 to the modifier per 2 points and leaves the score; drain
  lowers the score itself. The Overview's working score and modifier, and the Stats tab's
  Temporary bonuses table (with Drain and Dmg columns), show them taken off. Constitution
  damage or drain lowers current hit points with the maximum, so the damage already taken
  stays the same. A New day heals 1 point of damage in each ability; drain stays.
  A score worn to 0 says what that means (Str helpless, Dex paralyzed, Con dead, the
  mental scores unconscious).
  See *The Overview* below.
- Hero points, and resource trackers with click-to-spend pips — add, edit, restyle
  and delete any of them (Mythic Power excepted; every character keeps that one).
- The built-in meters — hit points, essence, power points — take that same styling:
  pips, bar or squares, colours, gradients and zones. See *The built-in meters take
  the same style*.
- A **d20 button** beside every ability, saving throw, attack, skill and weapon copies
  that roll in a form Roll20 will roll. See *Rolling it at the table* below.

**Editable everywhere**
- *Overview* — name, race, level, size, alignment, deity, portrait, **character
  colour**, speeds (add/remove, bonus as a formula), hit points, hero points, defenses
  and save bonuses, DR/SR/immunities/resistances, carrying capacity, conditions,
  character traits and race traits.
- *Stats* — the full ability build (see below).
- *Skills* — ranks, class-skill flag, key ability, misc bonus, notes, and the variant
  of an Artistry/Craft/Lore/Profession/Perform; add and remove skills. Unused skills are
  hidden behind a **Show all** toggle.
- *Combat & Magic* — the sphere, talent, veil and maneuver grids, cell by cell, with
  rows addable and removable.
- *Feats & Mythic* — two columns. On the left, one **Feats** panel holding the granted
  feats (drawback, specialty, oaths, attunement) and then every group after the first,
  each a section of it; on the right, the **first group** — the level-up list — standing
  on its own, because it is the one that fills up. Groups can be added, renamed and
  deleted. A feat is reordered by dragging it by the grip at the left of its row — up
  and down its own group, or onto another group to move it there — and deleted with the
  × at the right.
  Also: classes with hit die, saves and skill ranks; mythic path, tier and abilities,
  with a **What each tier grants** fold listing the base mythic abilities tier by tier
  (Hard to Kill, Mythic Power, Surge, Amazing Initiative and the rest) with this
  character's numbers. Amazing Initiative is counted into Initiative from tier 2, Hard
  to Kill into the death threshold, and the Mythic Power tracker is 3 + 2 × tier.
  **Additional paths** under the Mythic panel lists a second or later path (Dual Path and
  the like) with its base ability and what granted it; every Path cell on the ladder
  offers the six standard paths.
  A **Mythic Paragon** tick reads the tier 2 higher for every effect that depends on it:
  `mythic.tier` in formulas, Amazing Initiative, the power uses and the surge die, while
  the ladder rows and picks still go by the tier reached (`mythic.baseTier`).
  **Flowing Power** (the tradition's tick) gets its controls on the Overview's Buffs panel:
  an increase up to the tier, applied to every ability score as a buff; **End round**
  takes the square of the increase off real hit points and the maximum as strain, which
  only a New day rest heals; **Free rounds** spends one use of mythic power for half the
  tier in rounds without damage.
- *Equipment* — every slot with bonuses, weight and cost, plus a running carried-weight
  total against your light load.
- *Crafting* — speed increases, base costs, cost reductions, projects and their DCs,
  with the Discord posts generated from them.
- *Progression* — the level-by-level planner.
- *Extras & Notes* — free-form notes to jot on (add, retitle, delete), the workbook's
  **Approvals** table (what was applied for, who approved it, the link) with a notes
  box under it, and whatever else the ExtrasNotes worksheet held, as an editable grid.
  The two short columns are held narrow and carry the whole of what was typed on their
  tooltips, so a long application name is cut on screen and never lost; the **Link**
  column takes the rest of the row, since a URL is the one thing there that cannot be
  abbreviated. On import each of the sheet's *Range* columns becomes one note and its
  Approvals rows become rows; the template's own hint lines ("This sheet is not
  referenced anywhere.", "Go ham.") are dropped, and the raw grid is retired.
- *Lore* — every background section.

**On a phone.** The sheet nests four deep — the wrap, a supergroup band, a panel, a
cell — and every level pays twice, so below 620px the furniture is drawn thinner: the
same bands, panels and rules with less air around them. Three more things give way at
that width. A table sized in percentages stops dividing whatever width it is given and
takes the width its columns need, scrolling inside its box rather than crushing a feat
name to six characters. **Defenses** and **Offenses** fold to their labels, like any
panel, and stay folded.

**Helper text folds.** At any width, an explanation longer than a caption is folded
behind a line saying what it is about — **Help — Rule groups** — which opens it and
shuts it again. Which ones are open lasts until the page is reloaded.

**The lists become cards.** Feats, granted feats, sphere talents, traits and the mythic
tradition slots stop being tables below 620px: each row is a card with the **name first**,
whichever column it sat in, and the rest under it with the heading it lost written above
it. A card **folds to its name**, which is what makes a list of forty feats something you
can look through — the one with three paragraphs of notes in it goes from 310px to 86.
They start open, and folding is remembered for as long as the sheet is.

**Ability-stat selectors.** AC, each save, and each attack mode let you pick which
ability drives them, because these characters do not use the defaults — Angou's AC keys
off Strength and his alt CMB off Wisdom. Change the selector and the total moves.

**Weapons and attacks** is a new section rather than an import: the source sheets keep
this as prose. Add a weapon and its attack bonus and iteratives follow your BAB, ability
scores and size automatically.

Rows can be reordered with ↑ / ↓ and removed with × — except a feat, which is dragged
by its grip instead. **A × can be taken back**: removing anything says what went, with
an **Undo** beside it, and <kbd>Ctrl</kbd>+<kbd>Z</kbd> does the same from anywhere on
the sheet — twenty steps deep, and still there after the message has gone. It covers
structural changes rather than typing, because a field's own <kbd>Ctrl</kbd>+<kbd>Z</kbd>
is better at typing than this would be, so the key is left alone wherever a caret is
standing. The key also takes back actions at the table (see *Play tracking* above):
whichever is newer, a removal or an action, goes first. Every change is saved as you make
it, and **Save** — on the tab rail, or <kbd>Ctrl</kbd>+<kbd>S</kbd> — marks the version
the sheet opens on; see
[Saving, and going back](importing-and-saving.md#saving-and-going-back). Under the rail's
**⋯**: **Reset** returns the character to the converted sheet, **Export JSON** downloads
the current state and **Import** brings one back (see
[Getting characters in](importing-and-saving.md#getting-characters-in)).

> Editing a value that nothing else depends on — a note, a planner cell, a sphere talent
> — updates the model without re-rendering the panel. The largest grids run to several
> thousand inputs, and rebuilding those on every keystroke was plainly laggy (143 ms per
> edit, now 4 ms).

---

## Rolling it at the table

Every ability, saving throw, attack, skill and weapon carries a **d20 button**, and
pressing one puts that roll on the clipboard in a form Roll20 will roll. Nothing is
sent anywhere and nothing is stored: it is a copy, and where it goes is your business.

What comes out by default is Roll20's built-in **default roll template**, which every
game has whether or not it uses a character sheet:

```
&{template:default} {{name=Angou — Perception}} {{Skill check=[[1d20+41]]}}
```

The card that appears after a copy shows what was taken and carries a switch for the
other shapes — a bare `/roll 1d20+41 Angou — Perception`, or the **Pathfinder
Community sheet**'s own templates — and remembers which you chose. That is a fact
about your Roll20 game rather than about the character, so it is kept per browser
rather than in the document, and it applies to every character in it.

The Pathfinder Community sheet shape is for a game that uses that sheet. Its
`pf_attack` template lists each attack of a routine with its own damage, and shows
the crit confirmation and crit damage rows only for an attack whose die threatened,
so nothing needs a second copy after a 19. Nine attacks fit on a card; a longer
routine continues on a second card in the same paste, each subtitled with the
attacks it carries. Skills, saves and checks use its `pf_generic`
box. The built-in default template cannot hide rows conditionally, so with it the
crit lines are always shown and simply ignored on a miss.

| Where | What it copies |
|---|---|
| *Overview* → **At a glance** | **Init**, off the tile itself. |
| *Overview* → **Ability scores** | An ability check: `1d20` plus the temporary modifier, which is the column the button sits in. |
| *Overview* → **Saving throws** | The save's total. |
| *Overview* → **Attack** | Melee and Ranged copy the whole iterative sequence, one row per attack; CMB copies the maneuver alone. The mode table below them does the same for all six slots, **alternates included**. |
| *Skills* | The skill's **Total** — ranks, ability, the class-skill bonus, armour check penalty and Misc, already summed. |
| *Equipment* → **Weapons** | The attack (iteratives included), the damage, the confirmation roll and the critical damage. |
| *Magic Spheres* → **Casting numbers** | The global **concentration** check, with the MSB behind it. |
| *Vancian* → each casting class | That class's own concentration. |
| *Familiar*, *Animal Companion*, *Eidolon* | Initiative, the three saves, an ability check off the Mod column, every skill, and every natural attack. |

**What the roll knows that a typed number would not**

- **It is the roll you would make, not always the one printed.** Ticked conditions move
  these numbers, and a roll that moved says so in a **Conditions** row — *Shaken (−2)*.
  Every button's tooltip is its formula, so what is about to be copied is readable
  before it is copied rather than after it is pasted.
- **Iteratives step down from the attack in full**: a BAB of 20 landing at +34 copies as
  +34/+29/+24/+19, never +20/+15/+10/+5.
- **An alternate is the same attack with a different ability in the slot** — Dex for a
  finessed blade, Wis for a monk's fist — so it takes the same BAB, misc, size and
  import reconciliation, and only the modifier moves. It says which ability in its
  title (*Melee attack (Dex)*), because that is the whole difference between the two
  and the reason a character keeps both.
- **A companion rolls on its own sheet.** Its rolls are titled *Angou's Hoot — Bite*, and
  the master's conditions stay the master's: a shaken summoner does not make their
  eidolon shaken. The damage column on those tabs is free text, so a row reading
  `1d6+7` is rolled and one reading `1d6 plus grab` is carried as a note instead of
  being quietly truncated to the dice.
- **Nothing moves a concentration check.** Shaken and its kin are worded at attack rolls,
  saving throws, skill checks and ability checks; a concentration check is none of
  those, so the number is the number.
- **A threat range is `cs>` on the die.** A 15–20 weapon copies as `1d20cs>15+40`, so
  Roll20 colours the threat rather than leaving you to spot it in the total.
- **Criticals follow the rules, not the multiplier alone.** The weapon's own damage and
  any `[[… Crit]]` damage multiply; untagged `[[…]]` riders and the bonus crit damage
  column are added once. A ×4 unarmed strike doing `12d8+26` copies its critical as
  `48d8+104`.
- **A dice field that is partly a note comes along whole.** `4d6 (8d6)` rolls the 4d6
  and carries the field itself in a **Dice** row, rather than quietly handing over the
  smaller of two numbers.
- **Names are escaped.** A weapon called *Longsword [holy]* would otherwise open an
  inline roll and truncate the message it is pasted into, so the braces, brackets,
  pipes and ats that Roll20 resolves before printing become the entities it prints as
  themselves.

> If the clipboard is refused — a page served over plain `http://`, or an embed without
> permission — the card says so and hands you the text selected instead, which is the
> same thing one <kbd>Ctrl</kbd>+<kbd>C</kbd> later.

---

## Finding things: the search palette

<kbd>Ctrl</kbd>+<kbd>K</kbd> (<kbd>⌘</kbd>+<kbd>K</kbd> on a Mac) opens one box over the
sheet that searches the whole character. Type three letters, press <kbd>↵</kbd>, and you
are standing on the thing you were looking for. **/** opens it too when you are not
typing into a field, and the **🔍 Search** button on the tab rail is there for the first
time, before the shortcut is muscle memory.

It exists because the tab bar stops scaling somewhere around the twentieth tab. Knowing
a feat is *somewhere* on Feats & Mythic is not knowing where it is, and "what is my
Disguise modifier" should not cost a tab switch and a scan down sixty rows.

**Often you never leave the box.** Every row carries the number beside it, so the
question is usually answered by the list itself:

```
Disguise            SKILL     Skills · Cha · 12 ranks · class skill      +27   ↵ Jump
Bardic Performance  TRACKER   Trackers · Daily                          3/14   ↵ Jump
Guitar Axe          WEAPON    Equipment · Melee · S · Instrument       +17 · 1d12  Roll ↵
```

**What it searches.** Everything the sheet models, each row saying which tab it came
from: the vitals (hit points, AC, CMD, initiative, BAB, the three saves, the six
abilities, speeds, carrying capacity, DR/SR/resistances) · skills · weapons, armour and
every worn or carried item · feats, traits, race traits, granted feats and mythic
abilities · classes and archetypes · spheres, talents and traditions · veils and their
chakras · maneuvers and disciplines · spells, powers, cards and techniques · trackers,
resources, buffs and the conditions that are on · every progression cell and class
feature · templates · notes, background and approvals · the companions with their
attacks, feats, evolutions and tricks · the cells the converter kept under *From the
source tab* · the tabs themselves · and the sheet's own commands.

| Key | What it does |
|---|---|
| <kbd>↑</kbd> <kbd>↓</kbd> | Move down the list (<kbd>PgUp</kbd>/<kbd>PgDn</kbd>, <kbd>Home</kbd>/<kbd>End</kbd> as well) |
| <kbd>↵</kbd> | Jump to it — or run it, on a command row |
| <kbd>Ctrl</kbd>+<kbd>↵</kbd> | Copy that row's roll for Roll20, the same as pressing its d20 |
| <kbd>Esc</kbd> | Close, leaving the sheet exactly where it was |
| `>` | Commands only — *`>rest`*, *`>export`* |
| `#` | Tabs only — *`#gear`* finds Equipment, whatever you have renamed it to |

**What a jump does.** It switches to the tab, opens the collapsed group the row hides
inside if it is in one, scrolls it to the middle of the screen, lights it up for a
couple of seconds, and puts the caret in the field itself — so the next keystroke edits
the thing you went looking for. If the row lives on a tab this view's bar does not carry
— most of the sheet is off the bar in the session view — that tab joins the bar as a
**dashed guest** for as long as you are on it, and leaves when you go elsewhere. Your
saved tab order is not touched.

**How it matches.** A whole word beats a prefix beats a word inside the title beats an
abbreviation, and the shortest title that matches wins the tie: `heal` finds the Heal
skill before *Healing Hand of the Faithful*. Abbreviations work — `blndf` finds
Blind-Fight — but only from three letters up, only where the letters start a word, and
only where they stay close together, because a fuzzy search that answers `ac` with four
hundred rows has answered nothing. Two words both have to match, anywhere on the row:
`iron crown` finds the veil.

Opened with an empty box it offers the vitals, the tabs and the commands, with whatever
you picked last on top. That last list is per session rather than saved: one browser
holds many characters, and a palette opening on somebody else's last five choices would
be worse than one opening on this character's own numbers.

Searching writes nothing to the character. Opening a collapsed group to land in it is
the one exception, and that is the same edit the group's own **▸** makes.

---

## The tab bar and the ⚙ manager

A sheet opens with nine tabs across the top — **Overview, Stats, Lore, Skills, Progression,
Feats & Mythic, Primordia, Trackers, Equipment** — **plus every sub-system the character
actually uses**, and everything else waits in the **⚙** manager at the end of the bar. A
workbook that arrives carrying maneuvers, veils and a familiar opens on all three rather
than leaving them in the manager for you to know to go and look for. *Uses* means what the
manager's badges mean: the sub-system holds data (*in use*), or a class on the Overview
names it (*marked*) — so you can say "this one is a veilweaver" before there is a veil on
the sheet, and the tab is there when you go to add one.

That is a starting point, not a rule. Drag a tab along the bar (or a row in the manager's
*Tab bar* list) to move it, **Hide** it to send it back to the manager, or **reset** to go
back to the bar an import would have made. **A tab you hide stays hidden** — the moment you
touch the bar, the arrangement is yours and is what loads next time. The bar is saved with
the character (`uiPrefs.tabOrder`), so it survives a reload and travels with an export.

**The bar stays on screen.** It sits on a rail that pins itself to the top of the window
once the header above it has scrolled away — a tab runs several screens deep, and the way
through them should not be one of the things that leaves first. **Search** and **Save**
ride the rail with it, and everything else the sheet can do is under **⋯**: switching
view, ƒx Formulas, the campaign rules, the theme and layout, History, Export JSON, Publish, Preview published,
Import and Reset. **Publish** puts the character on the site the app is served from and
gives you a link anyone can open read-only; it is the same view Preview published shows,
and publishing again keeps the link (see Publishing it, in the README).
<kbd>Ctrl</kbd>+<kbd>S</kbd> saves without going near the button. Clicking a tab lands you
at the top of it rather than at whatever offset the last tab had, and leaves the keyboard
on the tab you pressed. Below 700px the bar is one row that scrolls sideways instead of
five that wrap, and it keeps the open tab in view. A host page embedding the sheet under
a fixed header of its own sets `--cs-sticky-top` to that header's height; see
*[Embedding](embedding.md)*.

A table longer than the window scrolls inside its own box rather than running the page
down, which is what keeps its column headings in place while you read the rows. The
threshold is `--cs-table-max`.

### Campaign rules

The sheet's arithmetic is our table's rules: a 30-point buy, a level typed in by hand,
gestalt, maximum hit points every level, hero points, mythic tiers that come with level,
Automatic Bonus Progression and Alternate Training. **Campaign rules** lets one character be
played under other rules, a switch at a time. It is the first panel on the **⚙** tab, and
**⋯ → Campaign rules…** or the search (*settings*, *mythic*, *ABP*, *gestalt*…) goes
straight there (*xp*, *milestones*, *trials* and *hit points* find it too).

| Switch | The table's rule | Changed |
|---|---|---|
| **Point buy** | 30 points | The budget the Stats tab checks the spend against. |
| **Levels** | typed in | *Experience points*: XP is kept under the Details panel against the core slow, medium or fast table, any level's figure replaceable. *Milestones*: a count of milestones since the last level, so many a level (the rate), any level its own. Either way a bar shows how far there is to go, and a **Level up** button appears once the next level is earned. |
| **Lowest level** | 3 | The level box on the Overview goes no lower (a level typed below it is kept and flagged), and a new character starts here when every character shares the rules. The first character made in a browser with none asks for it and shares it with every character. Any level from 1 up to the highest. |
| **Highest level** | 20 | Any level from 1 up, with no ceiling. Level up stops there and the ladders end there. Past 20th the Planner gains a row for each level and class progressions carry on; an XP total past the table waits for the campaign's own figure; spell, power point and companion tables stay at their 20th-level row, and the Level Up feats stay ten. |
| **Gestalt** | on | Off, one class a level from the Planner's first track: each class's good saves get their own +2 and each class's base attack bonus is rounded down on its own, and skill ranks are each class's for its levels. A level the first track leaves blank goes to a class pinned to so many levels, then to the first class the Planner never names. Other tracks are kept, greyed, and not read. |
| **Hit points** | maximum every level | *Average after 1st*: half the die and 1 (5 on a d8). *Rolled after 1st*: a box per level on the Hit points panel; a level not rolled yet counts the average. 1st level always takes the whole die. |
| **Age effects** | off | On: the Overview's age category changes ability scores, cumulative. Middle-Aged −1 Str/Dex/Con, +1 Int/Wis/Cha; Old −2/+1; Venerable −3/+1. Shown in the Age column on Stats. |
| **Background** | Specialty | *Background skills* (Unchained) replace the Specialty. Background skills: Appraise, Artistry, Craft, Handle Animal, Knowledge (engineering, geography, history, nobility), Linguistics, Lore, Perform, Profession, Sleight of Hand. Background ranks per level (default 2) can only buy background skills. *Allocated*: each rank gives one picked skill full ranks. *Floating*: the ranks are a pool. |
| **Traits** | 3, and 2 from drawbacks | How many traits a character picks, and how many drawbacks give one more each. The Traits panel on Overview lists those slots. A slot beyond them shows only while something is written in it. |
| **Occupations** | off | On: the Skills tab gains an Occupation panel. Pick an occupation from the enabled packs, or write your own with a number of skills to pick. Picked skills are class skills; one already ticked as a class skill gets +1 competence. An occupation with a bonus feat adds an Occupation row to Granted feats. |
| **Variant multiclassing** | off | On: a character may pick a secondary class on Progression, with a feature at 3rd, 7th, 11th, 15th and 19th. Those replace the Level Up feats at the same levels. |
| **Archetype packages** | off | On: a class may give up one of its archetype packages for another on Progression. The given-up package's features leave the class, and the taken package's features join it at the levels its own class gains them. Before the swap, the panel lists what will leave the ladder and what will join it. After it, the class's feature ladder strikes through what the class gave up and highlights what it gained, and its text shows under Given up. A package that grants spellcasting adds a casting class on Vancian Magic that counts this class's levels. Off: swaps already made stay, and the pill on the class row removes them. |
| **Tradition per class** | off | On: each casting class may have its own casting tradition. **Add tradition** on the Magic Spheres tab adds one with a Class picker; its drawbacks give spell points to that class. Every tradition's essence goes into the one pool. Off: extra traditions are kept but not counted. |
| **Hero points** | tracked | Kept on the Details panel and as a Hero Points pool on the Trackers tab, so spending one is a play action. Off, the counter goes and the pool may be removed. |
| **Antiheroes** | not offered | An **Antihero** box beside the hero points: ticked, the character has no hero points to spend and Feats gains an Antihero feat row. |
| **Mythic** | in play | Off, the tier is 0: no mythic hit points, Mythic Power, mythic ability increases or tradition bonuses. *Feats & Mythic* is called *Feats*, with a note in place of the mythic panels, and the Mythic Power tracker can be removed. |
| **Mythic tier** | from level (1 at 8th, 2 at 10th, 3 at 12th, 4 at 14th, then one a level to 10 at 20th) | *From level* with a ladder of the campaign's own: any tier's level replaceable. *From trials*: trials completed, counted on Feats & Mythic. Blank rate is the core table: tier 1 at ascension with no trials, then half the tier, rounded up (2nd 1, 3rd 2, 4th 2, 5th 3 … 10th 5). A rate is so many a tier, and any tier can take its own number. A **Tier up** button appears once the next tier is earned, tier 1 included. A number typed in **Tier** changes the tier reached, and Tier up carries on from it. *Awarded by the GM*: the tier is whatever is typed in **Tier**, 0 until then. |
| **Highest mythic tier** | 10 | The ladders, trials and Tier up end there, and Feats & Mythic lists that many tiers. Past 10th a tier's level is the campaign's to give. |
| **Lowest mythic tier** | 0, none | Levels per tier: with 3, the tier is never below a third of the level, rounded down. Applies when the tier comes from trials or the GM. |
| **Mythic feats** | odd tiers | *Even tiers*, or *Every N tiers* (1 is every tier; 3 is tiers 3, 6 and 9). The Mythic Feats table labels each tier with what it grants. |
| **What a tier grants** | the table's | *Core*: a path ability every tier and +2 to an ability on even ones, with no path power; a tier with no mythic feat has its slot greyed and what is written there waits. |
| **Automatic Bonus Progression** | the table's | Off, no resistance, deflection or natural armour from the ladder and no prowess picks; the Stats tab drops those columns and the prowess panel. *Core (Unchained)* adds armour and weapon attunement, ticked on the Stats tab (two items split the bonus from 8th; none ticked, the worn armour or the clothes take it, and an attuned item counts the higher of the attunement and its own enhancement), stops prowess at 18th, and gives legendary gifts at 19th and 20th, written down there with formulas allowed. |
| **Temporary hit points** | do not stack | On, temporary hit points from different sources stack. Each session card, each buff and the + Temp button is one source. |
| **Alternate Training** | offered | Off, its tab goes and the technique grants nothing; what was picked is kept and held back from formulas. |
| **Past Colossal** | not allowed | A size change past Colossal is counted: the header reads Colossal+1, +2…, and each step past adds 1d6 to a weapon's damage. Attack, AC and maneuver modifiers stay at Colossal's. |
| **Currency** | Mana | What the Wealth wallet calls its money, and crafting's unit where a crafter has not named one. The coin purse keeps platinum, gold, silver and copper. |
| **Related Language Intelligibility** | off | On, a character who lacks the language of a line pasted into **Speak and understand** but has one related to it reads part of the line. Each pair of related languages has its own share of words understood, and the two directions differ. Which words come through is fixed by the word and the two languages, so two characters with the same languages and the same learning read the same broken line. |
| **Modified by** | nothing | *Linguistics ranks*, an *Ability bonus* (Intelligence, Wisdom or Charisma) or *Both*: a character then starts at half the pair's share, and each rank and each point of bonus adds 2 words in a hundred, to at most 90. More learning only adds words; it never changes which were already understood. |
| **Gaps possible** | on | A word not understood shows as ‹?›. Off, it stays in the line as it was heard. |
| **Misunderstandings possible** | off | About a third of the words not understood are read as the wrong word: the one in the character's own language that sounds most like it. Nothing marks them. |

A switch nobody has touched is not saved, and reads as the table's rule, so every sheet
made before the panel existed, and every new one, opens with its numbers where they were.
A changed switch is marked on its row and counted in the heading, and **Back to the
table's rules** puts them all back (undoable). Nothing written on the sheet is thrown away
by a switch: mythic abilities, prowess picks, hit point rolls, Planner tracks and hero points
stay where they are and count again when the rule comes back.

**Every character, or this one.** The panel's first row says whom the rules are for.
*Every character*: one set of rules, kept for the whole browser under **Extensions and
Rules** (the button in the page's header), which every character follows unless it is set
to its own; a change on any following character's panel changes them all, and an open
sheet in another window takes it at once. The first press where nothing is shared yet
asks for a second, since every other character takes these rules from the next time it
opens. *This character only*: the character keeps rules of its own. A character always
opens under the rules it was saved with and then takes the shared ones as a change in
play, so its totals and hidden adjustments stay where they were. Each character keeps a
copy, so a published sheet shows the right numbers with nothing else to read. The
library file under Extensions and Rules carries the shared rules too.

**Rules files.** **Save as a file** downloads the rules as `campaign-rules.json`; **Load
from a file…** takes the rules from such a file, or from another character's file, as one
undo step. Only the rules are taken. Both are on the panel and under Extensions and Rules.
The panel folds like any other.

**Campaign links.** **Copy link** copies the app's address with the rules after its `#`:
the panel's button carries this character's rules, the one under Extensions and Rules the
shared rules. Opening the link asks **Use these campaign rules?** and lists the rules it
changes; on yes they become the rules every character in that browser shares. Nothing is
sent to a server, and the link carries rules only, not packs.

**Ladders.** Levels and mythic tiers each carry a ladder, folded under their row: a box
per step, blank where the step follows the table or the rate (shown in the box), a number
where the campaign has its own (marked). Milestones and trials are entered **per step**:
how many a level or tier takes from the one before. XP is entered as the running total, as
XP tables are.

**New characters open on this panel.** Lowest level is required; the rest are optional.
**Continue** goes to the character. A character made with the setup guide opens in the
guide instead, and this panel is its first step.

**Levelling.** The level never moves on its own: XP or milestones reaching the next mark
offers **Level up to N**, which takes it as one step, undone like a play action and written
in the play log. Levelling by milestones spends what the level took, and the rest carries
over. **Add** beside the XP box adds an award at the table the same way. A mythic tier from
trials is taken the same way, with **Tier up to N**; typing fewer trials does not take a
tier back. Both are offered in the search as well when one is earned.

### The setup guide

The guide goes through a character one step at a time. **+ New** offers it with a
checkbox, and **⋯ → Setup guide…** opens it on any character. It works in the build view.

A strip above the open tab lists the steps, says what to do on the current one, and has
**Back** and **Next**. Each step opens one of the sheet's own tabs, so what is typed in
the guide is typed on the sheet. Where a tab holds more than the step is about, only the
step's panels are shown; **Whole tab** shows the rest. The tab bar keeps working while the
guide is open, and **Show this step** returns to the step.

The steps, in order: Campaign rules, Details, Ability scores, Race and traits, Classes,
Class features, Systems, one step per selected system, Skills, Feats, Equipment.

**Systems** lists every rules system the sheet has a tab for. Each has a checkbox, one
sentence on what the system consists of, the tab it uses, a link to its page on the wiki
and a link to its book on DriveThruRPG. Ticking a system puts its tab on the bar and adds
its step. Unticking it takes the tab off the bar unless the tab holds data. The list and
its links are the `GAME_SYSTEMS` table in `app/js/rules.js`.

**Close guide** closes it. The step and the selected systems are saved with the character,
so the guide reopens where it was closed.

### Themes and layout

**⋯ → Theme & layout** opens a picker under the rail. Seven palettes, each a card with
its four colours on it:

| Palette | What it is | Tabs |
|---|---|---|
| **Midnight** | the sheet as it has always been, gold on slate | top |
| **Daylight** | the same on white, for a bright room or a projector | top |
| **Workbench** | the [Homebrew Workbench](extensions.md)'s own look — ivory paper, oxblood headings, a serif for the names | side |
| **Workbench, dark** | the Workbench after hours, the same faces on charcoal | side |
| **Parchment** | sepia and umber, set in a book face throughout | top |
| **Slate** | cool grey-blue with a teal edge | side |
| **Ink** | black on white, hard lines, square corners, no washes | top |

**Custom** is a palette made from four colours you pick: background, panels, text and
accent. It starts from the palette on screen, and the four pickers show under the cards
while it is selected. The other colours are worked out from those four. Surfaces are kept
dark or pale enough to carry text, and text colours are made lighter or darker until they
reach 4.5:1 contrast. Changing to another palette keeps the custom colours for next time.

Pressing a card sets both halves of the look: the palette, and where the tabs go. The
selects under the cards change one thing at a time, so any palette can be put with either
rail; a third, **Width**, takes the sheet down from the whole window to 90, 80 or 70% of
it, centred, for a screen wide enough that edge to edge is a long way for the eye to
travel. The palette list also carries *Follow the system*, which is Midnight or
Daylight as the operating system's light/dark setting says, and follows it when that
changes. **Switch light / dark** in the search palette flips to the same look on the other
scheme — Workbench to Workbench dark, Slate to Ink — in one press.

**Tabs down the side** runs the rail down the left of the sheet the way the Workbench
keeps its entries: the session strip, Search and Save at the top of the column, the tabs
under them, pinned as you scroll, with **↑/↓** moving along them as **←/→** do on the bar.
It needs room — 780px of sheet — and on anything narrower the bar comes back on its own,
so a phone never sees it. The app page joins in: with the side rail on, the character
picker moves off the header and into the top of that same rail, one row per character
above the open one's tabs, so one sidebar holds both — the shape the Workbench has. It
folds there as it does in the strip: **▾ Fold** leaves the open character and a count of
the rest.

The choice is a browser preference, not part of any character: it is remembered for every
sheet you open here and travels with nothing. The [Homebrew Workbench](extensions.md) wears
the same palette — its own picker sits in its top bar and reads the same memory, so a look
chosen on either page is what the other opens in. Left unchosen, the Workbench keeps its
own ivory-and-oxblood look, dark after the system's setting. Every palette was measured, not eyeballed —
each colour that carries text clears 4.5:1 on every surface it is read on — and a
[character colour](#character-colour) or a [tab colour](#colouring-a-tab) is corrected for
whichever palette is up, as before.

### Colouring a tab

**Right-click a tab** to colour it, or use the swatch on its row in the **⚙** manager —
both open the same small picker: the sixteen palette colours, a *theme default* to clear
it, a hex box and your system colour picker. A colour belongs to the tab rather than to
the bar, so it is the same on the build and session views, and it travels with the
character in `uiPrefs.tabColors`.

It is deliberately quiet — a coloured tab is tinted, not filled, so it still reads as one
tab among many and the *selected* tab is still obviously the selected one. The point is
finding *Maneuvers* at a glance in a bar of fifteen, not decorating the sheet. Colouring a
tab does not put it on the bar: a colour set on a hidden tab waits for it to be shown. The
label is corrected for the theme it is being read on the same way the character colour is
(see *[Character colour](#character-colour)*). On a dark palette the tab's edge keeps the
hue as picked; on a light one the edge takes the corrected ink too and the wash under the
open tab is heavier, because the palette is pastels drawn to glow on a dark bar, and a
pastel edge on paper is barely an edge at all.

### Keyboard

The bar is one stop on the **Tab** key, not twenty: land on it and the **←/→** arrows
move along it (wrapping at both ends), **Home** and **End** jump to the first and last.
The tab you move to opens as you reach it, which is what a click does too. From the bar,
one more **Tab** press is into the panel itself.

Getting *to* the sheet is one stop as well. The picker is two tab stops per character
and grows with the roster, so the first thing on the page is a **Skip to the sheet**
link — invisible until it is the thing being used, and from it one more **Tab** is into
the rail.

**A recalculation says so.** Everything here recomputes as you type, which is plain to
see and was entirely silent to a screen reader. Hit points, AC, the three saves and
initiative are watched: when an edit moves any of them the sheet reads out what moved
— *“AC 50 to 48, Reflex +21 to +19”* — politely, capped at three, and quiet when the
edit moved nothing.

### Getting about inside a tab

The tab rail carries a **Jump to…** box listing the sections of the tab you are on, read
off their own headings. It is for the question Ctrl+K does not answer: the palette takes
you to a *row* — *where is my Disguise modifier* — and this takes you to a *section*.
Gone on a tab with fewer than three.

### Column widths

The edge between two column headings can be dragged, on any table, to set that
column's width — the pointer turns into the resize cursor and the edge is marked when
it is on one. Only the dragged column moves: the others keep their width, so the table
grows (and scrolls inside its box) rather than crushing its neighbours to make room.
Widths are remembered per browser, by the table's headings, and put back on every
render and every visit; a double-click on an edge lets that table size itself again.
A formula field that has a cell to itself fills that cell and follows the column as it
is dragged; a click on an edge that does not move leaves the table sizing itself. The
class-feature grids on the Progression tab have a handle of their own, saved with the
character, and are not part of this.
Tables folded into cards on a narrow screen have no columns to widen and are left as
they are.

### Where it opens

**On the character and the tab you left.** Which character was open, and which tab on
each of them, are kept per browser rather than in any document: neither is a fact about
a character, and writing them into one would make reading a tab an unsaved change. A
character that has since been removed, or a tab this character does not have, falls back
rather than complaining.

### Printing a tab

**Ctrl/⌘-P prints the tab you are looking at**, on white, without the tab bar, the
rail's buttons or any of the controls — fields print as the values in them, and a
proficiency chip prints only if it is one the character has. Long tables repeat their
headings on each page, and rows, cards, stat blocks and the small side-by-side panels
are kept from splitting across a break. A table wider than the page is scaled down to
fit it.

**Print tabs…** under the rail's **⋯** prints several tabs at once: tick the ones you
want (the open tab starts ticked), and each comes out starting on a new page with its
name at the top. **Landscape** turns the page and fits the wide tables to the wider
page, which is the better choice for the Progression grid and a full Equipment tab.

### Session view and build view

The header's **Build view / Session view** button switches between two arrangements
of the same sheet. The *build* view is everything above. The *session* view is what
comes up at the table: its bar starts from **Overview, Skills, Feats & Mythic,
Primordia, Trackers, Equipment, Lore** plus every sub-system that is *in use* or
*marked* on a class (below), and a standing strip above the tab bar shows the numbers
a table asks for mid-fight — **HP, AC (touch/FF), the three saves and how far you
move**, with a ticked condition's adjusted values in place of the base ones. The
movement shown is the fastest rate the character actually has; the rest are on its
tooltip, since a strip with four of them in it is a table. The strip rides on the
pinned rail with the tab bar (below), so it stays on screen wherever you are on
whichever tab.

In the session view the **Overview is a dashboard** rather than the full page:

- **Conditions** — what is on the character as chips; × takes one off, and
  **+ Add condition** opens the catalogue as short shelves (Fear, Worn down, Held,
  Addled, Senses, Footing) where a click puts one on already ticked — Energy Drain
  climbs a level per click. Under the chips, a line of tags sums what the ticked
  conditions do per stat — *Attack −2 · CMD −2 · Skills −2 · Dex 14 → 10* (an
  ability score floors at 0) — conditions alone, so a buff's bonus never muddies
  the read; the rules they carry follow as a readable list. Across the dashboard a
  moved number **replaces** the base in place — red down, green up — with the base
  in its tooltip: attacks, weapon damage, skills, AC, saves and the strip all read
  the same way.
- **Buffs** — see below.
- **Resources** — every tracker as a compact row (its meter, − / + and the count),
  packed two or three across as the width allows, in the same order as the Trackers
  tab, which stays the canonical detailed view.
- **Offense** — melee/ranged/CMB/initiative with their d20 buttons; each weapon's
  line, whose d20 copies a **full attack** (every iterative, damage and crit); and a
  Full attack line that names which weapon's damage rides along — pick one from its
  dropdown when the character carries several. **Expand** brings the full Attack
  and Weapons panels up in place.
- **Defense** — AC (touch/FF) and CMD (with flat-footed CMD), then **Fortitude, Reflex and Will with their
  roll buttons**, all buff- and condition-adjusted; Expand brings the armour and
  save breakdowns up.
- **Movement** — every rate the character has, with the two multiples anyone reaches
  for mid-fight beside each: ×2 for a double move (as far as a charge reaches) and ×4
  for a run. Entangled or exhausted, the halved figure is what shows, with the base in
  its tooltip. A rate at zero is a row waiting to be filled in rather than a movement
  rate, so it is not listed.
- **Key skills** — the six best by bonus with their roll buttons; Expand lists every
  trained skill.
- **Active effects** — a reminder list (name, note, on/off) for what is running.
  Reminders move no numbers — a bonus with numbers behind it is a **buff**.
- **Quick actions** — the hit-point meter and the four readings beside it (what is
  left over the maximum as it stands, temporary points, nonlethal, and how far below
  zero death is), then an amount plus **Damage** (temporary points absorb first),
  **Nonlethal** (piles up against what is left rather than coming off it),
  **Heal** (raises current to the max and erases nonlethal alike), **+ Temp** (grants
  temporary hit points — they do not stack, so the better of what you have and what
  you are given is what you keep), then **End encounter**, **New day** and **New week**
  (as on the hit-point panel: each brings back what lasts that long, and the ones
  shorter than it).

Expand states persist with the character; the full Overview is one Build-view click
away.

**The dashboard is yours to compose.** Its cards are fixed building blocks, but which
show, and in what order, is the player's: **Arrange cards** (top right of the
dashboard) lists the shown cards with move/hide and everything else one click from
joining. Left automatic, the caster cards come and go with what the character
actually uses; the first change pins the arrangement (`uiPrefs.dashCards`), and
**Reset to automatic** hands it back. Beyond the standing cards there are:

- **Spells & slots** — a row per Vancian casting class with its slot pips
  (spontaneous and hybrid casters spend here), the prepared list with its squares,
  each class's concentration d20 and a **New day** button — the same pools the
  Vancian tab spends, seen from the table. Automatic once a casting class exists.
- **Power points** — the psionic pool's meter with − / + and **New day**. Automatic
  for manifesters.
- **Casting numbers** — the Spheres figures a round asks for: caster level,
  concentration with its d20, MSB/MSD, save DC, spell points, practitioner DC.
  Automatic with magic training.
- **Reference lists**, opt-in for whatever a playstyle keeps reaching for:
  **Veils shaped** (slot, essence, DC each), **Readied maneuvers** (by discipline,
  ticked on the Maneuvers tab), and **Talents** (every sphere talent as a one-line
  entry, full text on hover).

In Spells &amp; slots the prepared list packs into columns, and every row's
squares hang off the same left edge — the first use is always top-left, spending
rightward. A readied maneuver carries **what you wrote about it** on the Maneuvers
tab — click its name to read it, the ✎ to fill it in: type, action, range, target,
duration, saving throw, DC and a description, every one of them reading `{…}` like
any prose. *"Allies heal `{5 * floor(level / 2)}`"* shows the resolved number, and
keeps up with the level. The dashboard runs the header cells together as one line
(*Standard · Close (40 ft.) · One ally · Will DC 19*) with the description under it,
and leaves out whatever you never filled in.

### Buffs

Buffs live on the session dashboard and on the build Overview (under Conditions).

A buff can say what **bonus type** it is (morale, luck, resistance, enhancement…).
Within a type only the largest bonus counts — among the ticked buffs, and on saves, AC
and ability scores against the sheet's own bonus of that type there (a cloak's
resistance, a belt's enhancement, the armour worn, ABP), so a buff adds only what it
brings past it. Penalties always count; untyped, dodge and circumstance bonuses stack.
A buff that is not counting shows *does not stack* and why. A buff can also carry
**rounds left**: the session board's **Next turn**, or **Next round** on the Buffs panel,
takes one off each ticked buff, and at none the buff switches off.
Collapsed, a buff is one line — tick, name, and what it comes to ("+4 Attack ·
+4 AC"); **Edit** opens it into a roomy editor with six full-width dials —
**Attack, Damage, AC, Saves, Skills, Init** — and a note. A ticked buff rides the
same machinery as a ticked condition, so every number it moves shows its *now*
value beside the base — green when it went up — on the strip, the dashboard, the
Overview and in the d20 copies.

Every dial takes a plain number **or a formula** in the same sandbox as the
trackers: a Citadel banner's `1 + essence.shoulder` to Attack and AC keeps the
bonus right as shoulder essence is re-invested, without touching the buff again. A
broken formula degrades to 0 with the error shown on the row.

**Extra bonuses** reach what the dials do not: **+ Add bonus** in the editor adds a
[target, value] pair, as many as the buff needs, values taking formulas like the
dials. Targets: melee or ranged attacks alone, CMB, CMD, a single save, ability
checks, max hit points, speed (flat feet, applied before a condition halves and
never granting a movement type the character lacks) — and three special ones:

- **An ability score** (bull's strength as `Strength +4`) rides the same block
  conditions use, so the raised score cascades into everything built on its
  modifier — attacks, skills, saves, AC, initiative.
- **Size** is steps larger (+1 = one size up): attack and AC move by the size
  modifier, CMB and CMD by the special size modifier (which the plain attack
  channel rightly skips) — and every weapon's own damage dice **step along the
  official progression chart** (1d8 → 2d6 enlarged, 2d6 → 1d10 reduced), with the
  FAQ's remappings for d4s, d12s, d10 pools and off-chart d6/d8 counts, applied one
  size step at a time so multi-step changes read each step's own size and dice.
  Token riders (sneak, flaming) keep their dice, as the rules leave them; reach
  stays yours. The stepped dice show on the dashboard's weapon lines and ride the
  d20 copies, damage and crit alike. Size comes in three kinds — **true** (the four
  numbers and the dice), **effective** ("treated as larger", dice alone), and
  **stacking** for the odd item that makes size effects stack outright (wraps of
  suppressed size) — within true and effective only the largest counts, and the
  kinds stack with each other. Nothing grows past Colossal nor shrinks past Fine:
  the attack and AC penalties, the CMB and CMD bonuses and the dice all run off
  the capped steps.
- **Save DCs** and **Essence pool** are shown where those numbers are read — the
  Casting numbers and Veils cards — without re-running slot tables or investment
  math.

The **note** is prose that reads `{…}`: a definition written there — say
`{deathgrip.dmg.max = 2 * (1 + essence.shoulder) * if(hp.current / hp.total < 0.5,
if(hp.current < 0, 2, 1.5), 1)}` — becomes a name the whole sheet reads: a weapon's
dice, a tracker's maximum, another buff's dial. The definition stands whether the
buff is ticked or not (a reference must not break when the buff is off); a value
that should switch says so itself, with `if(…)`.

Each view keeps its own bar (`uiPrefs.tabOrder` and `uiPrefs.sessionTabOrder`): the
⚙ manager always edits the view you are in, says which one that is, and its reset
button re-seeds only that view — so hiding Crafting during play never touches the
build bar, and both arrangements survive a reload and travel with an export.

### Marking a class's systems

On the Overview's **Classes** table, the **Systems** column expands into a row of
toggles — Spheres of Power, Spheres of Might, Champion of the Spheres, Spheres of Guile,
Vancian magic, Path of War, Psionics, Akashic, Cardcasting, the three companions,
Techniques, Cooking, Item crafting. Marking one says "this class plays with that machinery"
before anything is typed into its tab: the tab shows *marked* in the ⚙ manager and
joins the session view's bar. Extension-pack classes can carry these tags with them
(see [Extensions](extensions.md)).

Two tabs are not part of that arrangement and sit after it: **ƒx Formulas** — the
formula guide, scratchpad and value index, on every character, described in
[Formulas & trackers](formulas-and-trackers.md#ƒx-formulas-tab) — and **Formula
Audit**, which only appears under `role="admin"`. Neither can be hidden or dragged,
because help you cannot find is not help; **ƒx Formulas** in the rail's **⋯** menu
opens the tab from wherever you are, and wears a count when something on the character
is not working.

The manager lists what is off the bar **alphabetically**, in three groups:

- **Hidden tabs** — the rest of the built-in tabs (Extras & Notes), the modelled
  sub-systems (Martial Spheres, Magic Spheres, Guile Spheres, Crafting, Akashic, Maneuvers,
  Vancian, Psionics, Template, and the three companions), and the workbook's own worksheets. A
  sub-system that already holds the character's data is badged *in use*, so a
  character with veils sees which waiting tab has them; one a class names without
  data yet is badged *marked*; **Show** puts a tab at the end of the bar.
- **Extra — weird systems** — the odd machinery kept out of the way unless a
  character runs on it: **Cardcasting**, the **Technique List** and **AutoTechnique**
  pair, and **Auto-Cooking**.
- **Worksheets** — add a free grid tab of your own for a spellbook, a mount, or a
  homebrew system.

Every remaining worksheet of the workbook — the character-specific tabs like a
Technique List or an Auto-Cooking sheet — is its own tab, fully editable: **rename**
inline (in the manager or from the tab's own header), **delete** with a confirm, grow
it with rows and columns. Cells accept inline `{name = expr}` formulas, so a custom
tab can define character-wide values too. The big sphere-training panels can be
minimized; all of this persists per character.

> The `#ERROR!` cells in the exports sat in Animal Companion (16 per workbook) and
> Eidolon on **all five** workbooks. (Item Crafting, Akashic, Maneuvers and Vancian
> Magic had them too.) None of those is a grid any more — see *Item crafting*,
> *Akashic, Maneuvers and Vancian* and *Companions* above — so no raw tab shows an
> error cell now. The casting-number differences on Nico/Narockro/Saburo come from template
> revisions, not broken formulas. Saburo's cached CL 4, for instance, is half his
> nine levels from Advanced Magic Training, leaving out his Wizard level. The app counts
> that level, so it shows 5.

---

## The Overview

Top to bottom, the Overview reads: **At a glance** (the eight numbers a table asks
for), **Details** (what the player writes about the character) beside the ability
scores, **Specialty** beside **Languages**, the **Classes** table — the levels every
number below it comes out of — then two supergroups: **Defenses** (hit points, armor
class, saving throws, initiative) and **Offenses** (attack, speed and proficiencies,
three panels to a row where the width is there). **Initiative** is its own row: the
ability it runs on (Dex unless a rule says otherwise), a second ability where one adds,
a Misc box of your own, and the Other column every reconciled number carries. Last come conditions beside carrying capacity, the
wallet, and traits.

**Conditions** are switches, not number boxes: all of them are on or off except
negative levels, which count. They are laid out three to a row — the standard
eighteen in six rows, the whole list in one look — falling to two and then one as the
panel narrows. Each chip says what the condition costs
(*−2 atk, −2 saves…*), and ticking one changes nothing in the sheet's own totals —
those stay reconciled to the workbook — but every stat it moves grows a second
reading, **now +N**, under the base: attacks, AC, touch, flat-footed, CMD, the three
saves, initiative, hit points, speed, and the temporary ability scores and modifiers. Ability penalties are
applied to the score and the modifier taken again (entangled's −4 Dex is −2 to the
modifier; paralysis sets Dex to 0, which is −5 whatever it was), and *loses Dex to AC*
drops the ability bonus from AC and CMD, though a negative modifier stays. An **AC
penalty reaches CMD** as well, because the rule says so — "any penalties to a creature's
AC also apply to its CMD" — so blinded is its own −2 *and* the lost Dexterity on both.
A size change is the exception, and only because it already says what it does to CMD:
growing a size is −1 AC and +1 CMD, not −1 twice. The two
ladders do not stack — shaken → frightened → panicked and fatigued → exhausted — the
worse one counts and the lesser is struck through. Anything a number cannot say
(*must flee*, *no attacks of opportunity*) is listed under **In effect**. Conditions
the sheet did not carry (flat-footed, staggered, nauseated, dazed, confused,
unconscious, and bleed, fascinated, invisible, petrified, disabled, stable) can be added
from a picker and removed again with **×**. Some move skills by ability or by name:
blinded is −4 on Strength- and Dexterity-based skills and on Perception, dazzled −1 on
Perception, fascinated −4 on Perception. **Bleed** is a count — the damage taken at the
start of each turn — and the session board's **Next turn** deals it.

> The shared template ships with Helpless and Paralyzed set to 1 in every workbook,
> with nothing else on. That exact fingerprint is a leftover rather than a state, so
> the converter and the model both clear it; anything else ticked is the player's.

**Specialty** — the background, its feat (the same field as the Specialty row under
Granted feats) and its two perks. A specialty grants the pair, so they are two labelled
fields rather than a list: there is no order to them, neither is optional, and nothing
offers a third. **Languages** — native
languages are free; slots are one per point of Int bonus plus one per Linguistics
rank, plus **Extra** for whatever a race or trait adds, as a number or a formula
(`floor(level / 2)`). The known list is chips you add and remove, counted against
the slots; the workbook's comma- and pipe-separated cells are split into it on import.
Each chip has a grip: drag one past its neighbours to put the list in the order you
want it read. The caret in the heading folds the whole panel down to one line —
every language the character speaks, native ones first, in a box with a **Copy**
button beside it, which is the form a table or a post asks for.

Under the list, folded or open, is **Speak and understand…**, which opens a dialog over
the sheet with room for a line in runes. **Say** takes a line of plain
English and one of the character's languages, and gives it back twice: **Written**, in the
language's own script, to paste where everyone can see it, and **Spoken**, in ordinary
letters, to read aloud. **Understand** takes a line somebody else pasted, in either form, and
gives the English, but only if the character has that language; otherwise it says which
language it is and no more. (Where the campaign rules have **Related Language
Intelligibility** on, a character with a related language reads part of it: Infernal and
Abyssal, Elven or Dwarven and Undercommon, Orc and Goblin, Halfling and Gnome, Sylvan and
Aklo, Giant and Cyclops, Boggard and Grippli, Nagaji and Vishkanya.) A written line says what it is by its letters. A spoken one is
looked for among the character's own languages, so one in a language the character lacks
is not even named. **Full immersion** also writes names, numbers and words the dictionary
lacks in the script, so that nothing in the line is left readable. Forty languages have a
dictionary, and a name in the list that is none of them (Common, a regional tongue) is
passed over. **Any other language**, among the fields above the list, is for magic that
does the understanding: *Understands any* translates whatever is pasted, and *Speaks and
understands any* also offers every language under **Say**. Nothing is loaded until the
dialog is first opened. Most of the scripts want a font a device does not have, so the
fonts come with the app (`app/vendor/noto`, the Noto families). Opening the dialog
fetches the ones for the character's own languages, and any other is fetched when a line
in it is pasted in, or when a character who speaks any language picks it. Pasted somewhere else, a line is
drawn in whatever that place has, and may show as empty boxes there; it is still the
right text, and reads back.

**Base attack bonus** is worked out from the Classes table rather than typed: at each
character level the best BAB progression among the classes present at it, summed and
floored once at the end. Each class's progression — full, ¾, ½ — is a column on that
table, and the figure here is a read-out with an override behind it: type a number to
pin it, clear the box to hand it back. All five source workbooks reproduce their own
BAB to the point under that rule, so an import needs no override; one whose class
table cannot explain its BAB keeps the number it came with, pinned, rather than
losing it.

**Attack** reads Melee, Ranged and CMB as headline numbers, and under them a table of
all six slots the sheet keeps — each of the three plus its **alternate**, which is the
same attack with a different ability in it: Dex for a finessed blade, Wis for a monk's
fist. Each row shows its total and carries a **d20**. An alternate is folded into the
attack it belongs to and starts that way, so the table reads as three rows; the caret
on each says what is underneath it (*Show the alternate — Wis, +36*). An alternate is
not a second sum:
it is its own mode's total with one modifier swapped for the other, so it shares the
BAB, the misc bonus, the size modifier and the import reconciliation, and cannot drift
from the number above it. Its **Other** cell is a read-only box showing the attack
above it's, for the same reason — the offset it carries belongs to that attack, and
editing it in two places would be editing one number twice.

**Other** on an attack row is the import reconciliation made visible: what the source
workbook's own attack cell claimed, less what this sheet can work out from BAB and the
ability in the slot. A workbook that added a weapon's enhancement, a size bonus or a
talent through a formula the export could not carry leaves the difference here. It is
the same column the AC and save tables have, and for the same reason — left hidden it
is the only place those bonuses live, so an attack bonus nobody can account for could
be neither found nor corrected. A bonus this sheet forwards itself is *not* folded into
it: that one is written down, so it stays forwarded and shows in gold beside the field.
Every **Other** field — here, on the AC and save tables, and on the hit points — takes a
number or a formula, so a bonus that grows with the level is written as the rule it is
(`floor(level / 4)`) and keeps up; the field shows what it comes to, and the source on a
click.

**Speed** takes its bonus as a formula, because that is where class features land:
a monk's fast movement is `floor(level / 3) * 10`, and written that way it keeps up
with the level. The Final column is the model's and moves the moment either field
does; formula bonuses appear in the Formula audit like every other player formula.

Each rate also **answers to a name**, shown under the type it is typed into: *Land* is
`speed.land`, *Fly (average)* is `speed.fly`. A formula anywhere on the character reads
it, and a feature anywhere sends a bonus to it — `{speed.land += 10}` for the boots,
`{speed += 10}` for every speed the character has. What arrives is kept beside the
bonus that was typed in, gold under the total, never folded into the field. A rate with
no type has no name, and the row says so rather than coining one that would mean
something else the moment it was filled in. See
[Movement rates](formulas-and-trackers.md#movement-rates).

**Proficiencies** are lists rather than the workbook's three sentences, in the same
terms the weapon rows on Equipment carry: **familiarities** (simple, martial, exotic),
**handedness** (light, one-handed, two-handed — for the classes and traits that grant
"all light weapons"), the fighter **weapon groups**, and **specific weapons** typed in
one by one like languages — that last row folds away behind its caret, since a race's
list is written once and read after that, and folded it is the names in a sentence.
**Armor** is unarmored, light, medium and heavy; **shields**
are none, buckler, light, heavy and tower, where *None* is a statement — ticking it clears
the kinds and a kind clears it. A **Notes** field takes whatever the lists cannot say.
On import the sentences are read into the lists — *"all simple and double-chained kama,
katana…"* becomes the Simple chip and a weapon list, *"light and medium armor"* two
chips, *"shields (except tower shields)"* the three Shield Proficiency covers — and
what does not parse lands in Notes. A weapon on Equipment is read against these — by its
familiarity, handedness, groups, name, and **As**, the base weapon it is (*Bloodburst
Blade* as *katana*) — and shows **not proficient** in its heading when nothing covers it.
Two things sit above the lists: a weapon in the *Veil* group, or naming *[Enhanced]*, is
proficient by the Enhanced-veil rule (a veilweaver is always proficient with what a veil
creates), and the row's own **Proficient** field — Auto / Yes / No, with a *via* note for
Custom Training, a class feature, whatever the lists cannot say — overrides all of it. The
heading shows *proficient · veil* or *proficient · Custom Training* when the answer came
from one of those rather than the Overview. A weapon the character is not proficient with
takes **−4 to hit**, and its badge says *not proficient · −4*. Where the −4 is already
written in Misc, untick **−4 to hit** on the weapon's card; a row that was flagged before
the sheet applied the −4 itself opens with it unticked, so its total did not move. The
Armored Discipline prerequisite on Primordia reads the armor list.

**Race traits** have a table of their own under *Traits & drawbacks*, next to the
character traits — a race hands out anywhere from three to ten, so rows are added and
removed freely. The workbook's *"Darkvision: sees in the dark for 60 feet"* sentences
are split into name and effect on import.

---

## Wealth — the wallet in mana

The campaign's currency is mana, and the workbook's wallet block (Character Info, beside
the mythic path) is what the Overview's **Wealth** panel and its **Mana** stat in *At a
glance* read: the balance recorded after the last Oath of Offerings, whether the
character keeps the Oath and casts materially, when the last offering was made, the mana
earned a day and the mana earned in sessions since ("Sessions" on the sheet is that
sum, not a count), and the current balance. Both converters extract it
(`wealth`); a sheet with only the *Wallet* label, or none, starts an empty wallet.

What the next offering comes to is the most recent sheet's formula (Saburo's), with the
two switches the earlier one (Narockro's) had:

| | |
|---|---|
| OoO / day | Mana/Day ÷ 2 |
| owed under the Oath | days since the last offering × OoO/day + ⌊session mana ÷ 2⌋ — half of everything earned |
| owed for material casting | whole months since the last offering × 10 × the Spheres caster level — the drawback's "10 gp per caster level per month" in place of tracking each component |
| **Mana after** | current − (the parts whose switch is on) |

Days and months are counted the way `TODAY() − date` and `DATEDIF(…, "M")` count them,
so the figure moves with the calendar exactly as the sheet's does. Formulas can read
`mana.current`, `mana.expected` and `mana.after`.

The panel says only as much as the character owes. **On hand**, **Current mana** and
**Mana / day** are everyone's, and under them the two switches sit side by side; with
neither on, that is the whole panel. With either on it adds *Owed* and *After offering*
beside *On hand*, the date of the last offering (no later than today) with the baseline
kept after it, and a part for each switch that is on. The Oath's part holds OoO/day and
the session mana since; material casting's holds the Spheres caster level, what a month
costs and the day the next month is counted. Each part says what it owes and how that
was worked out: days × OoO/day plus half the session mana, or whole months × the cost
of a month.

The panel is also the hook for what comes later: a **ledger**. Every reward, spend and
offering is a dated line with a label and an amount, and the wallet moves with it — a
*session* line is session income, so under the oath half of it is owed at the next
offering, a *spend* comes off,
and × on a line undoes it. **Record** writes one by hand; `addWealthEntry()` on the model
is what a session-reward automation will call. **Make offering** pays what is owed
today: the balance after it becomes the new baseline, today the last offering, and the
session mana starts over — with the payment on the ledger.

> Narockro's older sheet halved the gains since the baseline instead of counting days;
> under the current rule his 52 days at 140 a day come to a much larger offering than
> the 340 his own cell showed. The baseline is still kept (and *gains since baseline*
> computed) so that reading is one line away if the table wants it back.

---

## Hit points

```
maximum = hit dice + ability × level + favoured class + Toughness × level
        + mythic + misc + Other
```

**The maximum is a read-out, and every part under it is live.** It used to be a box that
took a number *pinned over* the total, and pinning is the wrong shape for a figure with
five editable parts beneath it: an imported sheet whose classes cannot reach its own
total was pinned from the moment it landed, which is every rolled-HP character — and
from then on raising Toughness moved nothing, and nothing on the panel said why.

What the parts cannot reach lives in **Other** instead, the same field the armour class
and the saves have carried all along: rolled dice rather than maximums, a bonus a formula
added that the export could not carry, a number the GM handed over. It keeps the imported
figure exactly — which is what the pin was for — and leaves everything else working: a
character who rolled 42 under still gains a die's worth at the next level, and still
gains 12 from a point of Toughness at 12th. Nothing extra is stored; the offset is
recovered on load as `savedTotal − base`, exactly as the others are, and a document
written while the total was pinned reads back at the same maximum with its parts alive
again.

The hit point meter carries three things on one track, because at the table they are
one question — *how much is left?*

**Temporary hit points are extra track**, not a fuller bar: they sit past the maximum,
hatched, so the bar can read over full without lying about what the maximum is. Damage
still spends them first, and they show as `+N` beside the current / max reading.

**Nonlethal is a marker**, not a subtraction. It is struck across the top of the fill
and eats downwards: when the marked stretch reaches the bottom, nonlethal has caught up
with what is left and the character is unconscious — which is exactly the rule, drawn.

**Below zero the bar has nothing to fill**, so the track itself carries the warning: it
goes red and glows, scaled by how far past zero the character is, reaching full at the
threshold where they die. One point under zero looks nothing like one point from death.

```
death threshold = −(Con + death threshold bonus)
```

Death at negative Constitution is the rule, and at negative twice it for a mythic
character (Hard to Kill, from the 1st tier, applied for you); the **death threshold +**
field is the room some characters buy past that — Death's Door, a GM's ruling. It is a bonus
rather than an absolute, so the threshold still moves when Con does, including a
temporary Con from a rage or a potion. The panel states where death is, and how many
points away it is while dying.

The field takes a **formula** as readily as a number (`con.mod`, `floor(level / 2)`), and
is a **destination**, so the feature that grants the room can say so where the feature is
written: `{hp.deathBonus += 4}`. So are `hp.temp` and `hp.total`, and the three typed
parts of the maximum — **favoured class HP**, **Toughness / level** and **Misc** — take
formulas too, because each of them is a rule oftener than it is a figure.

**Temporary hit points a rule grants** are a pool of their own beside the box. The box
goes on saying what was typed in it — the same reason a skill's Misc column is never
folded into — and the `+N` next to it is what a `{hp.temp += …}` is currently worth.
Damage spends the box first and then the granted pool, so a character with nothing
forwarded behaves exactly as before; a rest refills both. They do not stack, so the
**+ Temp** button on the session dashboard keeps the better of what you have and what
you are given, and says which it took.

### Combat Maneuver Defense

```
CMD = 10 + BAB + Str + Dex + the special size modifier
    + the AC bonuses CMD is allowed + every AC penalty there is + Misc CMD
```

The rule names the bonus types that reach CMD and it is a closed list — circumstance,
deflection, dodge, insight, luck, morale, profane and sacred — so armour, shields,
natural armour and enhancement do not, and neither does an untyped bonus. A **penalty**
is a different sentence: *"any penalties to a creature's AC also apply to its CMD"*, so
one reaches CMD whatever column it was typed in, Misc AC included. The special size
modifier is the AC one the other way round: Large is −1 to AC and +1 to CMD.

### Damage reduction, resistances and immunities

The five boxes under the armour class — **spell resistance**, **DR**, **resistance**,
**vulnerability** and **immunities** — are free text, because that is how a stat block
writes them, and each is parsed into the parts it is already made of. `5/magic` is
`dr.magic`, and DR nothing bypasses (`5/—` or `5/-`) is `dr.none`; `fire 10, cold 5` is `resistance.fire` and `resistance.cold`; `sleep,
paralysis` is `immune.sleep` and `immune.paralysis`. Every part is both a name a formula
can read and a destination a bonus can be sent to.

They read `{…}` like any prose, so `DR {= 5 + floor(level/2)}/magic` is a rule rather
than a number that goes stale, and whenever something has been forwarded at one the line
as it now stands shows in gold underneath, with every rule that moved it on the tooltip.
A bonus aimed at a part the box has not got **grants** it — which is what "energy
resistance (fire) 10" does — and `{immune.fire += 1}` grants an immunity by name, while
`-=` suppresses one that was typed in and leaves it on the line, struck through, because
it is still written on the character.

### Where a number came from

Every totalled figure — the armour classes, CMD, the three saves, the attacks,
initiative, hit points and both ability scores — carries its whole **working** on its
tooltip: each part in the order the sum takes them, what it is, and the total underneath.
So *"why is my AC 50"* is answered on the 50 rather than by going to find the panel each
part was typed in, and a Dexterity bonus the armour has capped says so where it is
capped. The parts are checked against the number they explain, so a working that does not
add up says what is unaccounted for rather than quietly disagreeing.

The number a sum starts from — the 10 under every AC, a save's base off the Classes table
— is drawn as a number, *Base 10*, and everything laid on it wears its sign.

When a ticked buff or condition has moved the number, the working carries that too, in
two halves. The heading is the number as it stands — the one the sheet is showing in green
or red — with the permanent total under it, and the parts above add up to that. Then
*Buffs and conditions ±N*, the net of the temporary half, heads one entry a source:
*Haste +1*, *Shaken −2 (every save)*, a counted condition with its count, a size step on
its own. What a source did through an ability rather than straight at the number — a
Dexterity buff reaching the AC as a larger modifier, blindness taking the modifier away —
is a line under that source's own, *through Dex*, and is not broken down any further. The
entries add up to the net, and a net of 0 — two things ticked that cancel — is shown in
blue rather than left out, so it reads as evenly matched and not as nothing.

A companion's numbers carry the same working: the strip on its tab, its ability totals,
the defence lines and the save totals each open on their parts — the table's natural
armour, the base form's own, what was forwarded at it — and the *level* badge says where
the level came from and what the master-level penalty took off.

---

## The Stats tab

Ability scores are not typed in — they are **built**, the same way the Google Sheet
builds them. The Overview shows the resulting scores read-only; the Stats tab is where
they are constructed.

```
enhancement = min(6, abp + gear)          <- ABP and gear stack, capped at +6
total       = pointBuy + race + enhancement + attunement + inherent
            + array + level4 + mythic + size + untyped
tempTotal   = total + alchemical + circumstance + morale
            + tempEnhancement + tempSize
```

**Permanent bonuses** — point buy, race, enhancement (ABP + gear), attunement,
inherent, array, Level/4, mythic, size, untyped.

**Temporary bonuses** — alchemical, circumstance, morale, enhancement, size. These
feed the Temp Score that every derived stat reads; the permanent Total is untouched.

**+ Bonus type** adds a column to either table for a bonus type it does not have, such
as sacred, profane or insight, or a name of your own. Each ability gets a cell, which
takes a number or a formula that reads `level` or `mythic.tier`. Bonuses of the same
type do not stack: two sacred columns count once, at the larger, and an added
enhancement column joins ABP and gear. A forwarded bonus of the column's type, such as
`{str.sacred += 2}`, shows in that column. The picker in the column's header renames
it, and its × removes it with its cells.

The two tables sit side by side wherever the sheet is at least ~1385 px wide — a 1080p
screen — and stack below that. **Inherent** is no longer handed out by the server, so
the column is hidden unless the character actually has one; the button in the panel
header shows or hides it either way, remembered per character.

### Point buy

Costs come from the sheet's own table (`dataSheet!K21:L33`):

| Score | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Cost | −4 | −2 | −1 | 0 | 1 | 2 | 3 | 5 | 7 | 10 | 13 | 17 |

The total spend is calculated live and shown against the budget (30, or what the
character's campaign rules set), turning red if you go over. All five characters import at exactly 30/30.

### The +6 enhancement cap

ABP and gear are not two bonuses — they are both *enhancement*, which is why they stack
with each other and then stop at a combined **+6**. The table says so: they share one
banded **Enhancement (max +6)** group, closed by a **Used** column holding what the pair
actually contributes. Anything past the cap is wasted — Narockro's Charisma has ABP 4
plus gear 4, of which only 6 counts, which is exactly why her Charisma totals 30 rather
than 32. Over-cap abilities are called out in red, in the Used column and underneath.

### Save & AC bonuses

The sheet's Stats tab breaks both down by bonus type — one column per type with a Total
beside them — and that breakdown is the only place a flat save or AC bonus is written.
It is here too, as two tables under the ability build:

```
Saves   Total  ABP (Resist)  Resist.  Template  Alch.  Circum.  Compet.  Enhan.
        Insight  Luck  Trait  Morale  Profane  Racial  Sacred  Untyped  Sheet
AC      Total  ABP Deflect  Deflect.  ABP Nat  E. Nat  Natural  Enhan.  Dodge
        Circ.  Insight  Luck  Morale  Sacred  Profane  Untyped  Size  Template  Sheet
```

**Every cell takes a number or a formula**, in the same sandbox as the trackers, so a
conditional bonus can be written as the rule it actually is. Force Redirection Technique
— Strength in place of Dexterity, up to 3 + half BAB — is
`min(str.mod - dex.mod, 3 + floor(bab / 2))`, and it keeps up when BAB moves where a
typed-in number would quietly go stale. Formulas read abilities, level, BAB and any name
defined in prose, resolve in place (click to see the source), flag unknown names in red,
contribute 0 rather than breaking the sheet when broken, and appear in the Formula Audit.

**The type decides which defence it reaches.** Natural-armour and enhancement bonuses do
not count against touch attacks — the sheet's own "AC No Nat" row — and dodge is lost
while flat-footed. So one set of AC bonuses drives AC, touch and flat-footed together
instead of three numbers being nudged separately.

**ABP is read, not typed.** The three Automatic Bonus Progression columns — resistance
on the saves, deflection and toughening (natural armour) on AC — follow the character's
level along the progression's own ladder from the workbook's `dataSheet` (resistance +1
at 3rd, +2 at 8th, +3 at 10th, +4 at 13th, +5 at 14th; deflection +1 at 5th, +2 at 10th,
+3 at 16th, +4 at 17th, +5 at 18th; toughening +1 at 8th, +2 at 13th, +3 at 16th, +4 at
17th, +5 at 18th). They show as yellow read-only cells, each grouped with the typed
bonus of the same kind beside it (*Resist.*, *Deflect.*, *E. Nat*), and the pair adds up
to at most +5 — unless the typed side is past +5 on its own, in which case it stands
alone, the way a +6 item would. All five characters' imported ABP values sit exactly on
the ladder, so nothing moved. On the Overview, the flat-footed row's *Misc* is a
read-only mirror of the AC row's, since misc AC is armour-side and flat-footed keeps it.

The columns come in from the workbook's own defined names: `ABPFort`/`ABPRef`/`ABPWill`
and `ABPDef`/`ABPNat` seed the ABP columns (which the ladder then owns), and `FortBonuses`/`RefBonuses`/`WillBonuses`
and `ACStatsTotal` say what each row came to. Whatever the difference is lands in
**Sheet**, so the row still adds up to what the character sheet says while every part
stays visible and editable — and on a character built here it stays 0. Reconciliation
covers the remainder exactly as before, which is why every save and AC still imports to
the number the source sheet had.

> The full per-type split is in the workbook but not yet in the converter, so the columns
> between ABP and Sheet import as 0 and Sheet carries their sum. Narockro's Fortitude, for
> instance, is really ABP 3 + Resist 3 in the sheet and arrives here as ABP 3 + Sheet 2 —
> the same total, split coarsely. Teaching `convert.js`/`convert.py` to read
> `Stats!C11:Q14` and `Stats!C16:R17` would fill the rest in.

### Selectable progression picks

Four of the columns are **not typed in** — they are filled from pick selectors and
shown highlighted and read-only:

| Column | Picked at | Worth | Source |
|---|---|---|---|
| ABP | Mental Prowess 6/11/13/15/17/18/19/20, Physical 7/12/13/16/17/18/19/20 | +2 each | `Planner!AN7:AO21` |
| Array | four picks at 8, three at 12 and 16 | +2 each | `Planner!AP9:AS17` |
| Level/4 | levels 4 / 8 / 12 / 16 / 20 | +1 each | Planner `Level/4` |
| Mythic | even tiers 2 / 4 / 6 / 8 / 10 | +2 each | the mythic ladder |

Mental Prowess only offers Int/Wis/Cha and Physical Prowess only Str/Dex/Con, matching
the ABP rules.

The two prowess tracks advance on **different levels**, and the array grants four picks
at level 8 but only three at 12 and 16. Where a track or slot does not exist, the table
leaves the cell blank rather than showing a control that cannot be used — so every
dropdown on the Stats tab is a real, usable choice. Both shapes are identical across the
source sheets, and `tests/model.test.mjs` asserts the imported data never falls outside
them.

Level/4 and mythic are the same shape — one ability at each of five milestones — so they
share one panel, greyed independently: a level you have not reached and a tier you have
not reached are different things.

The **optional array** is not part of levelling. It is bought separately with Primordia
shards, and the panel says so above the picks.

**Levels 11 and 12 are not fresh choices.** The level 11 mental increase raises whatever
was picked at 6, and the level 12 physical increase raises the level 7 pick. They still
grant their own +2 — they just cannot point at a different ability. Those rows show the
inherited choice locked, labelled with where it came from, and changing the level 6 or 7
selector moves both increments at once.

Because the Planner holds a **full 20-level plan**, picks above the character's current
level are shown greyed and do not count yet. Level a character up and the banked
increases apply automatically. (This is why Nico, at 15, counts 3 of his 5 planned
Level/4 increases.)

> The Prowess and Array columns sit at different spreadsheet positions in different
> characters' Planners (AN/AO/AP for Angou and Nico, AL/AM/AN for the others), so the
> converter locates them by header text rather than column index.

### Attunement

A **single checkbox worth +2**, and **locked below level 20** — the boxes are disabled
and the model refuses the write, so it cannot be set indirectly either. Only Angou is
currently eligible.

### Verification

`tests/model.test.mjs` asserts that for all five characters, every one of the six
abilities rebuilds to the exact score in the source sheet, that point buy totals 30,
that the +6 cap engages where the sheet says it does, and that picks fold correctly
with the level filter applied.

---

## Classes (gestalt) & traits

The Classes table lives on the Overview, above the Defenses. **Levels** is a read-out
before it is a field: the number in the box is how many of the character's levels
feature that class in the Planner, which is what every other tab means by "class
level", and hovering it says so — *featured on 8 of 9 levels*. The name is matched
against the Planner's own spelling the way the casting blocks match it, so one
mistyped letter no longer answers "never" and quietly promotes the class to every
level. Type a number to pin it instead (for a sparse Planner), and clear the box to
hand it back. A class the Planner never names at all still runs all levels.

From that table the app derives, following gestalt rules (best progression among the
classes present each level):

- **Save bases** — good saves +2 once and +½/level, poor +⅓/level — written straight
  into the Saves panel.
- **Base attack bonus** — the best of the **BAB** column on each level, summed and
  floored once at the end, which is the workbook's own arithmetic: fifteen levels of ¾
  is 11, and ten of full plus one of ¾ is 10. It lands on the Attack panel, where an
  override can pin it.
- **HP/level** (best HD) and **skill ranks/level** (best class).

A character on one class track is not gestalt and is not told about it: the same
three numbers are shown without the best-of wording, and without the gestalt note.

Traits & drawbacks are structured slots: Traits 1–3 always; Drawback 1 unlocks
Trait 4, Drawback 2 unlocks Trait 5, and a Major Drawback buys a Drawback Feat —
locked slots grey out until their drawback is filled. Each row is slot, category,
**name** and effect. The workbook had two cells for those last three and every sheet
overloaded one: a trait was written *"Fate's Favored (+1 to any existing Luck
bonuses)"* with the name and the effect together, while a drawback's name went in the
category column — which is not a category, has never been shown, and so carried
*Pride* and *Overly Cautious* invisibly. The name is split out into its own column on
load, once, from whichever of the two was carrying it; a slot that reads as neither
keeps its text whole and starts with no name. Categories cover the standard
list (Campaign, Combat, Cosmic, Equipment, Faith, Family, Magic, Mount, Race,
Regional, Religion, Social) plus any the player adds (Akashic, Mythic, Psionic…).
Race traits sit beside them in their own list — see [The Overview](#the-overview).

---

## Granted feats

Some feats are not picked at a level — something hands them over — and those open the
**Feats** panel on Feats & Mythic, **source first and the feat second**, because that is
the order they are read in: you know what granted it and are answering with which feat
you took. The smaller feat groups are sections of the same panel, underneath.

| Source | Feat |
|---|---|
| Drawback | the feat a Major Drawback buys — the row appears only once one is taken |
| Specialty | mandatory, so always there |
| Oath 2, Attunement, … | source named per row |

**Gained at a level.** A feat in any group, a granted feat and a bonus talent can carry a
**From lvl**: the character level it is gained at. A Level Up slot's level is the slot's
own. Until the character is there the row is the plan, the way a Progression row past the
current level is: it is greyed, it meets no requirement and counts toward no sphere, and
the `{…}` bonuses in its notes wait. A blank From lvl means from the start. Alternate
Training picks wait for their level the same way.

The workbooks scattered these. The Drawback column ran `[feat, "Specialty", feat]` —
a header row masquerading as a feat, with each entry's source only implied by its
position — while Oaths and Attunement were columns of their own. The import folds all
of them into this one list and drops the header row, so Nico's reads *Drawback:
Harrowed Capability* and *Specialty: Genius Vigilante* rather than three feats, one of
which is the word "Specialty". Level Up, Class and Other/Flex stay as they were: those
are feats you chose.

---

## Skills

Total ranks follow the sheet's real formula:

```
totalRanks = min(level, bought + (specialty + gear + other) × level + sphereRanks)
```

**Specialty skills** are three picks — one Knowledge/Lore, one background skill
(Unchained list), one free — each granting full ranks; they're seeded from the
imported Specialty flags and marked ★. **Gear** (headband et al) and **Other**
(class features, templates) are per-skill checkboxes worth full ranks. **Spheres**
is computed from training. All five characters' imported ranks and totals reproduce
exactly.

**Class** sits beside Ranks, where its +3 is decided — a class skill is worth nothing
until the skill has a rank in it. **Trained only** sits at the far end, before the
notes: the workbook's Requires Training column, which the sheet carries per skill and
a d20 reads before it rolls. It is a checkbox like the others, so a skill you add
yourself can be marked. It does not change the total — a trained-only skill with no
ranks still sums the way the workbook sums it; what it changes is the roll, which says
so rather than being quietly wrong.

**Rolling one.** The **d20** beside each Total copies that check for Roll20 — see
[Rolling it at the table](#rolling-it-at-the-table). A skill with a situational note
carries it along, and a trained-only skill with no ranks says so.

**Hiding a skill.** The list is the template's, in the template's order: rows are not
reordered or deleted. The eye at the end of each row hides a skill instead; hidden skills
come back under **Show all**, dimmed with the eye closed, to be reopened. On a character
with no ranks anywhere the unused-skill filter is off, so a new sheet shows the whole
list.

### Variants

A skill is one name, variant included — there is no separate Spec. column, just
**Craft ( Weapons and Armor )** with the parentheses drawn around the part you fill in.

Most skills are one fixed thing, and their names are labels rather than fields: the
Pathfinder list is what it is, and a row imported from the sheet is not something to
rename. **Artistry**, **Craft**, **Lore** and **Profession** are open slots the
character names themselves, and **Perform** is open to nine categories and no others:

| | |
|---|---|
| Act | comedy, drama, pantomime |
| Comedy | buffoonery, limericks, joke-telling |
| Dance | ballet, waltz, jig |
| Keyboard instruments | harpsichord, piano, pipe organ |
| Oratory | epic, ode, storytelling |
| Percussion instruments | bells, chimes, drums, gong |
| String instruments | fiddle, harp, lute, mandolin |
| Wind instruments | flute, pan pipes, recorder, trumpet |
| Sing | ballad, chant, melody |

Only those slots are editable — Artistry, Craft, Lore and Profession as text, Perform
as a dropdown of the nine — and they are highlighted, dashed while empty and filled
once named. Every other skill is just its name.

Whatever is typed is stored as the variant alone and displayed as `Skill (variant)`,
so **Craft (Weapons and Armor)** and **Weapons and Armor** both land the same way —
the skill's own name, a `:` or `-` separator and wrapping parentheses all come off,
while inner parentheses (*Bows (composite) and Arrows*) and words that merely start
the same (*Craftsmanship*) are left alone. Changing a skill or its variant carries its
specialty pick along, so a ★ never detaches from the row it was granted to. The sheets
abbreviate a couple of the Perform categories — Narockro's `String` for *String
instruments* — and those import as the real category; anything vaguer is kept as written
and marked `… *` rather than guessed at.

**Add skill** is the exception that names itself: a row the player adds has no name
yet, so that one is a field. It is also how a further Craft or a new Lore gets made —
name it `Craft` and the variant slot appears — and how anything the sheet never had
gets onto the character.

**Bought ranks accept formulas**: an integer, or a level-derived expression like
`level` or `floor(level - 2)`, evaluated in the same sandbox as trackers (rank
formulas may only read `level`) and shown in the Formula Audit for GMs.

**Misc bonuses accept formulas too** — an integer (negatives fine), an ability
modifier (`int.mod`), arithmetic (`floor(level/2)`), or a value defined in prose
(`skill_familiarity`, for the vigilante social talent written as
`{skill_familiarity = 4 + floor(level/5)}` in a class feature). Formulas follow their
inputs live, flag unknown names in red, and appear in the Formula Audit. Misc formulas
may read abilities, level and inline names but not other skills' totals — and inline
names may not read skills — so no cycle can form between the two.

**A bonus can also arrive from somewhere else.** A feature that grants the same bonus to
several skills is one rule, and it is written once, in the feature that grants it:
`Mythic Social Grace {skill.bluff, skill.diplomacy += mythic.tier}`. The amount shows in
gold beside the Misc column of every skill it lands on, and hovering it names the sentence
that sent it. Misc goes on saying what *you* typed. See
[Forwarded bonuses](formulas-and-trackers.md#forwarded-bonuses--a-rule-written-once).

Both cells show the **resolved value in place** rather than the source text with the
answer parked beside it: the column reads as numbers, and clicking or tabbing into a
cell swaps the source in without moving anything. The same field is used for crafting
amounts and a weapon's Dice, so `{kinetic.fist}` reads as **4d8** until you edit it.
A formula that does not resolve keeps its source showing, in red.

**Rank budget**: available points = (best class ranks/level + Int bonus/level +
bonus points/level) × level, checked against the ranks bought — a red error when
over-assigned, a note when points are unspent. The Int and bonus metrics are the
sheet's own rows under the skills table (no longer imported as skills). Angou:
8/level × 20 = 160 available, 140 spent, 20 left — matching his sheet's own tally.

---

## Character colour

The Details panel carries a **character colour** — the sixteen swatches, a hex box and
the system colour picker, or blank for the theme's own gold. It is applied as the
sheet's accent, which is the one colour everything unstyled already reads: panel
headings, tracker pips, the underline on a computed value, the edge that marks a field
as accepting formulas. So one choice colours the character throughout, and a tracker
with no colour of its own is drawn in it.

**Where it is read, it is made readable.** A colour is picked for what it looks like,
not for what it measures, and the sheet then sets body text in it — so a pale yellow on
the light theme would be a preference that costs you the sheet. The hue is kept and its
lightness is spent: taken towards ink on a pale background or towards paper on a dark
one, in small steps, stopping at the first that clears 4.5:1. Most picks are already
past that and come back untouched, the correction flips direction when you switch
themes, and it applies only where the colour is *read* — swatches, borders, tracker
fills and the wash behind a computed value all keep the hue exactly as chosen. The same
goes for a tab's colour: the label is corrected, the edge is not.

**Right-click a character in the roster** to open the same picker at the pointer — a
character that is not the open one is opened first, since the colour is that character's
own. The roster row wears the colour too, tinted the way a coloured tab is.

It is stored as `identity.color` and travels with the character's JSON. Embedders can
still override it per instance with `--cs-accent`, since the character's own colour is
set on the element rather than in the stylesheet.

---

## Ability colours

The six abilities keep the colours the workbook gave them — Str red, Dex green, Con
tan, Int yellow, Wis mauve, Cha blue — and two things wear them.

An **ability's name** is a chip in its own colour: the rows of the Ability scores
panel, the Ability checks card, and the ability column of every build table on Stats
and of a companion's scores.

A **dropdown that picks an ability** wears the colour of the ability it picked, and
changes colour when the pick changes. That is every one of them — the two stat slots
on armor class, each saving throw and each attack mode, a skill's key ability, a
weapon's damage ability, the casting and manifesting stats, a suit in the deck, an
ABP or level-4 or mythic pick, a companion's attack ability. A dropdown is treated as
an ability picker when its choices *are* abilities, so a slot added later is coloured
the day it lands rather than the day someone remembers to tag it.

A **weapon's Base** is coloured too, though its choices are attack modes rather than
abilities: *Alt Melee* wears the colour of whatever ability that mode is keyed to on the
Overview. It is the one place the two can disagree and the disagreement is the point —
a finessed rapier reads *Alt Melee* in Dex green beside *Str* in red, which is exactly
what a finesse weapon is: attacking off one ability and damaging off the other. A mode
keyed to two abilities takes the primary, since two colours would be no colour at all;
a mode with only its second slot filled takes that one, because it is still the only
ability that mode runs on.

Nothing here is a setting: the colours are fixed so that the same red always means
Strength. They are the workbook's own cell fills, worn thin over the dark theme and
washed over the light one, with the word inked dark enough to read on either.
Embedders can repaint them per instance with `--ab-str` and its five siblings; see
*[Embedding](embedding.md)*.
