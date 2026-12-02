# Sub-systems: spheres, techniques, Akashic, Maneuvers, Vancian, Psionics, cards, cooking, companions

_Part of the [Pathfinder Character Sheet Program](../README.md) docs. The modelled sub-systems, each read once off its worksheet: Martial and Magic Spheres training, Guile Spheres, Primordia techniques (the panel, and the Technique List / AutoTechnique tabs), Akashic, Maneuvers and Vancian, Card casting, Auto-Cooking, and the three companions._

---

## Martial and Magic Spheres (training)

Two tabs, one subsystem: **Martial Spheres** holds the practitioner side — its classes,
tradition, customized weapons and the skill ranks talents grant — and
**Magic Spheres** holds the casting side, its tradition and the casting numbers. Most
characters play only one of them, and the pair that trains both ways sits at the head
of both (see *Blended classes* below). They are structured panels reproducing the
workbook's own Combat/Magic Training formulas (extracted from the `DUMMYFUNCTION`
strings in the export and verified against every cached value):

**Per class** (up to three per side, plus extended-page classes): pick the class
(from the Planner), its **type** (Low/Mid/High casting, Proficient/Adept/Expert
practitioner), its **Talents/level** rate — separately, for classes where the two
don't match (Bryva's Blacksmith casts as Mid but learns talents as a High Caster) —
and its ability scores. Each tab offers its own system's three rates: High/Mid/Low
Caster on the magic side, Expert/Adept/Proficient on the martial, Virtuoso/Journeyman/
Trained on the guile; a blended class offers the rates of the side its block lives on.
Rates: High Caster/Expert 1, Mid/Adept/Virtuoso 3/4, Low/Proficient/Journeyman 1/2,
Trained 1/4. A rate imported from a workbook that is not on the list is kept and marked
with a `*`.

**Talent slots per level** unlock exactly like the sheet's conditional formatting:
a level that grants a talent gets a green, writable name field and a sphere dropdown
(sphere lists from `dataSheet!G6:H31`); other levels are disabled. A Proficient class
unlocks even levels only. **Class levels (override)** covers sparse Planners that
list a class once instead of per-level. Each row also takes a **note** beside the
talent — both it and the talent read `{…}` formulas and grow to fit what is written,
so a talent whose effect scales can carry the number with it.

