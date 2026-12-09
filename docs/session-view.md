# Session view

The session Overview puts an action board beside health, resources and effects.
Character reference panels sit below and no longer stretch to match the tallest
panel. Existing reference-card choices remain available through **Arrange cards**.
The automatic arrangement puts resources immediately below health.

## Actions tab and session board

Build and edit actions on the **Actions** tab. The left list groups actions and choice groups by action type (`Standard`, `Movement`, `Swift`, `Immediate`, `Attacks of opportunity`, `Full round`, `Free`) with search filtering, drag-to-reorder, and an **On board** toggle. Actions hidden from the board can still be used as steps inside a routine.

Create actions with **+ New action…** presets (`Custom attack / blast`, `From weapon`, `Save / spell / utility`, `Full-attack routine`, `Buff / resource`, `Blank action`) or **+ Group**. The right pane shows a live board card preview, a live Roll20 output preview (`Roll template`, `Plain /roll`, `PF Community`) with one-click copy, and composable blocks:

- **Attack & damage** (stackable): link a weapon or pick a base (`Melee`, `Ranged`, `Combat maneuver`, or `Custom formula`), set damage dice/formula, damage type, crit range, crit multiplier, attack set, extra attacks, attack modifier, and labeled damage riders (unmultiplied on crits). Stacking multiple Attack blocks on one action exports each block cleanly to Roll20.
- **Save / check**: set saving throw type, DC formula, effect, spell resistance, or an optional d20 check roll.
- **Cost & effect**: add one or more resource costs and gains, healing, temporary hit points, and buffs to switch on or off with inline duration settings.
- **Details & notes**: range, targets/area, duration, and notes (with an option to include notes in Roll20 posts).
- **Modifiers & toggles**: add toggle pills, pick-one choices, or Roll20 `?{…}` prompts (including presets such as *Power Attack*, *Point-Blank Shot*, *Flanking*, *Sneak Attack*, *Extended Range*, and *Gather Power*). Card toggles and choices appear directly on the session board card and update attack, damage, cost, range, DC, and Roll20 output without spending an action.
- **Routine**: add `Then` steps or `On hit` / `On crit` / `Afterwards` follow-ups.

Inside an action's header, **Link feature (optional)** links a weapon, class feature, feat, talent, veil, or readied maneuver to inherit its details. A known maneuver or stance is offered under the action type it initiates with (a Standard strike under Standard, a stance under Swift), and takes its type, discipline, range, target, duration, save, and rules text; a veil takes its chakra, descriptor, and text from the veil catalog. Moving a maneuver to another action type shows what it normally costs.

Drag an action by its ⠿ handle to reorder it, drop it on an action-type heading to move it there, or drop it into a choice group. **Edit** on a session board card opens that action on the **Actions** tab. **Duplicate** copies an action so variants can be built from a base action.

**+ Group** creates a choice group such as Kinetic blasts or Full attack variants. On the session board, the group shows choice buttons and only the selected option beneath them. The **Choices** heading collapses the buttons while keeping the selected action visible. Switching choices spends nothing. Ungrouping keeps all member actions. Groups cannot be nested. Selection, grouping, and order are saved with the character; layout edits can be undone.

Attack and damage values stay visible on closed cards, with separate Roll20 copy buttons on both the **Actions** tab and the session board. A routine of several attacks is summarized by bonus, highest first (`16 attacks · +40 ×9 · +38 ×2 · +35 · +30 · +25`); the full list is in the tooltip and in the copied text. Each card carries its action type as a tag beside its drag handle and as color on the card, both in that type's hue, matching the counter tile it spends. **Theme & layout** chooses which of the two to show (tag, color, both, or neither) and how much color. Under the title sits one muted line with range, targets, save, duration, resource costs, gains, and buffs. A formula error appears on the card.

Range, targets/area, save/DC, duration, and notes accept inline values such as `{caster.dc}` and are included in Roll20 posts. Actions with no attack or damage rolls (such as save-only abilities) show a **Copy for Roll20** button that posts their save, details, and notes. Formula-accepting boxes show a gold right-edge marker matching the rest of the sheet.

Four more fields build multi-attack routines without retyping the weapon.
**Extra attacks** repeats the highest attack: a count (`3`, or a formula) for a
flurry, Haste or Rapid Shot, or comma-separated groups with their own modifier
(`1 @ -2, 2 @ -6`) for off hands and grown arms at different penalties. Extras
land after the weapon's own iteratives. **Attack modifier** shifts every attack
roll and crit confirmation, such as `-2` for a two-weapon style. **Extra damage**
adds dice and a formula to each hit as a rider: on the Damage roll, and once,
unmultiplied, on the crit damage line, the way the weapon's own riders behave. **Attack set** as *Highest bonus only* drops the
reduced-bonus iteratives, as a legendary monk's flurry requires. A monk's routine
is then one choice group: *Full attack* (the linked unarmed strike, full round),
*Flurry of blows* (the same link, highest bonus only, extra attacks `3` from 16th
level, plus `1` while hasted), an *Elemental flurry* that adds the kinetic fist as
extra damage, and a veil's special attack action as a standard action with extra
attacks `1` and attack modifier `-2`, one card per arm count. A multiweapon
routine with grown arms is one card too: the primary hand keeps its iteratives
at the two-weapon penalty in the attack modifier, and each further arm is a
group, such as `1 @ 0, 2 @ -max(0, 4 - essence.shoulders), 2 @ -8`. Every field
accepts inline values such as `{class.legendary_monk.level}`; a veil's essence
reads by its slot, `essence.hands` or `essence.shoulders`. The fields also apply
to a custom attack formula and to class features defined in Progression.

