# Equipment, item crafting, mythic, progression, templates

_Part of the [Pathfinder Character Sheet Program](../README.md) docs. The gear list and what it feeds, the Item Crafting calculator, mythic tiers and paths, the Progression tab (column rule groups, schedules, owed slots), and templates._

---

## Equipment

The worksheet's four systems, separated and computed:

- **Weapons** — the workbook's six weapon blocks as editable cards. Attack = base
  mode total (Melee/Alt Melee/Ranged/…) + enhancement + misc + adjustment; damage =
  dice + floor(ability × multiplier) + misc + enhancement, with crit, groups, size,
  handedness, special properties and the rest. Imports reproduce the cached attack
  rolls (Angou's unarmed 40 = 34+5+1, damage 12d8+26), and the 🥊 toggle links a
  weapon's dice to [Unarmed strike](#unarmed-strike) live. Where the workbook noted
  a different total (e.g. Impact-sized dice), a hint shows it. The **Adj.** field is
  the import reconciliation offset (sheet attack − computed), doubling as a manual
  catch-all. Size/groups/handedness/familiarity/crit-mult are dropdowns; the ability
  multiplier is free (×3 and beyond allowed).

  **A card folds.** The chevron beside the name collapses the weapon to its header —
  name, handle, attack, damage, proficiency — which is everything a weapon you are not
  editing has to say, and the state is kept per weapon on the character. A collapsed
  card's fields leave the tab order with it.

  **The handle** sits in that header next to the name, prefixed `weapon.` so it reads as
  the thing you would type: it is what a rule elsewhere on the sheet aims at this weapon
  by — `{weapon.chefs_knife.damage += 2}`. It defaults to the weapon's name cut at the
  first bracket or ampersand, which is where a name written for the table stops and its
  bookkeeping begins; write your own and it wins, clear it and the default comes back.
  See [Forwarded bonuses](formulas-and-trackers.md#forwarded-bonuses--a-rule-written-once).

  **Damage/to-hit tokens**: write `{{…}}` in special properties to add to hit and
  `[[…]]` to add damage — dice, sandbox formulas, or both (`[[2d6 + con.mod]]`,
  `{{2}}`, `{{1d4}}`). A `{name}` you defined in prose works inside one too
  (`[[{deathgrip.dmg} Mult]]`, `{{ {deathgrip.dmg} }}`, `[[2d6 + {bonus}]]`), as does
  the Bonus Crit Damage column, the Misc dmg column and the Dice field: the name's
  **value is put into the text** before it is read, so a name holding dice text
  (`{kinetic.fist}` → `4d8`) arrives as dice and a name holding a number arrives as a
  number. A name that does not resolve is reported on the row and contributes nothing.

  **When it applies, and whether it multiplies.** Two keywords, which between them
  cover every way an ability is written. This is the part worth knowing, because the
  wrong one is silently wrong rather than visibly broken:

  | written | every hit | on a confirmed crit | for |
  |---|---|---|---|
  | `[[6]]` | yes | added **once**, unmultiplied | the usual rider — flaming, sneak attack, anything the rules say is not multiplied |
  | `[[6 Crit]]` | no | added and **multiplied** | damage that only happens on a crit |
  | `[[6 Mult]]` | yes | **multiplied** with the weapon | damage with no "not multiplied" caveat on it, which behaves like the weapon's own |
  | `{{4}}` | yes | also on the confirmation roll | an attack bonus |
  | `{{4 Crit}}` | no | confirmation roll only | a bonus to confirm, only |

  A player **never writes the same thing twice** — untagged already covers both the
  normal roll and the crit, and `Crit` means *only* on a crit rather than *also* on one.
  `Mult` is a damage keyword; attack rolls are not multiplied, so it does nothing on a
  `{{…}}`. The **Misc dmg** column is the same rule as `[[… Mult]]` — flat damage that
  multiplies — and it takes a formula (`floor(level / 4) + 1`) as well as a number, so
  an ability written as a rule does not go stale. The **Bonus Crit Damage** column is
  crit-only and unmultiplied (burst dice).

  The card shows the full working, and every term of the crit line is printed in the
  order it is worked out, so the string adds up to the average beside it:

  ```
  atk +40 · dmg 12d8+26        avg 80
  {{…}} +2 to hit · [[…]] 2d6+13 damage, added once on a crit
  atk +42 · dmg 12d8+2d6+39    avg 100    crit (12d8+26)×4+2d6+13   avg 340
  ```

  Dice combine properly across sizes (12d8+2d6+…), averages use X×(Y+1)/2 per term,
  bad tokens are flagged on the card and excluded from totals, and every token
  appears in the GM's Formula Audit.

  Average crit = (base + `Mult` tokens) × mult + riders + `Crit` tokens × mult +
  burst, which is exactly what the crit line prints, term by term:
  `crit (12d8+26)×4+2d6+2d8×4 confirm +44 · avg 363`. A base of more than one part
  is bracketed so the × cannot look as though it binds to the last bit of it. Every
  weapon shows its crit average beside the normal one, even without tokens.

  The **d20** on a weapon's head copies the whole attack for Roll20 — every
  iterative, the damage, the confirmation roll and the critical damage, with the
  threat range as `cs>` on the die so it is highlighted rather than spotted. The
  four pools divide there exactly as they do above: base and `Mult` multiplied,
  riders once, `Crit` multiplied, burst once — so the copied `48d8+104` is the
  same arithmetic as the printed average. See
  [Rolling it at the table](using-the-sheet.md#rolling-it-at-the-table).
- **Armor & shields** — worn pieces (the "On" checkbox) feed AC, cap the AC stat at
  the lowest Max Dex — the sheet's `MIN(MaxDex, stat)` rule, which is why Bryva's
  Str-based AC doesn't move with Str while her breastplate is on — and apply their
  armor check penalty to flagged skills. Multiple shields supported (Bryva's Cutting
  Board and Wok); extra ones start stowed. Each piece has an **Enh.** column beside its
  AC: a +1 breastplate is AC 6, Enh. 1, and the two add into the one armour (or shield)
  bonus that `ac.armor` and `ac.shield` read.
- **Slotted gear**, **Cybertech**, and **Tech augments** — the 14 standard magic item
  slots, plus separate collapsible sections for cybertech slots (Brain, Head, Eyes, Ears,
  Body, Arm 1, Arm 2, Legs) and tech sphere augment slots (Brain, Eyes, Ears, Body, Arms,
  Legs) so they can be used alongside regular magic items. Cybertech and Tech augments
  start folded while empty, and any of the three tables can add or remove slots (for extra
  limbs, slotless cybertech, or combined augments). Cybertech rows include an **Imp.**
  formula box whose total is shown against the lower of Constitution and Intelligence.
  Each row has typed bonuses and freeform properties (as many columns of each as the table
  needs — the ± on the last header of each family adds or drops one across every row),
  plus an **Other items** list.
  A typed bonus is three cells: **amount, type, To**. The amount takes a formula
  (`floor(level / 4)`), the type is the stacking key, and To is where it goes — AC,
  a save, a skill, an ability score, anything a forwarded bonus can be aimed at. The To
  cell is a picker of plain names grouped the way the sheet is — Armour class, Saves,
  Attacks, Skills, Weapons, Spheres… — and the open card adds a box for one it does not
  list, such as `resistance.fire`. Filled in, the row *is*
  `{ac.total += 2 as deflection}` written on the item: the same resolver reads it,
  two deflection bonuses are the larger one, and the Formulas tab lists it as
  "gear 3, bonus 1". Leave To blank and the bonus is a note. Click the ▸ on a row to
  open the item out — the same cells at a legible size, and a description that grows
  with what you write.
- **Load & value** — weights per section, coins, a reconciling adjustment, total carried
  against the light, medium and heavy limits, and what the load does. Item weights flow
  into carry live. **Other items** have a quantity (weight and cost are per item), and
  an item's card says where it is carried: on you, inside a container among the Other
  items, or stored elsewhere. A container that is *weightless inside* (a bag of holding)
  carries its contents for nothing; its own weight still counts. The **coin purse**
  (pp, gp, sp, cp) weighs a pound per fifty coins.
- **Load penalties.** A medium load caps Dexterity to AC at +3 and has a −3 check penalty;
  a heavy load +1 and −6; both cut land speed (30 ft. to 20, 20 to 15). The worse of the
  load's and the armour's figures applies, never both, so the AC, the skills and the
  `ac.maxDex` / `ac.acp` formula names all follow. While medium or heavy armour is worn
  the speed you typed (which already carries the armour's cut) stands. **Apply load
  penalties** on the Overview's Carrying capacity panel turns them off; a sheet that was
  already past a light load when the penalties arrived opens with them off, so its totals
  did not move. **Carrying score** reads capacity from another ability score, for a feature
  that carries by Intelligence.

### Unarmed strike

Two ways a character comes by unarmed dice, and one number at the end of them that
the 🥊 on a weapon row reads. This sits on **Equipment** rather than on Martial
Spheres because it is a weapon: a monk with a class progression and no talents at all
has unarmed dice, and used to have nowhere to put them — the whole calculator lived
inside the Spheres of Might side, so a character without that side had no panel, no
dice, and a 🥊 that resolved to nothing.

**A class's own progression** is a **ladder**: rows of *from this class level, these
dice*, six of which is a monk. The highest rung at or below the level wins, rungs may
be typed in any order, and below the lowest there is no progression yet. It has to be
a ladder rather than a count of die steps because a printed table does not walk the
sheet's chain — the monk's own 2d8 → 2d10 skips 3d6, which no number of steps
reproduces. An empty ladder offers **+ monk ladder** to fill all six rungs at once,
as a worked example to type over rather than a rule.

The **class** is a dropdown of the character's own classes and the progression counts
*that class's* levels, for the same reason the Planner's rule groups do: "at 4th
level" on a class table is a statement about the class, and a gestalt build's other
side does not advance it. Named nothing, it counts character levels.

**Formula** is the escape hatch, and wins over the rungs when it is filled in — for a
table that is not a table, one scaling off two classes or off something the rungs
cannot say. It reads the same sandbox everything else does, with `unarmed.classLevel`
in scope, and returns dice text (`unarmed.classLevel >= 16 ? '2d8' : '1d8'`).

**One size larger with 3+ unarmed talents** is the clause most such classes carry, and
it is two fields rather than a constant: the threshold and how many sizes it grants,
because the number is the class's to name. It counts **unarmed-associated talents** —
the four unarmed spheres plus whatever Unorthodox Unarmed Training added to them —
which is a *narrower* count than the practitioner table's `effective talents`, and
deliberately so: Talented Knuckle and the Brawler's Vest buy dice on that table, they
are not talents a class threshold is counting. *Count extra as associated* says
otherwise for a table that reads the clause the other way. The panel shows the count,
the threshold, and which way the comparison went.

**Step and size increases belong to both progressions** — Enlarge Person does not care
which table the base die came off — so they sit under *Applies either way*, outside the
fold below, where a class-progression character can still reach them. Worth knowing on
an imported sheet: the five size increases Angou's workbook carries were how *it*
reached 12d8 off the practitioner table, and they still apply when the class ladder
takes over, which sends 2d10 up six sizes and clamps at 16d6. Zero them when the class
progression is meant to be the whole story.

**Nothing is thrown away.** Turning the class progression on leaves the practitioner
table computed, and if the progression cannot produce a die — no rung reached, a
formula that does not parse — the table is what the weapon falls back on, so the toggle
can never leave a weapon with no dice. A broken formula is named on the panel rather
than swallowed.

What it does do is **fold the practitioner table down to its subhead**, badged *not in
use* with its own reading (`Practitioner table — not in use — 12d8`), because once a
class table is what the character uses the sphere toggles are a reading to compare
against rather than controls to reach for. The ▸ opens it, and **that click is
remembered** — both ways round: unfold it and it stays unfolded, fold it while it is
live and it stays folded. Only a block nobody has clicked follows the default.

In formulas: `unarmed.dice` is whichever progression is live, `unarmed.talents` the
practitioner count, `unarmed.associated` the narrower one, `unarmed.classLevel` the
level the ladder is being read at.

---

## Item crafting

The workbook's Item Crafting tab was a small spreadsheet calculator — speed on the
left, cost in the middle, an item and its DC on the right, and two `&`-concatenated
cells at the bottom that produced the Discord posts. It is a calculator here too,
not a copy of its cells: three panels hold the crafter's standing setup and every
project is priced, dated and posted from them.

**Crafting speed.** A base rate per day plus the increases the crafter has earned,
each with a name and an on/off switch. A *flat* increase adds to the rate; a
*multiplier* stacks additively with the other multipliers, which is how the sheet's
own `MAX(1, COUNTIF(...) × 2)` counted Bryva's five crafting bonuses into ×10.
Time runs off the item's **base price** — `ceil(base price ÷ progress per day)`, what
the item is worth rather than what it cost to make, as both the sheet and Pathfinder's
own item-creation rules measure it. (A crafting-cost basis is offered for tables that
house-rule it the other way.)

**Crafting cost.** The base cost is a named preset — 50 / 33 / 25 % of base price,
and you can add your own. As on the sheet, those three mean a true half, third and
quarter, so a 200,000 item at a third costs 66,667 and not 66,000. Manufacturing cost
reductions are a named list and **compound** rather than add: 10 % and 20 % leave
0.9 × 0.8 = 72 % of the price. The panel shows the compounded factor and the final
value : craft ratio.

**The crafter.** Which Craft skill the check uses (with its live bonus from the Skills
tab), take 10 / take 20 / a rolled number, a misc bonus, the standing discount offered
to buyers, the DC each bypassed requirement adds, what the days count against, the
currency, and the name that signs a marketplace post.

**Projects.** As many as you like, each with its base price, an optional discount
override, a zero-profit toggle, a base item DC and a per-project check modifier. From
those it computes crafting cost, gross profit, sale price, net profit, days to
completion, the DC, and whether your check makes it:

```
base price 200,000 mana · cost 90,000 mana · gross 110,000 mana · sells for 90,000 mana
profit +0 mana · 20 day(s) 20 exact · DC 15 vs check +56  ✔ succeeds
base price 200,000 ÷ 10,000 / day · DC: Rush +5
```

**DCs carry their notes.** The sheet had a free-text *DC Notes* cell because it could
not add the modifiers up — Bryva's read `+5 Rush` beside an item DC of 10, and the
generated post said `+5 Rush10`. Those notes are now rows: a label and a value that
*moves* the DC. `+5 Rush` imports as a Rush adjustment worth +5, so her DC reads 15 and
the post explains itself as `**DC**: 15 (Rush +5)`. Bypassed requirements are their own
list, +5 each by default, and anything genuinely freeform stays freeform.

**Numbers may be formulas.** Speed increases, cost reductions, base prices and item
DCs accept a number *or* an expression in the same sandbox everything else uses — a
workshop bonus of `level * 100` follows the character, shows its current value beside
the field, and appears in the GM's Formula Audit like any other player formula.

**The Discord posts** are generated live in the workbook's own format, with a Copy
button:

```
**Crafting**: Ring of Flexibility
**Value**: 200000 mana
**Cost**: 90000 mana
**Profit**: 0 mana
**DC**: 15 (Rush +5)
**Check**: 56
**Time to Completion**: 20 (20) days
**Resources used:** 
**Notes/Description**: 
```

plus the marketplace post with the buyer, the price sold and what you have left.

> Bryva's tab also carried an Armiger customisation block beside the calculator
> (`M2:S9`) that is hers alone — a weapon name and the talents it grants, twice over.
> Those cells are not read into the model, but they are not dropped either: they are
> kept verbatim in a *From the source tab* grid at the bottom, and there is now
> somewhere to put them — [Customized weapons](sub-systems.md#martial-and-magic-spheres-training)
> on the Martial Spheres tab is that block modelled. On the other four sheets nothing
> is left over.

Everything above is verified against Bryva's filled-in sheet in `tests/model.test.mjs`:
10,000 mana of progress a day, a 0.45 value : craft ratio, a 90,000 cost on a 200,000
ring, 110,000 gross, a sale at cost, 20 days, and a take-10 check of 56.

---

## Mythic

- **Tier is automatic** from character level (8→1, 10→2, 12→3, 14→4, then one per
  level to 20→10 — the campaign's own Mythic-tab table), with a manual override for
  GM-granted tiers.
- **The ladder is ten tiers, one row each**, and a row's position *is* its tier: a
  mythic feat on the odd ones, a path power and the +2 ability increase on the even
  ones. So the sheet's column reads Feat 1, RP Power 1, Feat 2, RP Power 2 … and the
  table says so — **Grants** is a label, because what a tier hands over is not the
  player's choice; **Name** is what they took for it; and **Stat** appears on the
  even rows only, rather than five empty cells pretending otherwise. Tiers above the
  current one are greyed, the way the progression planner greys levels you have not
  reached. Each row also shows the level its tier arrives at.
- **The path ability and the granted feat each get a name and an effect**, on two
  ladders rather than one: *Mythic path abilities* (Tier, Level, Path, Ability, Effect,
  Stat) and, under it, *Mythic Feats* (Tier, Level, Grants, Name, Effect). Nine columns
  across a single table left both prose columns squeezed between seven known
  quantities; split, each Effect gets the width the row has to spare. Tier and Level
  head both, so a row is read across either ladder the same way.
  Both **Effect** columns are prose and read [inline formulas](formulas-and-trackers.md#inline-formulas-in-prose),
  so a path power worth `{= tier * 2}`, or one that forwards `{skill.bluff += 2}`,
  is written where the power is rather than copied to the field it lands on. A
  bonus written in a tier the character has not reached does not apply until they
  reach it — the same rule the progression planner follows.
- **The effects fold.** Even split in two, a tier row is mostly known quantities, so
  each Effect cell shows one line, cut off with an ellipsis, and the whole of it on
  the tooltip.
  Click one (or tab to it and press Enter) and it opens in place, pushing the rows
  below it down; click anywhere else, or press Escape, and it shuts again. One is
  open at a time, and which one is not saved with the character.
- **Bonus HP/tier** adds `bonus × tier` on top of the normal maximum (Champion/
  Guardian 5, Marshal/Trickster 4, Archmage/Hierophant 3). Imported at 0 so existing
  totals don't shift until the player sets it; the HP panel shows the split.
- **Mythic tradition** is a structured block: Drawback 1 is mandatory and unlocks
  Boon 1; Drawbacks 2 and 3 unlock Boons 2 and 3; the Quality carries both a bonus
  and a drawback; plus the Flowing Power toggle. Extracted from both template
  layouts and no longer polluting the abilities list.
- **Stat bonuses on even tiers** — +2 at tiers 2/4/6/8/10, driving the Stats table's
  Mythic column the same way ABP and the array do. They are **one set of picks shown
  in two places**: the ladder above and *Level/4 & mythic increases* on the Stats tab.
  Either place edits it. Seeded from the ability each RP Power row names, falling back
  to spreading the imported total where the sheet left that blank.

---

## Progression

A structured plan, not a cell dump: a **static level list 1–20** with a class-track
dropdown per track (choices come from the Overview's class table; "+ Class track"
adds a third for tristalt and beyond, and each track has a × to delete it), and
read-only **HP, ranks, Fort/Ref/Will per level** computed gestalt-style from the
classes chosen on that row (good ½, poor ⅓).

A track that runs one class the whole way is twenty identical dropdowns, so each
track header carries **Fill column…**: pick a class and it goes on every level of
that track at once. Individual rows can then be changed as usual.

**Class features live in collapsible groups below the table**, one per class named
in the progression, listing exactly the levels that class covers. Each group has its
own columns (add, rename inline, remove) — the imported sheets' feature text
migrates into the right group using the workbook's column blocks (Class 2's block
carried Wild Talent / Talent Level / Burn, so those land under Legendary Monk).
Feature text is keyed by **class name**, not track position, so deleting or
reshuffling tracks never loses it; a group whose class leaves the progression stays
visible, flagged "not in progression", and carries a **×** to delete it outright once
no track names it — the way to be rid of a class renamed or imported twice, asked
twice because History is the only way back. Everything that reads the progression —
spheres training, gestalt saves, the budget — updates live when a track changes.

Feature cells are **multi-line** (they grow as the text wraps, so a Monk 1 or
Kineticist 1 wall of features stays readable), and **column widths are draggable**
— grab the right edge of a column header. Widths persist per character and follow
a column through renames.

### Column rule groups

Classes rarely grant something every level, so a feature column carries **rule groups**
— each a name, a level rule and a colour, added with *+ level rule* under the column's
name. Levels a group grants get a writable cell tinted in that group's colour; the rest
are dimmed and read-only. A column with no rule behaves exactly as before, live at every
level, which is how all five imported sheets load.

A rule is a comma-separated list of terms, unioned **left to right**:

| Term | Means | Example |
|---|---|---|
| *(blank)* / `all` | every level | — |
| `odd` / `even` | odd or even levels | kineticist infusions `odd`, utility talents `even` |
| `N` | that level | `7` |
| `A-B` | an inclusive range | `5-10` |
| `+N` | every Nth level onwards, from the term before it | Kheshig veils `2, +4` → 2/6/10/14/18 |
| `-TERM` | subtract a term instead of adding it | `odd, -13` |

Because terms accumulate in order, a generated pattern stays **extensible**: `2, +4, 3`
is the Kheshig schedule plus a one-off veil at 3, and `1, 2, +2` is the fighter's bonus
feats (1st, then every even level). Order matters — a subtraction only removes what is
already there, so `2, +4, -2` drops the level-2 grant while `2, -2, +4` puts it back.

Terms count the **class's own levels**, because "every 4 levels thereafter" is a
statement about the class and not the character carrying it; the two diverge the moment
a gestalt track has a gap, and each row's level cell carries a tooltip naming both
("character level 5 — Legendary Monk level 2"). Prefix the rule with `char:` to count
character levels instead.

**What is written in a cell belongs to the class level too**, so giving a track a level
or taking one away carries the text with it: close the gap in a Kheshig that skips
character level 2 and the veil picked at Kheshig 6 moves from row 7 to row 6, still on
the level that grants it. Without that the grants move — they are computed — and the
text does not, so a column on `1, 2, +4` comes back one row out, its picks sitting
between the levels that grant them. Shorten a class past a level that had text and that
cell is **parked** rather than dropped: the group's heading counts what is waiting, and
each one returns the moment the class is that long again.

Anything that is not a list of terms is handed to the same sandboxed evaluator the
formula fields use, with `classLevel`, `charLevel` and `level` in scope — so
`classLevel % 3 == 1` works for shapes the syntax does not cover. A rule that parses
as neither is flagged red with the parser's own message and **grants every level**, so
a typo never hides a row. Likewise, text already sitting on a level no rule covers is
kept and outlined in amber rather than dropped.

### Several schedules in one column

A column takes as many rule groups as it needs, which is how a kineticist's single
Wild Talent column holds both of its tracks:

| Group | Rule | Lands on |
|---|---|---|
| Infusions | `odd, -5, -9, -13` | 1, 3, 7, 11, 15, 17, 19 |
| Utility | `even` | 2, 4, 6, 8, 10, 12, 14, 16, 18, 20 |

Each level is tinted in its group's colour and tagged with its name (the tag only
appears when two or more groups share the column — with one, the column heading already
says it). Colours default to a distinguishable sequence starting with the same green the
sphere-talent grid uses, and each is overridable with a swatch picker. A cell holding an
inline formula is tinted like any other — it shows its computed view rather than its
textarea, and both layers take the group's colour, values included, so one cell in a
coloured column never comes out plain.

A group reads as one thing written out, so typing the braced form `{Infusions, odd, -5,
-9, -13}` into either the name or the levels box fills both. Clearing both fields drops
the group; dropping the last one returns the column to unruled.

### Two groups on the same level

Schedules overlap. A Blacksmith's `{Smithing Insight, even, 1}` and `{Creation
Specialist, 1, 5, +5}` both land on class levels 1, 10 and 20 — and those levels grant
**two** things, so the cell holds **two fields, stacked**, each in its own colour, with
its own tag, its own placeholder and its own filled/owed state:

```
      FEATURE SELECTION
      ● Smithing Insight    even, 1
      ● Creation Specialist 1, 5, +5

  1   SMITHING INSIGHT
      Recipes: Entrees (2), Flavors (2), Side Dish (2)
      CREATION SPECIALIST
      Creation Specialist…              <- owed, dashed, blue

  2   SMITHING INSIGHT
      Vegetables

  3   — locked —
```

Each field counts toward the *to pick* totals on its own, so a level granting two things
you have not chosen is owed twice.

Storage follows the data rather than leading it: a level with one field holds a plain
string, exactly as every imported sheet does and as the whole grid did before this
existed. Only a level with two or more fields becomes `{group: text}`, and it collapses
back to a string as soon as only the owning group has anything. Text written before a
second group existed belongs to the **first group that grants** at that level — so
Bryva's level-1 recipes stay put, and the Creation Specialist slot beside them shows up
empty and owed, which is exactly the pick that was previously invisible.

Group names key that storage, so renaming a group carries its text along the way
renaming a column does. Removing a group **strands** its text rather than deleting it:
the field stays, struck through and read-only in amber, until you clear it yourself.

### Slots you still owe

A level that grants something you have not filled in is highlighted, and how loudly
depends on whether you have got there yet:

- **Reached and empty** — a 2px dashed outline in the group's colour, a bar down the
  cell's left edge, and the group's name as placeholder text. Counted on the column
  header and totalled on the group panel as *"3 to pick"*.
- **Not reached yet** — a dotted outline only, on an already-dimmed future row. It is
  the plan, not a chore, and it is not counted.

Whitespace does not count as filled in. Columns with no rule never nag: without a
schedule there is no notion of a slot.

Groups are stored per column name beside the text, so they survive a rename and are
deleted with the column, and name, rule and colour all round-trip through Export JSON;
a rule saved by the first version of this feature as a bare string loads as a single
unnamed group. Covered by `tests/model.test.mjs`, including all three schedules above,
the interleaved kineticist column, Bryva's overlapping Blacksmith groups and their
independent fields, the string↔map storage in both directions, group rename and
removal, the owed-slot counting, the class/character divergence and the round trip.

The groups **pack dynamically**: each takes only the width its columns need, so
narrow groups sit side by side while a wide one wraps onto its own row — driven by
the viewport, re-evaluated live as you drag a column wider or collapse a group
(collapsed groups shrink to a header chip and pack too). Narrow groups render
first to keep the packing tight.

### Aligned classes

Some prestige classes add their levels to a class the character had before them
("aligned class"). The aligned class gains those levels for its class features;
hit dice, BAB, saves and skill ranks stay with the prestige class.

A prestige class that advances only spellcasting or manifesting is not an aligned
class. Enter a formula in the casting class's **Caster level** box on Vancian, or its
**Manifester level** box on Psionics, such as
`class.wizard.level + class.mystic_theurge.level`. The slots, spells known and power
points follow that box. Both tabs say so under their heading. Leave the box blank for
an aligned class, whose levels already count.

The **Aligned classes** panel on Progression sets this up per prestige class
(it shows once the character has two classes):

- **Aligned classes**: one or more of the character's other classes.
- **Rows of aligned levels**, each with:
  - **Prestige levels**: the prestige class levels the row applies at, in the rule
    group syntax above. `2, +1` is 2nd level and every level after; `2, 5, 8, 10`
    lists them. Blank, or text that is not a rule, adds nothing.
  - **Classes**: how many different aligned classes gain a level at each of those
    levels (1 for most prestige classes).
  - **Which**: *Chosen* (the player picks) or *Lowest* (the classes with the
    fewest levels at that point).

A prestige class with "+1 level of the aligned class from 2nd level" is one row:
`2, +1`, 1, Chosen. Trinity Angel is three: `1, 4, 7`, 1, Lowest; `2, 5, 8, 10`, 2,
Chosen; `3, 6, 9`, 2, Lowest.

With as many gains as aligned classes, each class gets one. Otherwise each chosen
gain has a picker; a reached level with nothing picked is counted as *"N to
pick"*, and one row's pickers cannot name the same class twice. A Lowest row with
2 takes the lowest class, then the lowest of the rest. A tie goes to the first
tied class in the list until another is picked.

The Class level column counts every level the class has at that point: levels
taken on the Planner and aligned levels from any prestige class. Hovering or
tapping it shows the parts ("1 level taken, 4 from Legendary Samurai, 1 from
Kheshig"), and a block says when another prestige class also adds levels to its
classes. Within one character level, prestige classes are read in Classes table
order.

What changes:

- `classLevelCount` (caster and manifester level, `class.<name>.level`, companion
  levels) and the Spheres talent ladders count the aligned levels.
- The aligned class's feature group gets a row at each character level where it
  gains one, with its level number in the accent colour. Cells written there move
  with the level when the rules or picks change, as they do for Planner edits.
- The Planner rows, and so hit dice, BAB, saves and skill ranks, do not change.

One character level can give a class two levels: two rows applying at the same
prestige level, two prestige classes aligned to the same class, or a gestalt track
that also runs the aligned class. The second level's cells are stored under
`level + 0.1` (`12.1`). Stored on the prestige class's row as
`aligned: { classes, gains: [{ levels, count?, lowest? }], picks?, ties? }`, with
`picks` and `ties` holding a list per prestige level, written only once the panel
adds it. Covered by `tests/aligned.test.mjs`.

---

## Templates

A template is a list of **abilities**, each a name, a type (—, Ex, Su or Sp) and its
text, and each able to carry **sub-abilities** and **tables**. That is what the source
sheets actually contain: Bryva's Omni-Cooking has four blocks under it, two of which
are tables of ingredient ranks and creature types.

```
Omni-Cooking                                    Su
  Bryva can learn how to prepare spells by cutting them with her "kitchen tools"…
  ├ Omni-Cooking: Precise Preparation           Ex
  ├ Omni-Cooking: Ingredient Ranks              Ex
  │   Rank │ Description             │ Minimum Effective Spell DC
  │   E    │ Standard, run-of-the-mill. │ 15
  └ Omni-Cooking: Nose-To-Tail                  Ex
      Type    │ Ingredient 1 │ Ingredient 2 │ Additional Information
```

Sub-abilities are the sheet's own idea, written as `<parent>: <name>` in the column
under their parent, and that is how they are gathered — the longest matching parent
wins, so a group whose name starts with another group's still collects its own.

**A table is a real table**, not prose: named columns, rows you add, move and delete,
columns you add and delete, and cells that grow with their text and resolve `{…}`
inline formulas like any other prose field. Previously the import turned each table
into a feature named after its first heading and threw the remaining columns away —
Bryva's *Description* and *Minimum Effective Spell DC* columns were simply gone.

A table also has a **Move to…** picker naming every ability and sub-ability in the
template, because where a table is *drawn* is not always what it *means*: the
spell-school table is written in the right-hand column beside Temporal Haze and
belongs to Omni-Cooking's Ingredient Ranks. The import puts it where it was written
rather than guessing, and one dropdown moves it without retyping eighty cells.

### Merged cells

Cells merge by what is written in the cell that disappears:

| Type this | Means |
|---|---|
| `-----` | this cell belongs to the one on its **left** |
| `\|\|\|\|\|` | this cell belongs to the one **above** it |

`Meats │ ----- │ -----` is one cell three columns wide, and a `|||||` under a value
extends it down a row. The two combine, so a block is merged by filling its right-hand
column with `-----` and its lower rows with `|||||` — and column headers take `-----`
too. **Three or more** of the character counts, so the single `-` these sheets use for
"none" stays ordinary content.

Nothing about a merge is stored: the table stays a plain rectangular grid, one value
per cell, and the spans are worked out from it every time it is drawn. That is what
makes a merge survive adding a row, deleting a column and an export/import with no
bookkeeping to go stale — and what makes it visible in the JSON as the text you typed.

A merged cell is not drawn, so **Cells** on the table's header shows the grid exactly
as stored, markers and all, for splitting one again or adjusting it. A merge only
grows while it stays rectangular; a marker that cannot attach to anything — one in the
first column, or one left over from an L-shaped run — is drawn as the dashes it is,
which is how a mistyped merge says so.

> Merges are a thing you write here, not something imported: the workbook reader uses
> a sheet's merged ranges to size the grid and does not record them, and teaching both
> converters to carry them was not worth the duplication.

**Rearranging.** Grab an ability by its ⠿ handle and drop it among the others;
grab a sub-ability and drop it anywhere in its own group or in another one. What a
sub-ability cannot do is land at the top level — it hangs off the feature above it, so
dropping one on a group's head puts it *inside* that group rather than above it, and
there is no drop that promotes it. ↑ / ↓ do the same moves without a mouse and carry
on into the neighbouring ability rather than stopping at the ends of their group.

### Reading the workbook's tab

The Template tab is captured cell-for-cell by the converter and read once by the
model — the same treatment *Item crafting*, *Akashic*, *Maneuvers* and *Vancian* get,
and for the same reason: the grid is retired afterwards, so the structured block and
the copy it came from cannot drift apart. It also keeps that scan in one place rather
than in both converters.

The scan follows the template's own geometry rather than cell addresses. Every feature
slot carries a **`Type:` marker three columns right of the name**, so that is what
finds them — which is why Bryva's second column of features at L reads exactly like her
first at B, and why the six empty slots on an untouched template import as nothing at
all. Below a feature, further rows in its column are more description and a run of rows
using more than one column is a table, whose columns are the ones the block actually
uses (the school table spans L, N, Q and T because of the sheet's merged cells).

**What it cannot place, it keeps.** A table with no feature above it, a column the
template never had, a layout the scan does not recognise at all — none of it is
dropped. It lands in a **Temporary** group at the end of the template, marked in the
same dashed blue an owed feature slot uses, holding the cells verbatim as a table.
Nothing else treats it specially: rename it, retype it, drag it, give it
sub-abilities, or delete it once its contents have found homes. All five test
sheets import without needing one.

A character who has no template carries no Template tab. **⚙ → Template → Show**
turns one on for a character taking one up for the first time, and the empty tab
offers to start one.