A talent an [extension pack's sphere catalogue](extensions.md#spheres) recognises grows a
small **✦** in the corner of its box; hovering it gives the whole entry — sphere and group,
tags, prerequisites, rules text — and the mark reads muted rather than gold when the talent
came from a named third-party source. Every sphere dropdown offers what the packs carry as
well, after the built-in names.

Typing one also **fills in the blanks beside it**: its sphere, and its rules text as the
row's note. Typing the *sphere itself* — a base pick — fills the row as the sphere and what
it opened (**Destruction Sphere (Destructive Blast)**), with the base abilities' full text
as the note. Only cells that are empty, so a ruling you wrote yourself is never overwritten —
and clearing one leaves it clear until you retype the talent. Nothing else about typing
changes: a talent is still whatever you write, and one no pack covers is simply unmarked and
fills nothing. The running talent
count is the level cell's tooltip rather than a column of its own.

**Bonus talents** — the ones a feat, an item or a template handed over rather than a
class ladder — are their own full-width group under each side's class blocks, with a
source and a note per row, and a **From lvl** for a talent gained later: until then it is
greyed, counts toward nothing, and its notes' bonuses wait.

**Blended classes** (Angou's Legendary Monk, Bryva's Blacksmith) train both ways off
one pool of talents. The workbook writes them as a block on each tab holding the same
talents twice, which read as two classes that had each learned everything; they are
paired on import and shown once, in a **Blended training** group whose sphere dropdown
offers both lists. Each half keeps its own type and ability score — Legendary Monk
advances as an Expert practitioner and a High caster — so caster level, practitioner
DC and the spell-point pool are unchanged; what changes is that each talent is now
counted once, on the side its **sphere** belongs to, instead of all twenty landing in
both sphere tables. Any class can be blended (or split again) from the Blended
checkbox on its class head. The **Blended training** group heads *both* sphere tabs
and is the same group on either — one set of rows, shown twice, so it can be read and
edited from whichever side you are working on.

**Customized weapons** — talents that arrive on several tracks at once, with one of them
live. Every other talent source here is a list that grows and they all add up; the
armiger's is not. She customizes three weapons, each of which learns its own talents, and
*may only benefit from the talents granted by one customized weapon at a time*. So it is
`sets` lists that each grow, and a switch saying which is in hand.

Two counting rules describe the whole thing, and they are in the panel head where the
class table's words were:

| | starts at | goes up at | reads |
|---|---|---|---|
| **Weapons** | 3 | `11, 19` | 3 weapons, a fourth at 11th, a fifth at 19th |
| **Talents each** | 1 | `3, +4` | one each, another at 3rd and every 4 levels after |

A third setting says **which spheres it may teach at all**: martial, magical, or both. A
customized weapon teaches its wielder to fight with it, so martial is the default and the
armiger's own is exactly that; the archetype that lets those weapons carry magic says so in
its own block (`"tracks": {"spheres": "both"}`), because that is a fact about the archetype
rather than about talent tracks in general. Nothing in the engine knows either name.

`gainsAt` is an ordinary level rule (the same syntax the Progression tab's feature columns
use), so `3, +4` is 3rd and every fourth level thereafter and the count at any level is the
start plus every step reached. Those two lines reproduce the armiger's table column for
column, 1st to 20th, and nothing about weapons is written into the engine: a class block in
a pack states them under `tracks` (see [Extensions](extensions.md)) and attaching copies
them onto the character, or they are typed straight into the head.

The weapons are laid out across rather than down, because choosing between them is the
whole point and because it is how the workbooks wrote it — two columns of a spare tab
headed *Weapon*. Each card takes a name, its talents with their spheres (from whichever
lists the track may teach), and a drawback. **Drawn / Stowed** is a radio, one per track.

Three different questions get asked of an armiger's spheres, and they get three different
answers:

- **What is live** — the class ladders, the bonus talents, the tradition, and whichever
  weapon is drawn. Drives the Sphere BAB/DC tables and the sphere badges, and changes the
  moment another weapon comes out.
- **What she owns in her own right** — the same, with no weapon at all. This is what a
  prerequisite reads and what the bonus skill ranks pay out on, because a customized weapon
  grants no skill retraining and its talents may not qualify for feats.
- **Everything the tracks have granted** — every weapon, drawn or stowed. Unarmed damage
  reads this one: a die progression is a constant, and the armiger "does not suddenly lose
  lingering benefits of these talents because they sheathed their knife and drew their
  sword".

**A sphere off the list is marked, not dropped.** Widening or narrowing the setting is one
dropdown, and a row already holding a sphere the track may no longer teach keeps it, marked
in the sheet's gold with the reason on it — it is nearly always an archetype nobody has
added yet, and throwing the row away would punish the player for the order they did things
in. Two different marks for two different questions: gold for a setting not made, red for a
rule broken.

**A talent needs its sphere's base**, on the same weapon or on the character. A row whose
sphere has neither is underlined in red and says why — the one rule that actually bites in
play. It is three-valued like every other requirement here: a row with nothing written in
it yet is unknown, not wrong, and is left alone.

**A drawback opens one more row on that weapon**, which is what a drawback on a
weapon-granted sphere is for; the tick beside it buys it off and spends the row again.

Rows are opened and folded shut, never emptied. Drop the level and the fifth row on every
weapon greys out with what was written still on it; a row or a weapon that closed with
nothing in it was never anything, and goes. The switch always lands on a weapon that
exists, and stays where it is whenever it can — opening a fourth weapon never changes what
is drawn.

> A workbook with nowhere to put this put it where it could: Bryva's has an *Armiger
> customization* block among her **casting** classes — no casting type, no talent rate, not
> one talent on its rows — and the weapons themselves on a spare corner of the Item
> Crafting tab. Read as written it is a caster who never cast anything, and it turned up in
> every list of her classes. An entirely empty training block whose name ends in
> *customization* is now read as what it is: the block goes and the class it names gets a
> track, waiting for its two rules.

**Traditions.** Martial: name + granted talents with spheres. Casting: a **Drawbacks**
list ("… x2" counts double) and a **Boons** list. Each boon costs 2 drawbacks, a drawback
feat taken as a boon included. The drawbacks left give spell points, or essence through
the Expanded Essence Pool boon, by the tradition table:

| Drawbacks | Spell points or essence |
| --- | --- |
| 1 | +1, +1 per 6 levels in casting classes |
| 2 | +1, +1 per 3 levels |
| 3 | +1 per odd level |
| 4 | +1, +1 per 1.5 levels (2, 3, 5, 6, …) |
| 5 | +1 per level |

- The drawbacks left are shown in two columns, **As spell points** and **As essence**,
  with how many go to each, the levels each reads and what each gives.
- The essence column's box is the drawbacks on Expanded Essence Pool, a number or a
  formula from 0 to 5. Blank is 0: the boon is not taken. Those drawbacks give essence by
  their row; the rest give spell points by theirs. Each reads its own row, so neither is
  a share of the other.
- Each column takes up to 5 drawbacks. Any more are held as *uninvested boons*, and the
  panel says how many.
- **Levels in casting classes** are the character levels at which the character has a
  casting class, each counted once however many gestalt sides have one.
- **Spell pools.** A gestalt character with a casting class on both sides has two spell
  pools, and each gets the tradition's spell points at its own levels, as the gestalt
  rules say ("twice the number of bonus spell points"). Essence is counted the same way
  (the campaign's ruling). The second pool's levels are the ones at which both sides
  have a casting class. Both columns' *Levels counted* show each pool, as `10 + 10`.
  With gestalt off, or with one casting side, there is one pool.
- **Advanced Magic Training** counts the other classes as casting classes. Their levels
  count for the spell points, and half of them (rounded down, minimum 1) for Expanded
  Essence Pool. With *Mythic AMT* all of them count for essence too (the campaign's
  ruling). Each gestalt side counts, so a Fighter // Barbarian with it has two pools: at
  20th level, five drawbacks on each column give 40 spell points, and 20 essence (40
  with Mythic AMT).
- A character with no casting class level yet, and no Advanced Magic Training, gets
  nothing from the tradition.
- The essence appears on the Akashic tab as the *Essence Boon*. A number or a formula
  typed there stands instead.

**A tradition per class.** With the *Tradition per class* campaign rule on (it starts
off), **Add tradition** under the first tradition adds another, with its own name,
drawbacks, boons and essence box, and a **Class** picker. As the gestalt rules allow with
the GM's permission, each extra tradition is for one casting class:

- Its drawbacks give spell points to that class's pool, at that class's levels. The
  first tradition covers the casting classes no extra one has, and only it reads
  Advanced Magic Training.
- An extra with no class picked, a class another tradition already has, or a class with
  no casting level yet gives nothing, and its panel says which.
- Every tradition's essence goes into the one essence pool.
- Casting numbers lists each tradition's spell points, and the total adds them.
- A drawback or boon on any tradition counts where the first tradition's would (Terrain
  Casting, deck feats, formulas in the text).
- With the rule turned off, the extra traditions are kept but not counted, and the first
  tradition's panel says how many.

A sheet saved while a blank box meant "up to 5 for a character who weaves veils" keeps
that split: on its first open, up to 5 is written into the box for a veilweaver, so its
numbers stay where they were. A sheet saved with the older split ("so many drawbacks as
spell points, the rest as essence") opens with the rest, up to 5, in the box. Both happen
once (the `tradition-essence-split` correction), and a box cleared after that is 0.

Every tradition cell reads
`{…}` too: *Expensive Locus ({locus = 22500} mana)* is a drawback and a number the
rest of the character can spend.

**Casting numbers**: global CL, DC (10 + CL/2 + best casting mod), MSB, MSD (MSB+11),
concentration (MSB + best casting mod), per-class SP (class levels), each with its bonus
field.

- **Caster level** adds up across classes, as BAB does: a High-Caster gives 1 a level, a
  Mid-Caster 3/4 and a Low-Caster 1/2. Without gestalt each class rounds down on its own
  and they are added; with gestalt the better class counts at each level and the sum
  rounds down once.
- **MSB** is the levels in spherecasting classes, each character level counted once.
- **Spell points**: each casting class gives its levels, and the best casting mod is added
  once per spell pool, not once per class. A multiclass caster has one pool; a gestalt
  caster has one per side that casts, counted as the tradition counts them.
- **Advanced Magic Training** treats the other classes on the Planner as Low-Casters for
  caster level, MSB and MSD, so every level counts for MSB. *Mythic AMT* makes them
  Mid-Casters for caster level only. With no level in a casting class, AMT's spell pool
  is the casting modifier, at least 1, and shows as its own line. The casting ability
  is picked under the AMT boxes, since no class names one.
The CL, DC, MSB, MSD and Bonus SP fields each take a number or a formula, and a formula
is listed on the Formulas tab.
Concentration carries a **d20** that copies the check for Roll20, as does each
prepared-casting class's own on the Vancian tab (see
[Rolling it at the table](using-the-sheet.md#rolling-it-at-the-table)).
Where a character's own workbook cached a different number (Nico/Narockro/Saburo's
sheets contain `#ERROR!`s and internally inconsistent caches), the app shows a red
"sheet: N" hint beside the computed value.

**Sphere BAB/CL/DC tables** per sphere with BAB+ (or CL+) and DC+ bonus fields — Alchemy
keys off Craft (alchemy) ranks and Beastmastery off Handle Animal/Ride, like the sheet.
Every sphere the catalogue knows is worked out; the table itself shows the character's —
any sphere with a talent in it from a class level, the tradition, a bonus talent, a
customized weapon or a technique, or with a bonus typed or forwarded into it — and the
rest fold under **All spheres**. The document stores a row only where a bonus was typed.
The Guile tab folds its catalogue the same way, with an **Add** on each sphere, since a
skill sphere's row is the choice of associated skill.
Each bonus field takes a number or a formula (`floor(level / 4)`), as do Rank+ and DC+
on the Guile tab; a formula shows what it comes to, its source on a click, and is listed
in the Formula Audit.

**Bonus skill ranks**: 5 ranks per talent in the associated sphere, capped at level,
toggleable per row, flowing straight into the Skills tab's Spheres column. Light Body
sets the Athletics-linked skills to full level, as the sheet does.

Each row says what it wants, and only pays out when the character has it — the sphere
itself for a *Base* row, the named package or talent for the rest:

| Skill | Sphere or talent |
|---|---|
| Acrobatics | Athletics (Leap package), Athletics (Run package) |
| Bluff | Fencing (Base) |
| Climb | Athletics (Climb package) |
| Craft (any) | Equipment (Craftsman talent) |
| Craft (alchemy) | Alchemy (Base) |
| Craft (mechanical) | Tech (Base) |
| Craft (traps) | Trap (Base) |
| Diplomacy | Leadership (Base), Warleader (Base) |
| Fly | Athletics (Fly package) |
| Handle Animal | Beastmastery (Handle Animal package) |
| Intimidate | Gladiator (Base) |
| Perception | Scout (Great Senses talent) |
| Ride | Beastmastery (Ride package) |
| Sense Motive | Fencing (Read Foe talent) |
| Sleight of Hand | Scoundrel (Base) |
| Stealth | Scout (Base) |
| Swim | Athletics (Swim package) |

Two sources are an either/or: Diplomacy comes from Leadership *or* Warleader.

Talents are read from everywhere they come from — the class ladders, the bonus
talents, the tradition, and the **Primordia technique**, which names most of what it
grants: Light Body's Wall Stunt at 3rd and Air Stunt at 5th are the rules' choice, not
the player's, so they count as named without anyone typing them. Names are matched
loosely, because they are written with their choices attached: *"Guardian Sphere
(Challenge package -4/+2)"* carries "Challenge" the same as a bare "Challenge" does.

The check is three-valued, because a talent the sheet cannot see is not the same as
one the character does not have:

- **met** — the talent is there. A row is also met when an unmade choice can only
  land on talents it accepts: Light Body's 1st level is *the Athletics sphere, taking
  (leap) or (run)*, and Acrobatics takes either, so it is satisfied whichever way that
  choice went — before anyone writes it down.
- **unmet** — the sphere is not there at all, or every talent in it is accounted for
  and the one asked for is not among them. The row does not appear.
- **unknown** — the sphere is there and still holds talents nobody has named, which is
  usually a technique's own picks from 7th level. The requirement is drawn with a
  dotted underline and the tick beside the row decides, which is what that column has
  always been. Naming those picks on the **Primordia** tab settles the row one way or
  the other: give Light Body's 7th-level pick the Swim package and Swim answers for
  itself; fill in every pick without one and Climb turns from *unknown* to a plain no.

Only the rows a character can reach are listed: the block is seventeen skills and a
character has two or three, and a row that can only ever read zero is not information.
A character with no such talent at all gets a sentence saying so instead of a table of
noughts.

**Unarmed damage** has moved to the Equipment tab — see
[Unarmed strike](equipment-and-progression.md#unarmed-strike). It is a weapon, the 🥊
on a weapon row is what reads it, and a monk with a class progression and no talents at
all has unarmed dice while having no martial side for the panel to have lived on. The
practitioner half of it is still Spheres of Might and still says so; what a talent in
Boxing or Open Hand is worth is described there.

---

## Guile Spheres (skill talents)

The third sphere tab, and the one that stops looking like the other two as soon as you
reach its numbers. **Spheres of Guile** trains *skill talents* in *skill spheres*, and a
skill sphere has no caster level and no practitioner level: every save DC, every range
and every scaling talent it owns is read off the operative's **ranks in that sphere's
associated skill**, and those ranks are bought by the talents she spent in it. So the
table at the bottom of this tab is the sphere table and the bonus-skill-ranks block at
once — in this system they are one fact seen twice — and the associated skill is a
dropdown rather than a lookup, because it is a choice the character made.

Nothing imports a guile side. None of the source workbooks has the tab, so the block is
conjured empty on load and grows only from what is typed; an untouched one stays empty
and off the tab bar, and the ⚙ manager shows it with the same *empty* / *in use* /
*marked* badges as every other modelled sub-system. Marking a class **Spheres of Guile**
on the Classes table lights it, exactly as Spheres of Power lights *Magic Spheres*.

**Skill expertise** is the class ladder, and it runs two tracks at once. A tier grants
unrestricted talents *in addition to* `[utility]` talents, on rungs that do not keep
step — so each level is one row with two halves, and a level can light neither, one, or
both. The three tiers are the book's:

| Tier | Any | `[utility]` |
|---|---|---|
| Virtuoso | ¾ a talent per level | one per 2 levels |
| Journeyman | ½ a talent per level | one per 2 levels, from 1st |
| Trained | ¼ a talent per level | one per 2 levels, from 1st |

which is why a 1st-level Trained operative has no free pick at all and one utility
talent, and a Virtuoso the reverse. All sixty printed rows are checked in the suite.
**Class levels (override)** covers a sparse Planner the same way the other two sides do,
and a class that trades its feat progression or its spellcasting for a tier (the two
conversion tables) is just one of these blocks.

**The sphere table** carries, per sphere: the **package** it was taken as (six spheres
are divided into them, and gaining the sphere grants one), the **associated skill** that
package was pointed at, the talents spent, the ranks those talents bought, the save DC
those ranks *are*, and the three ranges. The rules behind the columns:

- **Ranks** — 5 on taking the sphere and 5 per further talent spent in it, capped at Hit
  Dice, flowing into the Skills tab's *Spheres* column like the martial side's do.
- **DC** — `10 + half your ranks in the associated skill + your operative modifier`. It
  reads the skill's *total* ranks, not just the ones the sphere paid for: the rulebook
  asks for the operative's ranks, and a character who bought more of them has them.
- **Ranges** — close `25 ft. + 5 ft. per 2 ranks`, medium `100 ft. + 10 ft. per rank`,
  long `400 ft. + 40 ft. per rank`.
- **No skill chosen, no DC.** Not a DC worth zero ranks — the whole number is built on a
  skill the sphere has not been pointed at yet, and `10 + your modifier` would read as
  real. Vocation never has one at all: it is the one sphere with no base ability, no
  associated skill and no leverage, and its talents borrow whichever skill they name.

**Two spheres on one skill do not stack their ranks.** The sheet marks the rows, pays the
skill once, and grants the competence bonus the rule gives instead — half the character's
level, minimum +1, once for the overlap however many spheres piled onto it. One sphere is
shown paying and the rest read as sharing, with their earned-and-unpaid ranks struck
through, so the ranks arrive from somewhere visible rather than from nowhere. The bonus
appears again where it lands, in gold beside the Skills tab's *Spheres* column. This
crosses systems: the *Spheres Variants* rule extends it to a **combat** sphere already
filling the same skill, and takes precedence over that sphere's own half-BAB rule.

A skill named here that the Skills tab has no row for — a row renamed out from under it —
is marked red and kept rather than blanked. The name is still the answer to what the
sphere is associated with; it is the row that has gone missing.

**The operative** panel holds the one ability score the whole system leans on — Int, Wis
or Cha, chosen once for the character — and the two pools nothing else on the sheet has:

- **Skill leverage**, `1 + a third of your Hit Dice`, unlocked by every skill sphere but
  Vocation. It is not a daily pool by default: it refills on a full rest *and* a use at a
  time whenever the operative gets somewhere by being clever, which is a table judgement
  and not a number this sheet can work out — so the pool is sized here and spent on a
  tracker like any other resource that comes back mid-day. The daily-pool variant is a
  tick, and adds the book's suggested 2 for a four-encounter day.
- **Plans**, `1 + your [plan] talents without the [utility] tag`, with talents carrying
  both tags making a second pool spendable only on utility plans. That is a fact about
  the talents rather than about the character, so it is counted off the
  [sphere catalogue's](extensions.md#spheres) `[plan]` and `[utility]` tags where a pack
  carries them, and typed in where none does — the panel says which case it is in.

**Bonus skill talents** are the ones a feat, an archetype or an item handed over, with
two ticks the other sides have no need of. *`[u]`* marks a talent that had to be a
`[utility]` one, because retraining it has to replace it with another of the same kind.
*free* marks one a base sphere or a drawback granted — the rulebook is explicit that
those are not talents *spent*, so they buy no skill ranks, and nothing about the name
says so.

**Trade tradition** is not a casting tradition wearing a hat. Guile's drawbacks are
per-sphere, chosen when the sphere is taken, and live on the sphere pages rather than on
the tradition; what a trade tradition trades is *class skills* — you give up your class's
list for a shorter, sharper one and get talents for it. Three come to everybody and three
more wait on **adroit** rank, so each row carries the tick that says which kind it is and
the adroit rows grey out at competent rank. The four skills every tradition grants
outright (Craft, Perception, Perform, Profession — and Artistry and Lore in a game using
background skills) are stated in the panel; tick them in the Skills tab's *Class* column.

Every sphere publishes itself to the formula language under its own name —
`sphere.body_control.dc`, `sphere.study.ranks`, `sphere.bluster.close` — because there is
no single number to read, and `operative.mod`, `operative.leverage` and `operative.plans`
carry the three that belong to the character rather than to a sphere. Both talent slots
on every level row read `{…}` like the rest.

Talents are marked by the sphere catalogue exactly as the other two tabs' are, and every
sphere dropdown offers what a pack carries after the sixteen built-in names — a pack
sphere marked `"kind": "guile"` lands on this tab's lists.

---

## Primordia Techniques

One choice, made at 1st level — or the moment its prerequisite is finally met, if none
was taken before — that then advances on its own ladder for the rest of the character's
career. Every technique grants at **1st, 3rd, 5th, then 7th and every two levels after**;
only what lands there differs.

| Technique | Prerequisite | 1st / 3rd / 5th | 7th, 9th, 11th … |
|---|---|---|---|
| **Light Body** | 3/4 BAB or better | Athletics sphere *(leap)* or *(run)* + Unarmed Combatant; Wall Stunt; Air Stunt | an Athletics talent |
| **Piercing Eye** | Psionic manifesting | Psionic Talent + a Clairsentience power (twice); a third power | a Clairsentience power |
| **Keen Mind (Spheres)** | Mid or high spherecasting | Divination sphere + Practiced Seer; Detect Spellcaster; Fast Divinations | a Divination talent |
| **Keen Mind (Vancian)** | Vancian casting | Spell Focus (Divination); Diviner's Delving; a Divination spell | a Divination spell |
| **Armored Discipline** | Medium or Heavy Armor Proficiency | Endurance + Armor Adept; Armor Trick; Armor Focus (Medium/Heavy) | an armor-track feat |

The ladder reads like the mythic one: **Grants** is what the rules hand over — a label,
because it is not your choice — and the column beside it is what you took for it. A level
you have reached with a choice still to make is outlined and counted as *"N to pick"*; one
you have not reached yet is dotted, the plan rather than a chore. Levels whose grant is
fixed still take a note, which is where the sheet's own ladder was written.

**The two Vancian levels are a branch, not a footnote.** *"Spell Focus (Divination) as a
bonus feat. If they already possess it, they instead gain 1 spell"* is one grant with two
faces, so the row carries a tick box saying which one is live — and the totals follow it:
ticking it moves one off the feat count and onto the spells.

**Talents count.** Light Body's Athletics talents and Keen Mind (Spheres)' Divination ones
flow into the training tally like any other bonus talent, so they show up in the sphere
tables and the talent totals — three by 5th level and one more every other level after
(Angou at 20 has ten). A talent arrives with its level whether or not you have got round to
naming it, so the tally counts levels reached and the ladder reports the unnamed ones as
owed. Armored Discipline and the Vancian techniques grant no talents and add nothing.

**The prerequisite is checked, and says so when it can't be.** BAB comes off the Classes
table, spherecasting off the Magic Spheres types (Advanced Magic Training's mythic
version counts as Mid), Vancian casting off the Vancian tab, armor off the Overview's
proficiencies. It is a note, never a lock — Bryva has had Armored Discipline for sixteen
levels and her sheet never imported an armor proficiency, so hers reads *prerequisite
unchecked* rather than a "no" that is really "I could not tell". Psionics is a plain
worksheet here, so Piercing Eye is always unchecked.

Picks and the notes field resolve `{name = expr}` like any other prose on the sheet, so a
technique note can define a value the rest of the character reads.

> **Where this came from.** The workbook had it in four places and modelled it in none.
> The choice is a dropdown on Character Info (`dataSheet!I25:I29`); the ten levels are
> printed on the Planner, on Vancian Magic and on Psionics — three copies of the same
> rows, all empty on every sheet but Bryva's, none of them beside the choice they belong
> to. The Planner's column is called `Armored Discipline Technique` whatever technique the
> character took, and parks the technique's *name* on the level 2 row, which is not a level
> the ladder grants at — so reading only the granting levels separates the ladder from the
> label on all five sheets at once. That column was on the progression importer's skip
> list, so before this **Bryva's seven filled-in rows were dropped on import**; they now
> load as her ladder, with 11th and 15th showing up owed.

---

## Akashic, Maneuvers and Vancian

Three worksheets that used to be raw grids are read into structured tabs the same
way *Item crafting* is: the workbook's copy is imported once and then retired, so
the grid and the block it produced cannot drift apart. Between them they were about
**106 KB of cells across the five characters and are now 12 KB** — most of what those
tabs weighed was a value the sheet had already worked out somewhere else.

**Akashic** is a veil board. Each slot holds one veil, or two with **Twinveil**, and
every shaped veil takes a share of the day's essence:

```
veil DC = veilweaving base DC + essence invested in that veil
```

That held for every shaped veil across the workbooks, so only the essence is saved
and the DC is recomputed — about forty cells a sheet that no longer round-trip.
Angou's essence reads 20/20 against the sheet's own *Used/Total*, and the per-veil
**Total Cap** is essence cap + bonus cap rather than a stored number. A class row's
class is picked from the character's classes, and its essence cap is 1, plus 1 per 6
character levels, unless a higher number is typed in it. The two
**Kheshig** receptacles name the slot they use instead of occupying one.

The day's essence reads as a **gauge** rather than a row of chips: what moves during
play is how much of the pool is still free, and that is a proportion. Base DC, steady
veil DC, the per-veil cap and the number of veils shaped are fixed readings, so they
sit beside it as tiles. The gauge takes a style like any tracker — see *The built-in
meters take the same style* — so it can be pips instead, and over-investing turns it
red rather than merely reading a negative number.

### Shaping a veil, and where its text lives

A veil's name is picked from a **catalogue an extension pack carries**, and only the
name and the essence are kept on the sheet. What the veil *does* is read from the pack
every time the card is drawn, which is the point: a pack that corrects a veil corrects
it on every character already playing one, and a character sent to a friend carries the
names of its veils rather than a few kilobytes of somebody else's book each. A shaped
veil costs the character document about **forty bytes**; it used to cost two and a half
thousand.

Each slot's name field offers **the veils that shape in that chakra and are on one of
this character's veilweaving class lists** — for a 10th-level Daevic the Hands slot
offers 235 rather than the 369 veils that shape in Hands, or the 1,496 that exist. It
is still a text field: a veil nobody has published is typed in as it always was, and
one the catalogue does not recognise simply has no pack half to read.

**A tradition counts as a class list.** The [Veilweaving
sphere](http://spheresofpower.wikidot.com/veilweaving) reaches veils two ways: without a
tradition you know a handful picked one at a time, and with one you know a whole class's
list — *“You gain knowledge of every veil on the daevic veil list”* — with no level in
that class. Three are printed, **Daevic's**, **Guru's** and **Vizier's**, and taking one
on the Magic Spheres tab widens the slot's offer exactly as a level in that class would:
Narockro's Hands slot goes from 19 to 235 with Daevic's, 187 with Vizier's.

What is read is the **`(tradition)` tag** — the one the sphere puts on those three the
way it puts `(essence)` and `(bind)` on its others — either written in the cell or
carried by the talent in an imported Spheres pack, so a pack adding a fourth tradition
works with nothing changed here. The three printed ones are recognised by name as well,
since a pack you have not imported cannot tag anything. Which list a tradition opens
comes from its name (*Daevic's Tradition*, either apostrophe) or, for one named something
else, from its own rules sentence. The cell is your own text, so what it was taken for can
sit after it — *Daevic's Tradition (tradition) (Wrath)* reads — while a talent that merely
mentions one does not: *Shape Additional Veil (see Daevic's Tradition)* is a note about a
tradition, not one.

> What is **not** modelled yet is the other half of that sphere: without a tradition your
> known veils are the specific ones your talents name, and the sheet has no list of them
> — so it offers the whole catalogue for the chakra rather than your handful. The
> sphere's own essence capacity table, its veilweaving level (casting levels plus
> veilweaving class levels) and the chakras its *Bind X Chakra* talents open are not read
> either. See [To do](todo.md).

The card has two faces, the way a maneuver's does. It **reads** by default — the pack's
text, with `{…}` formulas resolving against the essence invested — and the **pen** turns
it over to a box holding what *you* wrote, which is all that is ever saved.

**A long one opens.** A pack's text is as long as its publisher wrote it, and some of
them are very long indeed — the largest veil in the akashic scrape runs to 34,000
characters, ten printed pages. Shut, the reading face is a paragraph's worth, which is
the whole of most of them; **Read all** opens it to most of a screen with its own
scroll, so a long one can be read without its card becoming twelve screens tall. The
button appears only where there is more to show. A maneuver's text does the same and for
the same reason: it had no ceiling at all before, so one long one ran its card off the
bottom of the window. The box
starts empty even where the pack has plenty to say, because filling it in for you would
bank a copy of the catalogue on the sheet and quietly undo the whole arrangement.
Emptying it again hands the veil back to the pack. Under the name sits what the pack
knows and the sheet never stored: the chakras it shapes in, its descriptors, whose lists
it is on, and where it was published.

Packs scraped before this carried veils as *blocks*, which were copied onto the
character when applied. `node tools/veils-to-table.mjs <pack.json|dir>` rewrites one —
and recovers the class list while it is there, since the reader had nowhere on a block
to put "Classes Available" and appended it to the foot of the text instead.

### Spell points into essence

A veilweaver with the **Veilweaving sphere** condenses **2 spell points into 1
essence** for the day. The exchange sits at the end of the essence strip:
type how many to make and the bar widens by that much — the
condensed part of the capacity is tinted, since it is borrowed rather than granted.

The points are spent whether or not the essence is ever invested, so they come off
the caster's own pool: **Magic Spheres** keeps *Total SP* as the character's total
and adds *Condensed to essence* and *Available to cast with* under it. Asking for
more essence than the pool can pay for is **flagged rather than clamped** — both tabs
say how many points short it falls and the number you typed is kept, so it can be
corrected instead of being silently rewritten.

The most it can make is the sphere's Maximum Essence Conversion at its caster level
(1.5 per level rounded down to 20th, then 2 per level), less the Essence Boon. More than
that, or any without the sphere, is flagged the same way.

The condensed essence is a **layer** on the gauge rather than a bigger pool, so the
part of the day's capacity that was bought with spell points stays visible whichever
shape the meter is drawn in.

A veil is a **name and a description**, not one cell. The workbook only had the one,
so players wrote the effect into it in brackets — *Citadel Banner (20-foot radius,
+4 Atk/AC)* — and the import splits on the outermost pair. The description is a
resizable prose field that resolves `{name = expr}` formulas like any other, so a
veil can read `{= int.mod + 2}` and define names the rest of the sheet can use.

### Invested essence in a formula

Veils routinely scale something other than their save DC off the essence invested in
them, so every receptacle publishes its investment the way the workbook's defined
names did:

| Formula | The workbook's name | What it reads |
|---|---|---|
| `essence.hands` | `VeilEssenceHands` | the veil in the Hands slot |
| `essence.hands2` | `VeilEssenceHands2` | its twinned second veil |
| `essence.weapon`, `essence.armor` | `VeilEssenceWeapon` / `Armor` | the two Kheshig receptacles |
| `essence.the_caged_sun` | — | any other receptacle, by its own name |
| `essence.pool`, `.used`, `.free`, `.cap` | — | the day's totals |
| `essence.temp`, `essence.total` | — | what spell points bought, and the pool with it |
| **`essence.self`** | — | **the veil the formula is written on** |

Both names exist for every slot whether or not it is twinned, and an empty one reads
`0` rather than failing, so a formula written ahead of shaping the veil still works.

`bound.<name>` uses the same names and is 1 when that veil is bound, 0 when it is not:
`bound.hands`, `bound.hands2`, `bound.weapon`. A veil's own description can use
`bound.self`. Both veils in a bound twinned slot are bound. Other receptacles hold no
veil and read 0.

```
Carrying capacity as if Strength were {= 4 * bound.self} higher
```

`essence.self` is the one to reach for inside a veil's own description — it saves
naming the slot, and it follows the veil if you move it. Angou's Bloodburst Blade
came off the sheet reading *"Up to 5 Blood Points x 26 (Con Mod + Invested Essence
x2) Damage"* — a hardcoded 26 with a note explaining it. Written as:

```
Up to 5 Blood Points x {= con.mod + essence.self * 2} damage
```

it still reads 26, and now moves when the essence does. All of it works in a
`{name = expr}` definition too, not only in a displayed value, so a veil can define
a name the rest of the sheet reads.

Slots lay out as narrow cards rather than fifteen full-width blocks. **Empty slots
are hidden** behind a *Show N empty* toggle and each slot collapses on its own; both
states persist with the character.

**Per row** sets how many cards share a row — *Auto* packs as many as fit, which on a
wide screen is five and leaves each veil's name and description squeezed; 3 or 4
trades a column for width per card. A pinned count is a floor, not a promise: a
narrow window still drops to fewer columns rather than overflowing. Cards are dealt
into the columns in list order, first card to the first column and round again, so
moving a slot up or down the list moves it the same way on screen, and a card that
opens pushes down only the cards under it. The choice persists with the character,
and the default is 4.

**Maneuvers** works the way the table does: knowing a discipline grants everything
in it, so you **pick the discipline from a dropdown** and every maneuver and stance
it grants appears underneath to be readied. Each discipline is a narrow column — the
useful width is a name and a tick box — and collapses on its own.

The maneuvers themselves come from the Path of War disciplines extension pack
(`path-of-war-disciplines`, see [Extensions](extensions.md)), built by
`tools/maneuvers_ref.py` from the workbook's own **maneuversRef** tab. That tab is
byte-identical in every workbook (30 disciplines, 1,033 maneuvers), so it is
extracted once into a file every character shares instead of being copied into each
of them: a character stores only which disciplines it trains and which maneuvers it
readied. Narockro's tab went from 20 KB of catalogue to a few hundred bytes, and
still reads 10/11 maneuvers and 4/4 stances with his six per-discipline counts
(2, 7, 0, 3, 2, 0) reproduced exactly. Anything the catalogue does not list — a
homebrew maneuver, a discipline the reference tab never had — is kept on the
character so nothing from a sheet is lost.

**Known and readied.** Each maneuver has two boxes: the first marks it known, the second
readied. A maneuver must be known to be readied, and a stance is only known. A bonus
written on a maneuver applies while it is readied; a stance's applies while it is known.
The Overview's Readied maneuvers card and the session cards list the readied maneuvers
and the known stances. On a sheet from before the second box, everything known is
readied until one is unticked.

**How many are allowed.** The table at the top of the tab has a row for each class,
template or feat that grants maneuvers, with how many it lets the character know, ready
and hold as stances. The row's name is picked from the character's classes, templates
and feats. Each count is a number or a formula. A class whose page in a loaded pack has
Known, Readied and Stances columns fills its blank or 0 counts from that table at the
class's level; a prestige class table that lists what each level gains is added up. The
last row holds counts from anywhere else, and the totals are what Known, Readied and
Stances are measured against. With no readied count entered, readying has no limit.

Every row is three targets, and each does one thing. The **tick box** readies the
maneuver and is the only thing that does — it used to be the whole row, so reading a
maneuver meant hitting the ✎ dead on or readying it by accident. **Clicking the name**
opens what you wrote about it. The **✎** opens the same card with its cells showing.

The card has seven cells — **type, action, range, target, duration, saving throw and
DC** — and a **description**, and every one of them takes `{…}` formulas, so a range
written `Close ({= 25 + 5 * floor(level / 2)} ft.)` keeps up with the level instead of
going stale. Reading it, only the cells that were filled in are there at all: a maneuver
with a range and nothing else is a card with a range and nothing else, never a column of
em-dashes.

A cell can be filled from either end. **A pack may carry it** — see
[Extensions](extensions.md#disciplines), where a discipline you write has the same eight
cells — and **what you type on your own sheet sits over that, cell by cell**. So a table
ruling wins, the cells beside it still come from the pack, and emptying yours hands that
cell straight back. In the editor the greyed text says which is which: a plain ghost
value is what the cell will say if left alone, and one marked *e.g.* is only a
suggestion.

The bundled Path of War catalogue fills in nothing but the type — its 1,033 names are a
publisher's and their rules text is not ours to ship — so on those disciplines every
other cell starts out yours to write.

What you write is stored on the discipline under the maneuver's name, because the
rows themselves belong to the shared catalogue and have nowhere to hang. Only the cells
you actually wrote are saved, which is what lets a corrected pack correct a sheet
already in play. A description on its own is still saved as the plain string it always
was, so a character who never opens the other cells is byte-for-byte the character it
was.
The dashboard's **Readied maneuvers** card shows the header cells as one line and
the description under it.

**Right-click a maneuver's name** to open its page on the campaign wiki
(<https://metzo.miraheze.org>) in a new tab — left-click opens the card, so the
other button does the looking-up. Hovering a row underlines the name to show there
is something behind it.

The title is built from the maneuver's own name, with one wrinkle: the catalogue was
typed in Google Sheets, whose autocorrect turned **93 of the 1,033 names** curly, so
`Seraph’s Wrath` carries U+2019 rather than a plain quote. Apostrophes are
straightened before encoding, or the link would ask for `Seraph%E2%80%99s_Wrath` and
get nothing. Both spellings reach `Seraph%27s_Wrath`, and titles with a colon
(`Lesson I: Balance`) resolve too.

Rebuild the catalogue after a template change with:

```bash
python tools/maneuvers_ref.py
```

**Vancian** is six casting-class blocks, each a spell level 0–9 table of slots per
day, DC and spells known. No character on these sheets had a field of it filled in —
the only cell that varied between the six repeated `identity.primordiaTechnique`, which
the identity block already carries and *Primordia Techniques* above now models — so it
imports empty for everyone. It is
modelled anyway so a prepared caster has somewhere to put their spells, and its DC
is the real rule rather than the sheet's:

```
spell DC = 10 + spell level + casting stat modifier
```

The sheet's own column read a flat `10 + spell level` because no casting stat was
ever bound to a block.

None of these sits on the tab bar until it is asked for: the ⚙ manager badges the
one that holds the character's data *in use*, and **Show** puts it on the bar — for a
character taking up the system for the first time too. Cells no heading claimed are kept verbatim
under *From the source tab*, the same as crafting — four cells in total across all
six characters.

---

## Card casting

Nico casts off a deck: the **Card Casting** drawback (*Expanded Spheres: Cardcaster's
Gamble*) puts every effect that costs spell points on a card, drawn at random in
combat. His workbook kept the deck on its own *Cardcaster Deck* tab — 54 cards on a
Harrow deck (six ability suits × nine alignments), the drawback switches, the deck
manipulations he has taken and a table of land-attuned spheres — and that tab is now
read once into a **Cardcasting** tab, the same bargain as the four systems above.

**Opt-in.** The tab lives in the ⚙ manager's *Extra — weird systems* corner; a
character whose deck holds cards or whose tradition lists *Card Casting* among its
drawbacks sees it badged *in use* there, and **Show** puts it on the bar; anyone else
can turn it on the same way and start from empty. A caster with the drawback but no deck tab gets the
switches seeded from the tradition (`Cooldown`, `Mana Pool`, `Deckout`, `Colored
Mana (RBU)` → three colours R, B, U…) and the casting stat from the first casting
class, so the numbers read before a single card is typed.

**What is modelled.** The block is what the player chose, and everything the rules
derive from it is worked out on load and never saved:

| Chosen | Derived |
|---|---|
| casting ability | casting modifier; **opening hand** = 1 + modifier, at least 2 |
| the ladder — Cooldown, Mana Pool, Mana Graveyard — and the ten modifications (Bleeding Hand ×1/×2, Colored Mana 3/5, Deckout, Exposed Grip, Gradual Ramp, Lifebound Deck, Singleton, Stagnant Pool, Strikable Assets, Tight Hand) | what the drawback **counts as for boons** (1, +1 for Cooldown or Mana Pool, +1 for both, +1 for Mana Graveyard, +1 per modification, +2 for five-colour Colored Mana — Nico's is 7); prerequisites flagged (Deckout needs Cooldown, Stagnant Pool cannot sit with Mana Graveyard…) |
| the cards — name, effect, spell point cost and its **colour**, sphere, tags, the **mana** a fused card carries (`UB`), copies, an art link, and suit/alignment on a Harrow deck | deck size; effect / mana / fused counts; distinct effects and copies of each; the **identical-effect spread** against the casting modifier; **Colored Mana** as written (three or five colours named; every effect assigned a colour, nothing in a colour the deck does not run; every colour has an effect; none over half of the effects with three colours or a quarter with five); Singleton duplicates; the minimum of 20; d100 **draw ranges** per card; suit, alignment, sphere and colour tallies |
| deck manipulations by group, with a count and the note beside each pick; the number available (blank = automatic, or a number or formula); with a squad, whose pick each row is | one manipulation per **deck feat** (any feat or bought-off drawback tagged `[Deck]`) and two for Card Shark each time it is taken, tagged or not — Nico's 9 + 2 = 11; a squad member's picks are its own, counted against its own deck feats, checked against its own switches, and usable at the table while it is present; each pick's rule text and prerequisites (Cooldown, Mana Pool, Colored Mana, Singleton…) from the catalogue in the deck-manipulations extension pack, read off the wiki's [Card and Deck Feats](http://spheresofpower.wikidot.com/card-and-deck-feats) page; taken vs. left |
| **Rainbow Efficiency** (seen among the deck feats) | a card may cost two colours — three to five with *Improved* and five-colour Colored Mana — and the colour balance loosens to ¾ / ½. The **discount is worked out from the typed cost**: two colours cost one less (minimum 1); Improved takes one more off per colour past the second, to a minimum of one less than the number of colours. The face shows *→ 2* beside the typed cost, the hand and the Roll20 text show the cost to pay, and the cast check, the mana spent, Retrace and a springing trap all use it. Each deck's owner brings its own feat: a squad member's cards are discounted by the member's Rainbow Efficiency, not the character's |
| land-attuned spheres per colour, and which are attuned | cards in the deck per sphere |
| Lifebound Deck / Tight Hand | Lifebound value = ⌊HP ÷ 3 ÷ deck size⌋ (min 1); hand limit = 3 + Loaded Hand picks |

Every check is a line and a badge, never a gate. **Cards are drawn as cards**: the
name in the title bar (Nico's Harrow names — *Betrayal*, *Crows* — became the names;
a non-Harrow deck just types its own), the cost and its colour letters top right,
the frame in that colour — a two-colour cost splits the frame with a narrow blend
between the halves, three splits it in thirds; a card with no colour of its own takes
its **sphere's** colour from the land-attuned table; a plain Mana Point card wears its
mana; a Veilweaving card is an **artifact** in blue-grey, being outside sphere magic —
suit and alignment on the line beneath for a Harrow deck, the art from a
pasted image link, a *sphere — tags* type line, and the effect in the text box.
The Deck panel and the Sideboard **fold** like the panels above them, the fold kept with the character. **Sort** in the deck's heading shows the faces by colour (white, blue, black, red,
green, then two-colour cards, then colourless, Mana Point cards after the effect
cards of their colour), by cost (Mana Point cards last), by tags or by sphere
(blanks last); the sideboard follows, and the choice is kept with the deck. The
cards themselves stay in the order they were typed, since every field is bound
by its place in the list.
A card's effect is prose, so `Corpse Bomb — Fort DC {= 10 + floor(level/2) +
int.mod}` reads **30** on the card and follows Int and level. The deck is in the
formula scope as `deck.size`, `deck.cam`, `deck.hand`, `deck.handMax`,
`deck.effects`, `deck.mana`, `deck.unique`, `deck.lifebound`, `deck.drawbacks`,
`deck.manipulations`, `deck.manipulationsLeft`, and every manipulation's count as
`deck.manip.<name>` (`deck.manip.loaded_hand`, `deck.manip.draw_power_enhancement`)
— a tracker with max `deck.hand` gives the opening hand pips.

**Reading the tab.** A fused card's cell read `Reanimate | Blue/Black Mana`; the
effect and the mana split apart (`UB`), and a bar inside the effect's own brackets
(`Nether Blast (Chain Blast|Explosive Orb)`) stays put — which is why the sheet's
decklist counted 30 distinct effects and the tab counts 25: the rules make the mana
half a separate matter. The workbook's own tallies — colour counts, Harrow suit and
alignment totals, the decklist, the identical-effect diff, the deck-feat count —
are recomputed rather than kept, and Nico's tab leaves nothing under *From the
source tab*.

### The table

The tab has two faces: **The deck** (everything above) and **The table**, the
encounter in play. The table keeps its zones on `cardcasting.table` as card-instance
ids (`<card>#<copy>`) — deck order, hand, in play, mana in play (with a tapped flag),
discard, exile, the banished and the three Lifebound piles — so an encounter is play state like hit
points: saved, restored, and a few hundred bytes.

**Dice on a card.** The Dice row under a face's text takes one roll or several with
names — `8d6+int.mod`, or `damage: {1+floor(caster.level/2)}d6+int.mod; boost (1 SP):
15d6` — and shows beside the field what each works out to right now (`8d6+13`), or
says when an entry is not dice. The **add…** picker beside it writes the common
shapes in the sheet's own spelling — a blast's 1d6 + 1d6 per two caster levels, 1d6
per caster level, the casting modifier, a boosted second roll — so the field teaches
the syntax as it fills. A deck usually holds the same effect under several names
(four *Infernal Combustion*s, six blasts); **→ N alike** hands one card's dice to
every card with the same effect. The ⤢ in a card's corner **opens it out**: a face
takes two columns with a taller text box and the Dice field as a line per roll; a
card in hand or in play loses the clamp on its text and lists its rolls worked out.
Open cards are a way of looking, kept for the session and not saved.

**The stat line.** Under a face's type line sit five fields the table reads without
reading the effect: **save** (Ref, Fort, Will, none), **DC**, **range** (melee, close,
medium, long, or a number of feet), **target** (single, line, cone, burst), **duration**
(instantaneous, concentration, 1 round/level… or `{caster.level} rounds`), **cast** (the
casting time: standard action, swift action, full-round action, 1 minute…) and **dmg**,
the damage types, with a picker that adds one at a time. Each takes a formula — `{10 +
caster.level}` in any of them, and the DC a bare `caster.dc` or `10 +
floor(caster.level/2) + int.mod` as well — and what it works out to shows under the bar
when it differs from what was typed: the DC from its formula, a range word as feet for
the caster's level (close is 25 ft + 5 ft per two levels, medium 100 + 10 a level, long
400 + 40). The pick lists suggest; the field keeps whatever is typed. The stat line rides
with the dice: **→ N alike** hands both on, a card in hand or in the chooser shows it
under its type line, and the d20 copies it as lines (*Save: Reflex DC 24; Range: close
(60 ft); Target: burst; Damage type: fire*).

**Subtitle, and the shelf.** A card may carry a **subtitle** under its name — *Big Sky ·
Explosive Orb (Fire Blast)* — so a Harrow or poker deck keeps its own names while the
table reads what each card does; the Roll20 text uses it as the name's second half and
sends the effect as a line of its own. Every face has **→ sideboard** / **⧉ sideboard**
(or **→ deck** / **⧉ deck** on the sideboard): a move, or a copy that leaves the original
where it is. While an encounter is on, nothing leaves the deck — the table addresses deck
cards by their place — but a copy, or a card joining the deck, is fine; a card that joins
the deck is in play after the next shuffle.

**Decklist.** The Deck panel carries a **Decklist** fold with a Copy button: one line per
card under its subtitle (or its name when it has none) with the copies, cost and sphere,
the Mana Point cards by colour, and then the character's magic talents each with how many
cards in the deck are it. A card counts for a talent when its subtitle or name says the
talent's name, so *Explosive Orb (Fire Blast)* counts for both; talents no card carries and
cards naming no talent of the character's are listed last. The cost's colour shows as pips
in the field top right; a click on the pips opens the letters to type, and they come back
when the field is left.

**Targets.** A card in play has a **targets** line under its text — "the ogre and both
guards" — typed on the tab or in the hand window, read on the shared table screen, and
gone with the card when it resolves. Each change is one undo step, named for the card.

**Terrain Casting.** With the drawback on the tradition (and not bought off), every cast
pays it one of three ways: one spell point more, a casting-time step, or blighting your
square and the eight around it. A plain **Cast** pays the point on a card with a cost and
the step on an at-will one; the **…** beside Cast opens the chooser to pay another way. A
*Drawback Freedom (Terrain Casting)* — a mythic path ability of that name, the pick of an
Extra Mythic Path Ability, or a feat — switches the drawback off for every cast, and the
table and the tradition panel say so instead of charging. The point
rides on the cost, so the mana it needs and the points it spends both count it; the step
names the slower casting time when the card has one (*standard action* → *full-round
action*); blight is a log line for the GM's map. The **Cost** field stays the card's own
cost — a two-colour card's Rainbow Efficiency discount comes off first and the terrain point is added
on top. The table's notes and the tradition panel both say when the drawback is in force.

| Control | What the rules say, and what it does |
|---|---|
| **Start encounter** | shuffle every copy; draw 1 + casting modifier (at least 2), plus 2 per Loaded Hand. Under Mana Pool a plain Mana Point card drawn goes straight to the table — except under Gradual Ramp, where it waits in hand to be played one a round. |
| **Redraw hand** | shuffle the hand back and draw one fewer (mana drawn into play at initiative goes back too); the same number the first time with Mulligan; never from a hand of one. |
| **Next round** | draw one (not under Exposed Grip, which draws by action), untap Stagnant Pool mana, reset the Gradual Ramp count; under Deckout an empty deck says so (4 Con burn a turn). |
| **Draw a card** | Rapid Fill, Life Draw, Prize Card, Primed Hand — any draw the rules hand you. Tight Hand stops a draw at 3 + Loaded Hand. A dry deck under Cooldown reshuffles the discard first, as a free action, unless Deckout forbids it. |
| **Cast** / **Ongoing** | on each card in hand. *Cast* resolves at once — the card shuffles back into the deck, or goes to the discard under Cooldown; *Ongoing* keeps it in play until you **Resolve** it. Under Mana Pool the cost is read against mana in play (of the card's colour under Colored Mana; mana of each colour for a Rainbow Efficiency cost, and under *Improved* a Mana Point card of its own for each colour, since one card provides one colour): Mana Graveyard sends that many Mana Point cards to the discard, Stagnant Pool taps them. The check shows as a badge — *castable* or *2/5 mana* — and never refuses. |
| **Cast…** | a card whose Dice field lists several modes (`0 SP: 5d6; boost (1 SP): 7d6; big (3 SP): 11d6`) asks on the way in: which mode, and how many spell points to put in on top of the cost — the field starts at the picked mode's `(N SP)` price. The mode's dice roll, the points come off the tracker, and *Copy for Roll20 on cast* copies that mode alone. The chooser is drawn in the hand window and on the tab alike. |
| **As mana** | a Mana Point card, or the mana half of a fused card, onto the table. Gradual Ramp allows one a round — the button greys out after it — except a card tagged *Mana Rock* (for a spell point) or *Moxen*. |
| **Squad** (Multi-Headed Play) | a conjured companion with a casting tradition of its own is a squad candidate; it **combines** when that tradition lists *Card Casting* with the same switches as yours (Cooldown, Mana Pool, the modifications) — its *Colored Mana* colours are its own. Each caster's deck has a **sub-tab of its own** — *Nico's deck*, *Lira's deck* — with its cards, sideboard and manipulations and the checks of that deck alone (size, spread against *its* casting modifier, colour balance against *its* colours, its own feats); an **Other decks** panel at the top of every deck view lists the rest in a line each (size, colours, legal or not, manipulations, Rainbow Efficiency, at the table) with a button to open one. A face's **owner** pick moves a card to another deck, and the Squad panel on your own view shows the combined total. Under the table's controls a **roster** button per member marks it at the table: pressed, its cards shuffle into the deck (mid-encounter too, as a summoned companion arriving); released, every card of its leaves the zones. You cast by default, whichever deck a card came from, since the pooled decks exist so that the one with the spell points can cast off all of them; a **…** beside Cast (and the many-mode chooser) offers **cast by** a member at the table instead, and then that caster's level, modifier, DC and spell pool are used — write a card's numbers as `caster.level` and `caster.mod` and they follow whoever casts — and the log, the last-roll badge and the Roll20 text name the member. Your deck feats (Land-Attuned Magic's double mana) stay yours; Rainbow Efficiency is read per deck, so a member's own feat discounts the member's cards, and a member takes its own deck manipulations (an owner pick per copy on each row — moving one copy of *Fused Cards* leaves the others — and a *for whom* pick beside the catalogue picker), which the table honours while the member is there. **Hand over to the GM** (on the Squad panel, per member) is for a companion that is no longer yours to run — an unwilling one that made its save: the character is published if it is not yet, the member gets a control link, and the GM's page shows that member's cards in the hand with their buttons, the table as it stands (the player's cards shown, not pressable), the piles and the log, and a **Features** pane that is the companion's own tab, read-only. What the GM presses runs on your sheet, through the same table actions, limited to the member's own cards and cast as the member on its own numbers and pool; the round stays yours. The grant rides with the publish link, so a reload keeps it; **Take back** closes the GM's page. Your sheet must stay open: it is the one copy of the character, and the relay (a Durable Object per published character, `functions/api/c/relay.js`) only carries messages between it and the GM. |
| Land-Attuned Magic | with the feat among the feats (or the bought-off `[Deck]` drawbacks), Terrain Casting or Area Bound in the tradition, and Mana Pool, every Mana Point card in play pays **two** spell points on a card whose sphere is ticked in the land-attuned table: the castable badge reads *castable ×2*, a cost of 4 needs two cards, and Mana Graveyard or Stagnant Pool spends two. The header and the land-attuned panel say whether the rule is in force and, if not, what it is missing. |
| **Trap** | with the *Trap Card* deck feat: the card goes face down into play; **Spring** casts it then (keywords and all), **Reveal** turns it up. |
| 🎲 | a cast (or a springing trap, or a Retrace) rolls the card's dice by itself — the **Dice** field (`6d6+int.mod` — the flat part reads the sheet) or the first dice in its text, formulas resolved first — and logs `[5, 1, 3, 3, 5, 5] + 13 = 35`; the header shows the last roll and 🎲 rolls again. |
| d20 (beside 🎲) | copies the card for Roll20, in the format the sheet's other d20s use: its name with a short effect (*Big Sky — Fire Blast*), each Dice entry as a roll with the formulas worked out (`8d6+13`), and its cost, sphere, mana and a long effect as lines. A card with no dice is still a message — the GM reads what it does. **Copy for Roll20 on cast** (in the controls) does the same on every Cast, Ongoing, Spring and Retrace, so a cast is one click and a paste. |
| **Table window** / **Hand window** | the table in two windows of its own, for streaming: the *table* window is what a shared screen may show — in play, the deck's back, mana, the piles, the log, the last roll — and never the hand or a card Read the Cards turned up; the *hand* window is the player's: the hand with its buttons, the round controls, the top of the deck. Both are drawn by the sheet on every change and send their presses back to it, so there is one table, shown three ways. **Plain** in a window's bar hides the buttons and the rules notes for the screen being shared. |
| **Shuffle discard in** | Cooldown's full-round action. |
| **Read the cards** | the top card, or three when taken twice; *bottom (1 SP)* buries it for the spell point the rule charges, *discard* is the twice-taken option. |
| **Retrace** (on a discard row) | casts the card from the discard: its cost + 1 spell point (or a longer casting time — leave the point alone then), it rolls, its keywords fire, and it stays in the discard. |
| **move…** | on every card, anywhere: hand, in play, mana, discard, exile, banished, top or bottom of the deck, shuffled in, the Stun / Wounds / Death piles — for Bleeding Hand, Into Nothing, Recollection, Resupply, Retrace, Impulse, Lifebound, and misclicks. |
| **Banished** | the heavier exile: a card moved here (or carrying `[Banish]`) sits out the rest of the encounter *and every one after it* until the character rests to regain spell points — **New day** on the sheet empties it, as it does the Lifebound piles. The end of an encounter shuffles the exile back and leaves the banished where they are; the next **Start encounter** builds the deck without them and says how many are out. |
| **End encounter** | everything back into the deck, shuffled — the banished and the Lifebound piles excepted. |

**Keywords.** Square-bracketed words in a card's text fire when it is cast (or when a
trap springs): `[Draw 2]`, `[Discard]` (a prompt — you choose), `[Shuffle]` (the
discard into the deck, or the deck itself), `[Mill 3]`, `[Peek]`, `[Tap 2]`,
`[Untap]`, `[Wild]`, and for the card itself `[Exile]`, `[Banish]` (exiled until
spell points recover), `[Bottom]`, `[Top]`, `[Deck]` (shuffled in), `[Return]`. What a card does to itself is its own rule;
`[Peek]` wants Read the Cards and `[Wild]` Wild Card, and are logged as skipped
otherwise. They show as chips on the card.

**Triggers.** `[OnMill]`, `[OnRedraw]`, `[OnDraw]`, `[OnDiscard]`, `[OnExile]`, `[OnBanish]` mark
the sentence that applies when that happens to the card — Infernal Combustion's free
attack when it is milled off the top, its HP loss when the hand is shuffled back,
Grave Peril's free cast when drawn to an empty deck and hand. The table logs
⚡ *card (event): the sentence* and shows the latest under the header. `[Ante]` is
Perfect Draw: cast, it shuffles back with Early counters equal to the maximum ante
(2 + 1 per 4 levels past 1st); each new round ticks them down and then adds Late
counters up to the maximum; drawing it logs which branch applies, and the next cast
exiles it. **Exile one at random** on the discard is Blood and Dust and Grave Peril.

**Formulas on cards.** `{ceil(caster.level/2)}d6` and `{caster.level}` evaluate in
place (a bare `{expr}` is a value, a dotted name a reference), and the same works in
the **Dice** field: `{ceil(caster.level/2)}d6+{ceil(caster.level/2)}` rolls 8d6+8 for
Nico. Dice found in the text resolve their formulas before they roll.

**Named rolls.** The Dice field may list several rolls, `;`-separated and labelled:
`{ceil(caster.level/2)}d6; boost (1 SP): {caster.level}d6; milled: {ceil(caster.level/2)}d4;
milled boost (1 SP): {caster.level}d4`. The first is what a cast rolls on its own; a
**roll…** picker beside 🎲 offers the rest, wherever the card is (hand, in play, the
discard), and a label carrying `(1 SP)` spends that when picked — so a milled Infernal
Combustion is *roll… → milled* for the free attack, or *milled boost (1 SP)* for the
bigger one, straight from the discard row.

**Spell points.** With a tracker named *Spell Points* (or *SP*) on the character, a
cast spends the card's cost from it — the header shows what is left — and every
effect card carries **+1 SP** for a modal option (Infernal Combustion's boost); the
controls have **Spend 1 SP** for anything else (Retrace, Read the Cards). Traps pay
when they spring. Without a tracker the header says so and nothing is deducted.

The field is laid out as a table: the hand across the top; **In play** three
quarters wide with the **Deck** beside it; **Mana in play** on the left half and the
**Discard** over the **Exile** on the right; the log across the bottom.

Every action writes a line to the log. Cards deleted from the deck mid-encounter fall
out of every zone; copies added wait for the next shuffle. The table reads from
formulas as `deck.round`, `deck.inHand`, `deck.inDeck`, `deck.inPlay`,
`deck.inDiscard`, `deck.manaInPlay` and `deck.manaUntapped`.

---

## Primordia techniques — Technique List and AutoTechnique

A technique is a recipe of spheres, talents and "other" features (a feat, a wild
talent, a mythic path ability); its complexity, DCs and SP cost fall out of how many
of each it uses. The workbook keeps every technique the character knows or is designing
in one column each of a `techRef` tab — 53 on Angou's — with the **Technique List**
tab reading one of them by name, row by row, and **AutoTechnique** being the same layout
typed by hand for a new one, with a Discord application built underneath. Both live in
the ⚙ manager's *Extra — weird systems* corner.

The converter now captures `techRef` cell-for-cell (it was on the reference-tab skip
list), and the model reads the three grids once into `techniques` — the catalogue, the
name the list is open on, and the AutoTechnique draft — then retires them, the way
Item Crafting and the Template tab are read. Every field is found by its label, so a
document saved with the grids but without their row numbers reads the same.

**Technique List** is a picker over the catalogue and a read-only sheet of the one
picked: name row (prefix, e.g. *Nakano Style Counter*, and name), the three sphere rows
with the talent each contributes, the numbers, range and saves, and the four description
lines. Only the **approval status** (*Known*, *Design Phase*, *Approved*…) and the
*Type* are edited here; to change a technique, **Copy to AutoTechnique**, edit, and add
it back — the same name replaces the entry. **AutoTechnique** is the same layout with
every field live, plus its three crafting choices (Instant Initiation, Versatile
Technique, Signature Technique), and **+ Add to Technique List** puts the draft on the
list, which is what the workbook's tab did to `techRef`. Both end in the workbook's
Discord application text — character, what is applied for, the technique in a code
block — with a **Copy for Discord** button.

**Import from workbook…** on the Technique List takes only the techniques out of a
`.xlsx` and merges them into the character — same names replaced with the workbook's
status, the rest kept, nothing else on the sheet touched. That is the fix for a
character imported before `techRef` was captured (its list had collapsed to the one
technique the tab was showing), and the way to bring newly designed techniques over
without re-importing the whole sheet. Placeholder columns that share a name (`???`)
are kept apart with a suffix rather than folded into one.

The arithmetic is each tab's own, from the workbook's formulas:

| | |
|---|---|
| base talents | distinct spheres and other entries, less any *Feat* among the others |
| complexity | base, plus (distinct − 2) once there are more than two, plus every talent named — floor 0 |
| crafting time / effective | 1 + complexity; effective knocks a third off, rounded down |
| craft DC / decipher / learn | 5 + 5 × complexity; 20 + complexity; 10 + 2 × complexity |
| Technique Prowess | *Yes (Martial Focus…)* when the technique uses no magic sphere at all |
| effective complexity, **Technique List** | with prowess: complexity − 1 − ⌊BAB ÷ 5⌋ − Adept Initiator, floor 0; else complexity − Adept Initiator |
| effective complexity, **AutoTechnique** | complexity + Instant Initiation + Versatile − Signature − Adept Initiator, floor 0 |
| total SP | effective + the technique's own extra SP |

Verified against the workbook's cached values in `tests/model.test.mjs`: Wheelbreaker on
the list (complexity 6, DCs 35 / 26 / 22, prowess No, effective 5), Knucklebuster on
AutoTechnique (5, 30 / 25 / 20, prowess Yes, effective 4 with Adept Initiator).

> The two tabs disagree with each other on effective complexity — the list applies the
> prowess discount and knows nothing of the three crafting flags; AutoTechnique applies
> the flags and ignores the discount — and each is reproduced as written rather than
> merged, so a technique reads the same here as on the tab it came from. The workbook's
> Technique List prowess cell also read a label where it meant complexity; the intent
> (complexity) is what is computed.

---

## Auto-Cooking — the iron chef's dish

Bryva's *Iron Chef Dish Maker*, for anyone at the table: two entrees, three flavors,
two side dishes, an aroma and a garnish, each granting the diners an effect whose
numbers scale with the chef's level, and some strengthening each other — a Red Meat
entree adds to the Strength that Apples grant, Rice counts the recipe as three levels
higher, a Sweet flavor sharpens Ginger. Duration is ⌊level ÷ 3⌋ + 1 hours.

The ingredient list and every effect's formula are shared rules, not character data,
so they live in the Iron Chef extension pack (`iron-chef-ingredients`) — each effect a template whose `{expr}` holes are
evaluated in the app's own formula sandbox with `level` and the count of each
ingredient in the dish (`rice`, `sweet`, `redMeat`, …), exactly the COUNTIFs the
workbook's cells read. Any character can show **Auto-Cooking** from the ⚙ manager's
weird-systems corner, type the chef's level (blank uses their own) and cook; Bryva's
own tab opens on the dish her workbook last built. The tab shows what the meal does,
one bullet per ingredient with its combo noted, a folded reference of every ingredient
at the current level, and a **Copy for Discord** post: dish, chef and level, the
courses, the duration, the effects.

> Several of the workbook's combo counts had broken to `#REF!` in the export and so
> counted as zero (its cached Spicy read +16 at level 16 with Rice on the plate). The
> combos its own *Combo Bonus* column names are applied here — Spicy reads +19 — and
> Broccoli's *Mycoproteins* typo is matched to the Mycoprotein entree it means.

---

## Companions — Familiar, Animal Companion and Eidolon

Three more worksheets that used to be raw grids are read into structured tabs the
same way *Item crafting* and the *Akashic, Maneuvers and Vancian* tabs are — with one
difference: none of the five workbooks ever filled a companion in, so there is
nothing to import. Every character carries the three blocks empty, and each tab
waits in the ⚙ manager until it is shown (badged *in use* once the companion has a
name or a master class). The template's grids, which were `#ERROR!`
end to end in the export, are retired on load; a workbook whose copy does carry a
name keeps its grid beside the block rather than losing it.

What the sheet computed, the tabs compute — from the tables its formulas read off
`dataSheet`, now in `app/js/companions.js`:

| | Familiar | Animal Companion | Eidolon |
|---|---|---|---|
| **Level** | the master's | levels in the master class named (or **Handle Animal** / **Ride** ranks for a Spheres companion) | levels in the master class named |
| **HD / BAB / saves** | the master's; base saves never below +2 | the animal companion table, good/poor saves ticked per save | the eidolon table |
| **Hit points** | half the master's maximum (doubled for a **Protector** from 11th, ticked or named in Archetypes) | 8 a die + Con each | 8 a die + Con each |
| **Scores** | Int from the familiar table unless typed | Str/Dex bonus by level; +1 to a chosen score at 4/9/14/20 | Str/Dex bonus by level; +1 at 5/10/15; **Evo** column for the Ability Increase evolution, capped at 2 + 2 per six levels |
| **Natural armour** | the familiar table's adjustment | the table's | the table's |
| **Skills** | own ranks or the master's, whichever is higher | ranks from the table | HD × (6 + Int mod), the sheet's own cell |
| **Feats / tricks** | — | feats and bonus tricks from the table | feats from the table |
| **Extras** | protector flag, familiar abilities | body type → item slots and *can grasp* | evolution pool (less the master-level penalty, plus bonus points), attack cap, DR / resistances / immunities |

Every tab also has a **master-level penalty**, a **level override** to pin the level,
AC bonuses split three ways (**all**, **touch only**, **flat-footed only**), CMD and
CMB extras, initiative extras, misc per save, speeds, natural attacks (type from the
catalogue gives the damage type and whether it is primary; secondaries take −5, or −2
with a feat named Multiattack), and Damage / Heal / Rest buttons over a hit-point line
that spends temporary points first. Prose fields take inline formulas, and each companion
reads from a formula as `familiar.hp`, `familiar.attack`, `eidolon.hd`,
`eidolon.evoLeft`, `animalCompanion.str.mod`, and so on.

**Archetypes.** The familiar's **Archetypes** field and the animal companion's
**Archetype** field take one or more names, separated by commas, and suggest the archetypes
in the loaded packs. When a pack has the archetype (a catalogue entry named
"Valet (Familiar)" or "Bodyguard (Companion)", or an `archetype` block whose class is
`Familiar` or `Animal Companion`), its features replace the table abilities their text
names ("This replaces alertness.") and are added at their own level. A feature with the
same name as a table ability replaces it. Two archetypes that change the same ability
get a warning. A published sheet includes the archetypes it names, so a reader without
the pack sees the same list.

The abilities are a table with one row each: the level, the name, where it came from (an
archetype and what it replaces), and a Notes cell. Notes fold like a talent's, with the
pack's text for the ability under your own note.

Any ability, from the table or an archetype, can also be changed by hand. Type a new name
over it to replace it, or empty the box to put the old one back. Tick it to remove it; it
stays in its level, struck through, so it can be put back. **Add an ability** adds a row
with its own level, name and notes, and its × deletes it. One above the companion's level
is shown dimmed. Notes whose ability is no longer listed, after a rename or an archetype
change, show at the end of the table as not on the list.

These boxes take a number or a formula: the level override, master-level penalty and
highest level, bonus max HP, ability Base, Evo and Misc, the AC
bonuses, CMD and CMB other, initiative bonus, attack Misc, each natural attack's Bonus
and Dmg +, save Misc, skill Ranks and Misc, bonus feats, bonus evolution points and each
speed's bonus. Temporary hit points, armor columns and costs take numbers only. A
level override or base score whose formula fails is treated as blank.

**Level sources.** A companion's level is the sum of its sources: the **Level from** row,
each row added with **Add level source** (a label and a number or formula, such as
`level - 3`), and any bonus a note sends to `<id>.level`
(`{animalCompanion.level += 4}`). A typed **Level override** replaces all of them.
**Highest level** caps the total; blank uses the progression's own cap. The level's
breakdown lists each source.

**Levels past 20.** The familiar, animal companion and eidolon tables are closed forms on
the level (`companionRow`), equal to the printed tables for rows 1 to 20. With the campaign
rule **Companion levels past 20** on, a companion's level can go up to the campaign's
Highest level, or has no cap when the campaign's Highest level is 20, and each +1 ability increase past 20th gets its own row when it is reached.
With the rule off, these three stop at 20 and the conjured companion at 40.

**Campaign rules.** Six rules in the **Companions** group, all off by default: Companion
levels past 20, Animal companion HD limit (an animal companion's HD cannot go above the
value beside it, a number or a formula on the master's numbers, `level + 1` until one is
typed; its level stops at the last one whose HD fit), Animal companion BAB (BAB equals HD), Companion hit points
(the whole hit die per HD for eidolons and minions), Leadership perks and Merged
companions. Each row shows
the **Campaign name** as a badge, or "House rule" when no name is set. Controls that
depend on one of these rules show the same badge.

**Traits and templates.** Every companion has a **Traits** table (source, name, notes) and
a **Templates** panel. A companion template has the same editor as the character's
Template tab: abilities, sub-abilities and tables, all of which take inline formulas. Its
**Kind** marks it a **Simple template** or a **Greater template**, as the character's can
be. A companion's can also be a **Simple class template**, which adds +4 to the ability
picked on it, and `<id>.template.level` is the companion's HD.

A trait's Name box suggests the traits in the loaded packs. A name a pack has gets a ✦
with the pack's text, typing it fills the row's empty Notes cell, and **Fill** does the
same for every empty note in the table. A template's name box, on a companion and on the
character's Template tab, suggests the packs' creature templates. Naming a template that
has no abilities adds the pack's text as its first ability. The numbers its **Rebuild
Rules** line states are written beside it as bonuses: `+4 Str` becomes
`{str.score += 4}` on the character and `{<id>.str.score += 4}` on a companion, and a
natural armor change becomes `{ac.natural += 2}` or the companion's AC and flat-footed
AC. A choice ("Strength or Dexterity"), a size change and an HD table stay as text. A
template the pack calls simple is marked as one when its Kind is blank. A Simple class
template's score is the one picked on the row, so its text gets no score bonus.

**Cohorts and perks.** With **Leadership perks** on, a familiar can be a Familiar Cohort
and an animal companion an Awakened Animal. Either gains a perk slot at 2 HD and every
2 HD after. A Familiar Cohort also gains a feat slot at 1 HD and every 2 HD after. An
Awakened Animal's Intelligence is at least a familiar's at the same HD. A perk's note
applies once its HD is reached.

**Merged companions.** With **Merged companions** on, a familiar and an animal companion
have a **Merge with** picker that lists the other kind. The one it is picked on is the
base, and its tab shows the merged creature. The other keeps its tab for its level,
archetype, ability score picks, tricks and ability notes.

- An animal companion as the base gains the familiar's Intelligence when that is higher,
  the familiar table's natural armor, the familiar's hit points (half the master's) and
  the familiar's abilities. Its level, HD, BAB and saves stay its own.
- A familiar as the base reads the animal companion table at that companion's level less
  **Base form CR**, which counts as at least 1. It gains that row's hit points (8 per HD
  plus Con per HD), feats, skill ranks, natural armor, Str/Dex bonus, ability score
  increases, bonus tricks and abilities. Its level, HD, BAB and saves stay the familiar's.

Each side uses its own level, so a familiar from 10 levels of one class adds a 10th-level
familiar's numbers. Formulas read the merged totals under the base's id.

## Minions

The **Minions** tab holds creatures that are not one of the four companion kinds: raised
undead, constructs, tamed animals. A character has none until one is added. Each minion
reads in formulas as `minion.*`, `minion2.*` and so on.

A minion's level is the sum of its level sources. Its **Progression** panel has one box
each for Hit Dice, BAB, good save, poor save, natural armor, Str/Dex bonus, skill ranks
and feats. A blank box uses the default shown in it (HD equal to the level, BAB at 3/4, full
or half HD, saves by HD). A box takes a number or a formula, and a formula can read the
minion's own level and HD as they are in the same recompute. **Fill with** writes the
formulas of an animal companion, an eidolon or a conjured companion into the boxes, where
they can be edited.

**Hit die** and **HP per die** set hit points; blank HP per die is half the die + 1, or the
whole die under the Companion hit points rule. **Copies** is how many of the creature there
are; each copy after the first has its own damage box. **HD limit, all minions** takes a
number or a formula, and the badge beside it shows the HD of every minion, copies counted,
against the limit.

**Paste stat block** adds a minion from a creature's pasted stat block, read by the same
reader as a monster (see `docs/monsters.md`). The Hit Dice become the minion's typed
level, the scores its base scores, and each attack, speed, feat and skill a row. Natural
armor goes in its Progression box, and BAB picks the full, 3/4 or half rate or is typed
when none fits. The stated totals are kept: any difference goes into the AC bonuses, CMD
and CMB other, the initiative bonus, each save's Misc, each attack's Bonus, HP per die
and bonus max HP. Lines with no box go to Special qualities and Notes. Undo removes the
minion in one step.

**Combat maneuvers.** CMB is BAB + Str + the special size modifier — the AC one the other
way round, exactly as CMD already carried it. The worksheet never worked it out at all, so
a companion that trips or grapples had nothing to read; it now has a line, a **CMB other**
field and a d20 button of its own.

**The conjured companion** — the Conjuration sphere's, on a fourth tab — never had a
worksheet; its progression is the wiki's *Table: Companion*, closed-form, and its base
form adds its own natural armour, good saves and starting scores. It rolls d10 Hit Dice
(d6 for the mage archetype) and takes the full die each plus Con, the way the character's
own levels are counted, rather than the worksheets' 8 a die. Its level is the
**Conjuration sphere's caster level**: the CL on that sphere's row of the Magic Spheres
table, which is the global caster level plus whatever the row itself adds — a typed CL
bonus, or one forwarded at `sphere.conjuration.cl` — and never another sphere's. *Level
from* can point it at a class's levels instead, and the override pins it as on every
other tab; the *level* badge's working says which source it read and what the
master-level penalty took off.

**A conjured companion's casting tradition** follows the character's rule once it casts
(the Magical Companion talent or the mage archetype): each drawback feat and each boon
costs 2 drawbacks ("x2" counts two), and the drawbacks left give spell points by the
tradition table at the companion's Hit Dice, added to its pool. The boons written are
kept as written, and a line can forward what it grants.

**Portraits.** Every companion kind has a **Portrait URL** field on its head panel; the
picture shows beside the identity fields, the way the character's own portrait does.

### Equipment, and what it does

Every companion has an **Items** panel: the slots its body type allows (the animal
companion's, keyed by slot name) and everything with no slot — a familiar's ioun stone, a
bag tied to the saddle. Each row is four fields, and the fourth is the point of it:

| Field | |
|---|---|
| **Worn** | a tick. Untick it and the row still says what it would do, and stops doing it |
| **Item** | what it is |
| **Cost** | what it cost |
| **Effect** | prose — so it reads `{…}`, and so it **forwards** |

Which works because every number a companion rolls or is asked for is now a destination
under its own name: the six ability scores, the three armour classes, CMD and CMB, attack
and damage (all attacks or one, by the attack's own name), the three saves, initiative,
hit points, and each skill —

```
Belt of giant strength   {animalCompanion.str.score += 4 as enhancement}
Ring of protection       {animalCompanion.ac += 1 as deflection}
Amulet of mighty fists   {animalCompanion.attack += 1} {animalCompanion.damage += 1}
Collar of alertness      {animalCompanion.skill.perception += 5} {animalCompanion.init += 2}
```

The belt is written where the belt is, once, and the attack, the damage, the CMB, Climb
and Swim all move because the *score* did. Bonuses arrive typed and stack by type like
any other, they show in gold beside the column they land in, and they point back at the
row that sent them. Damage stays the free text it has always been — `1d6 plus grab` is as
common on these rows as `1d6+7` — so what a rule adds to it is a number kept beside the
column and added to the roll's flat part.

**Armor and barding.** The Armor slot has its own row, titled *Barding* on the animal
companion and familiar, with the armor columns from the Equipment tab: type, AC,
enhancement, max Dex, ACP, weight and cost.

- The bonus counts on AC and flat-footed AC, not touch or CMD.
- Max Dex caps Dex on AC and touch.
- ACP applies to Str- and Dex-based skills, whichever sign it is typed with.
- Medium and heavy armor cut a land speed by a third, to the square (40 → 30, 50 → 35,
  60 → 40 ft.). Medium and heavy barding also set a fly speed to 0. A cut speed carries a
  badge saying why; heavy armor's says it runs at ×3.
- An armor bonus forwarded at the companion, such as mage armor, does not stack with it.
- On the animal companion the row appears only for body types with an Armor slot.
- Enter the armor table's weight and cost. The row shows the weight and cost for the
  companion's size: barding for a Large creature weighs ×2 and costs ×4. An eidolon's or
  conjured companion's armor is priced as for a humanoid unless its base form is not a biped.

A companion acts on its own initiative, so it rolls on its own sheet: **d20** buttons
sit on the Init tile, on each save total, on each ability's Mod, on every skill and on
every natural attack, and what they copy is titled *Angou's Hoot — Bite* rather than
Angou. The master's conditions stay the master's. The damage column here is free text,
so `1d6+7` is rolled and `1d6 plus grab` is carried along as a note instead of being
truncated to the dice — see
[Rolling it at the table](using-the-sheet.md#rolling-it-at-the-table).

Where the worksheet's formulas and its own tables disagreed, the tabs follow the
tables: the animal companion's and eidolon's BAB, saves, skill ranks and Str/Dex bonus
are looked up by **level** (the sheet's cells keyed the level table by HD, which
gave a 1st-level companion the 2nd-level row); the animal companion's touch AC leaves
natural armour out; the eidolon's total attack keeps its size modifier. Only what is
typed is saved; every total is recomputed on load, and `tests/model.test.mjs`
checks the table rows, the familiar's halving, and the round trip.