**Use** spends the action and configured tracker cost together. If either is
unavailable, neither is spent. Resource costs increase the tracker's spent or
accumulated count; draining meters therefore show less remaining. Undo restores
both. Using a card does not automatically roll, select targets, apply damage,
expend spell slots or mark a maneuver expended. Attack shortcuts offer separate
Roll20 copy buttons: a single attack normally, all iterative attacks for a
full-round card. These retain the sheet's condition adjustments.

Movement uses a movement action first, then an unused standard action. Full round
uses both. On your turn, immediate actions also spend swift actions. Between turns,
an immediate reserves a swift on the next turn and blocks another immediate until
that turn ends. **End turn** and **Start my turn** make this distinction explicit;
**Next turn** is a shortcut from one turn to the next. Actions and AoOs refresh at
the start of your turn, a round comes off every ticked buff with rounds left (one that
runs out switches off, and the Undo label names it), and **bleed** deals its damage. **Reset encounter** restores all actions and clears any
reserved swift; it preserves cards and does not reset daily resources.

Counter **−** uses the same action rules. **+** restores only the selected counter.
The settings also expose spent-count overrides and reserved swift for exceptions.
Conditions, movement distance, flat-footed restrictions and special action rules
still need the player's judgment.

## Extra actions and AoOs

Every maximum accepts a number, character formula, or `unlimited` / `∞` (or check **Unlimited** in Action limits on either the **Actions** tab or the session board). Unlimited pools show `∞`, never run out when used, and still count uses taken this turn. For Combat Reflexes, set the AoO maximum to `1 + max(0, dex.mod)`. Alternatively, keep its base at 1 and put `{actions.aoo += max(0, dex.mod)}` in the feat's existing description. Use one method to avoid double counting. Other bonus destinations are `actions.standard`, `actions.move`, `actions.swift`, and `actions.immediate`.

Action relationships follow the [Pathfinder action types](https://www.aonprd.com/Rules.aspx?ID=129),
[immediate-action rules](https://aonprd.com/Rules.aspx?ID=159) and
[attacks of opportunity rules](https://www.aonprd.com/Rules.aspx?ID=102).

The `session` property saves card choices, folds, turn state, spent counts and
maximum formulas in the character export. Linked entries resolve by kind and name
so rearranging the source list does not silently change a shortcut. If a source is
removed, renamed or ambiguous, the card is disabled; **Make custom** retains its
title and any available details. Attack rows that share a name are listed by
attack type, and rows of the same name and type by their order among themselves
(`Blade (Alt Melee 2)`). Other duplicate source names are omitted from the picker.

## Legacy Progression class features

Older saves with class feature actions defined under Progression keep working. Any unpinned entries appear under **Unpinned class features from Progression** on the **Actions** tab, where **Move to Actions** converts them into regular actions and updates routine links.

## Routines

Every ability and choice group has a **Routine** in its editor: an outline of
steps. **+ Step** adds one at the top; a step's **+ Under** adds one that
follows it, indented under it. Each step names a class feature, a session
card, a choice group, or an attack or ability straight from the sheet, and says
when it happens:

- **Then, same Use** runs with the card. Its rolls copy with the card's, and its
  resource is paid with the card's. The card's own action covers it.
- **On a hit**, **On a crit** and **Afterwards** are offered once the Use is
  done. Each can change the action cost (for example to **Free**), waive the
  resource cost, be required, and carry a reminder of the feat that grants it.

A step can also change the rolls for that step only: **Attacks** (one attack,
the iteratives, or the highest bonus only), an attack modifier, extra attacks
and extra damage. A blender's full attack is then one card: a Full round card
with no rolls of its own and `then` steps for the weapon's iteratives, a bite,
two claws (the second at −5) and a kinetic blast, with Rend **On a hit** under
a claw.

**Use** checks every `then` step before it spends anything. If one cannot run
(a missing target, a cycle, or not enough of a resource once all the steps'
costs are added up), nothing is spent. A step pointing at a choice group runs
the group's selected option; as a follow-up it offers each option.

The closed card lists its `then` steps and its branches. **Routine** copies the
whole Use for Roll20: one message per step, then one card of buttons for the
branches, a row for each kind and the step it follows (`On a hit after Claw`).
Clicking a button posts that step's roll, and Roll20 asks any question in it at
that point. A button posts one message, so a step with more than nine attacks in
the Pathfinder format gets a numbered button for each card. Paste the copy into
the chat as it is. Roll20 rewrites the button text when a saved macro is edited,
and the buttons stop working.

For example, give Infernal Musician an **Afterwards** step to a Totems choice
group, set its action cost to **Free**, and put the feat granting it in the
reminder. Free changes only the action cost. **Waive resource cost too** is a
separate setting. Neither changes the target ability itself.

Pending follow-ups appear above the action board with their details and values.
Using one offers the steps under it in turn, and the target's own routine with
them. Optional steps can be skipped. Resolve or cancel the chain before other actions
or a new turn. Cancel keeps costs already paid; Undo reverses the last activation.
Pending steps survive saving and reloading. Missing targets and cycles cannot
spend costs, and can be recovered through editing, Undo, or cancellation.
Routines record player-configured rules; they do not interpret feat text. Links
saved before routines load as **Afterwards** steps.

Cards use one column by default, two for choice groups, a card with one step or
more than four attacks, and three for several steps. The card editor can override this with **1, 2, or 3
columns**. Spans shrink automatically when the available screen space is narrow.

## Chain checks

Run `node tests/session-chains.test.mjs` for costs, chaining, cycle prevention,
undo and persistence. Open `tests/session-chains-browser.html` through the local
server for class-feature editing, pinning, widths and linked choice interactions.

Run `node tests/session.test.mjs` for action relationships, formulas, atomic costs,
undo, persistence and shortcut resolution. Serve the repository and open
`tests/session-browser.html` to exercise real component bindings, editing and folds.
