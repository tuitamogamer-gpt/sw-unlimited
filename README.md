# Star Wars Unlimited · Command

Play Star Wars: Unlimited against a tactical AI with scripted card abilities and
automated rules. English is the default interface language; Serbian (Latin) is
available from the EN / SR language control. Card names and printed card text
retain their official English wording.

**[Play online](https://sw-unlimited-mu.vercel.app)**

![Choose a matchup](docs/screenshots/command.png)

[Mobile deck selection](docs/screenshots/command-mobile.png) ·
[Mobile battle](docs/screenshots/battle-mobile.png) ·
[Desktop battle in Serbian](docs/screenshots/battle-sr.png) ·
[Mobile battle in Serbian](docs/screenshots/battle-mobile-sr.png) ·
[Combat damage](docs/screenshots/combat.png) ·
[Background artwork and prompts](docs/visual-assets.md)

## Included decks

20 verified starter and Spotlight decks, each with 50 main-deck cards, a leader,
and a base:

| Product | Leaders |
| --- | --- |
| Spark of Rebellion | Luke Skywalker, Darth Vader |
| Shadows of the Galaxy | The Mandalorian, Moff Gideon |
| Twilight of the Republic | Ahsoka Tano, General Grievous |
| Jump to Lightspeed | Boba Fett, Han Solo |
| Legends of the Force | Qui-Gon Jinn, Darth Maul |
| Secrets of Power | Padmé Amidala, Chancellor Palpatine |
| A Lawless Time | Leia Organa, Jabba the Hutt |
| Ashes of Empire | Luke Skywalker, Emperor Palpatine |
| Homeworlds | Grand Moff Tarkin, Chewbacca |
| Intro Battle: Hoth | Leia Organa, Darth Vader — 20 HP bases |

## Custom decks and card library

Choose **Import a deck** to paste a SWUDB JSON export, a text list, or a public
SWUDB deck link, or upload a `.json` / `.txt` file. Review the card list and
validation results, then save it for yourself or the AI. Saved custom decks
can be selected, inspected, exported, and removed in your browser collection.
See [import formats and validation](docs/custom-decks.md).

The **Card library** indexes 2,775 normal printing records across 12 sets.
The engine supports 2,673 records, including tokens. The December 26, 2026
index includes 194 Icons 2027 card numbers and two tokens. Of these, 92 cards
and both tokens use verified existing definitions. The remaining 102 numbers have
incomplete data and cannot be played. See [card coverage](docs/card-catalog.md).

Custom matches use Solo Premier construction rules with all available sets;
tournament rotation and suspensions are not enforced. Sideboards are validated
and saved but are not used during a single game.

## Game modes

The controls under the selected matchup open these modes.

- **Deck builder** lets you create a deck, copy an existing list, filter cards,
  edit the sideboard and save a validated copy to either seat.
- **Best of 3** starts the selected matchup against the AI. Two wins end the
  series early. A draw counts as one game and gives neither side a point.
  Swap cards one for one between games. The AI keeps its initial list.
  Your saved collection remains unchanged. The current checkpoint includes the score.
- **Draft** lets you pick cards at a simulated four-seat table. **Sealed**
  supplies six practice packs. Build at least 30 cards and face an AI with
  its own pool. Pack contents are sampled for practice without commercial
  rarity or foil distribution. See [deck validation](docs/custom-decks.md).
- **Play a friend** creates a [private online room](docs/rooms.md) for two
  players. A single Node host works in memory. Vercel requires the shared
  [Supabase room migration](supabase/rooms.sql).
- **Statistics** groups up to 50 saved solo games by leader, deck, opposing
  leader or leader matchup. Filter by format or difficulty. Each game in a
  series counts separately. Earlier reviews may lack a deck ID.

## Playing

Choose your deck, an opponent deck, and an AI difficulty. During setup, keep or
mulligan your hand and select exactly two cards to become resources. During the
action phase, play cards by paying their cost, attack with ready units, or use a
leader or card ability. Actions alternate between you and the AI.

**Random matchup** chooses two different ready-to-play decks with equal base
health. It changes the selection without starting a game. Open either large
leader card to inspect its list. The two buttons in the deck archive let you
switch between your seat and the opponent while browsing. Search also matches
the set code, leader subtitle and playstyle.

Use the star on a starter or Spotlight deck to add it to **Favorites**.
The star beside **All decks** shows your favorites. Search accepts words
in any order, including leader names, set names, bases and aspects. For
example, `amidala padme` finds Padmé Amidala. Select either leader in the
floating launch bar to change whose deck you are choosing.

Use **Swap decks** to try the matchup from the other side. Each difficulty has
a short explanation, and mixed base health is shown before starting a match.
Select **Your deck** or **AI opponent** in the mission panel to jump to the deck
archive with that seat active. While you browse the archive, a launch bar keeps
the current matchup and **Start battle** within reach.
Cadet uses simpler individual decisions with more varied priorities; Commander
and Grand Admiral retain their coordinated tactical play.

The gold lightbulb opens **Tactical hint** during supported decisions. It
shows one legal action and the reason for it. You can inspect the suggested
card or go back without taking the action. The adviser evaluates your visible
board and hand using a fresh copy of the Grand Admiral decision policy. It
has no access to the other hand or the opponent's plans. Complex prompts
and guided lessons do not offer hints.

**Settings** lets you switch between **Glacier outpost** and **Canyon
frontier** without leaving a battle. Press **F** for full screen in browsers
that support it. The pause button in the upper right of the lobby stops the
background animation. The game remembers this choice. Reduced motion or a
browser data saver setting automatically selects a still image.

On wide screens the two most recent public plays appear to the right of the
arenas. Select either card to inspect it. During setup this area shows your
leader or cards from your own hand. Hover over a card or focus it with the
keyboard to read its printed text.

Use the radio button in the top bar to show or hide the battle log. On small
screens it opens the log in a dialog. Expand the desktop log for the full
history and the latest AI decision. Filter by round or use the up arrow to
return to the latest move. Arena labels count units on each side and mark
available actions or targets. The end screen reports both bases’ remaining HP.

Under **Settings**, choose **Normal**, **Fast** or **Instant** battle speed.
Fast shows plays for 1.2 seconds and damage for 0.8 seconds. Instant goes
directly to the resolved board. During a sequence use **→** to advance or
**End** to skip the remaining previews. Both controls are also available
on touch screens. Optional **Sound effects** are synthesized on the device
and are off by default.

![Battle with both arenas](docs/screenshots/battle.png)

When a card asks for a choice, the decision bar names it beside **Your turn**
and the option dialog shows it as the **Source**, which opens the card when it
can be identified. Choosing a number uses a stepper with direct picks for short
ranges, and cards shown for a choice sit in the middle of the dialog. In the
card inspector an upgrade's numbers are shown as the power and health it adds.

The interface distinguishes resource selection from playing cards. Hand cards
show their effective play cost and action status. A card that cannot currently
be played explains why. Claiming initiative ends your actions for the round and
gives you the first action next round. At regroup, adding one resource is
optional; you can keep your entire hand.

Choose **Fan view** beside your hand to try a separate hand tray. In that mode,
**Hand** or **H** opens and hides your cards; **Esc** closes the tray. Resource
selection opens it automatically, and playing a card hides it before targeting.
Desktop cards fan out to fit the available width and lift on hover or keyboard
focus; touch screens use a scrollable spread with accessible inspection buttons.
The tray shows ready resources, the number of cards with a legal play, and
selection progress when choosing resources.
**Classic view** (the list icon on a phone) restores the always-visible row. The
selected view is saved with your preferences. Both views offer previous/next
buttons when cards overflow. Focus the hand and use **← / →**, **Home**, and
**End** to browse without playing a card. Press **I** on a focused card to
inspect it; **Enter** chooses it. Reopening the fan returns to the last focused
card while it remains in your hand.

When Ambush is available, choose **Use Ambush** (or click the marked unit), then
choose a highlighted enemy unit. **Skip Ambush** declines this attack. The unit
can attack while exhausted; Ambush does not ready it. See [Ambush](docs/ambush.md).
When several abilities trigger together, each choice shows its source card and
ability name. **No effect now** explains an available choice that currently has
no legal effect; it can still be resolved in the chosen order.

On desktop, hover over a visible card for a compact artwork preview without
clicking. This works in the classic hand, on the battlefield, and in deck lists and the
card library. Clicking retains the card's normal action or inspection behavior.

On a phone, Ground and Space are tabs within a single-screen battlefield. Your
classic hand and current decision stay visible. Base and leader cards have artwork and
inspection controls; the battle log and reference information open separately.
Landscape phones use a side panel for the hand and commands. Exhausted units
keep grayscale artwork with a small red token beneath it. Cards settle into
play; damage, healing, and lost shields have distinct brief effects. Red damage
counters follow the [physical tabletop references](docs/battle-visual-reference.md).
Reduced-motion preferences keep the numbers without movement. Crowded rows
show when more cards are available by scrolling.

The battle table has one top bar on every screen size: back to Command, the
round and phase, account, battle log, rules help, language, settings, and a new
game. Units take their size from their arena lane, so they fill large displays,
shrink as a lane fills up, and scroll only when a lane is truly crowded.
**Compact cards** in Settings keeps units and hand cards smaller. Viewing your
resources shows which are ready and which are exhausted.

At normal speed, damage resolves in 1.6-second exchanges staged above the dimmed table. In
combat the attacker winds up and strikes; when the defender deals damage back,
the two cards meet in the middle. A struck card flashes, recoils, and shows the
exact damage, and its health changes from the earlier value to the new one. A
unit that leaves play is stamped **Defeated**, a base at zero **Destroyed**, and
a dot beside each role shows whose card it is. Card abilities are separate
**Ability damage** exchanges that fire a projectile instead of striking, so they
cannot be confused with combat. On the table the real participants are ringed
while the exchange plays; when it ends, damage counters land on their cards, base
health counts down, and a defeated unit is shown leaving its lane. With reduced
motion the same result appears at once, without movement.

Hits of five damage or more, and hits that remove a card, land harder, and a hit
on your own base flashes the edges of the screen. Each round opens with a short
banner across the arenas while the round number ticks over in the top bar. The
initiative token rings when it changes hands, resource pips fade between spent
and ready, a deployed leader arrives in gold, and the end of a match has its own
entrance. None of these takes input or delays a decision.

At normal speed each opponent play first appears as a large, full-color card for three seconds,
then its card appears on the table. Consecutive plays are shown in order, with
actions paused until the sequence finishes. On phones, the destination arena
opens automatically. Events, upgrades, and leader deployment also get a preview.

Inspect a card to read its rules, zoom its artwork, view attachments, and use
its currently legal action. Expand **Rules help** for its keywords and leader
deployment rules. Deck details include a searchable card list,
type filters, and a cost curve. Starting another game asks before replacing an
unfinished match.

Optional ability prompts identify the source card and its exact effect before
offering **Use ability / Skip ability**. The bot also cancels the engine's
explicit no-effect warning instead of paying for an ability with no effect.

The six **Training missions** cover resources, space Ambush, leader deployment,
Shield, bypassing Sentinel and striking before a defender with Shoot First.
They use real engine positions. Follow the highlighted legal
choices and complete each lesson; progress is kept in your current player scope.
If the mission list cannot be loaded, retry it directly without reloading the
app or blocking ordinary battles.
Finished matches show a **Battle review** with recorded choices, public damage
and up to three key moments. The lobby shows wins, losses and draws for the finished reviews still in your history.

With [Supabase accounts and cloud saves](docs/account-cloud.md) configured,
email sign-in and optional Google sign-in carry decks, settings, the current
game, reviews and verified training progress between devices. Local copies and
queued changes remain available during a sync outage. Conflicting changes ask
which version to keep. Guest play works without this configuration.

The AI uses the same legal action system as the human. It evaluates lethal
attacks, base defense, unit trades, Sentinel, shields, its resource curve,
leader deployment, and initiative. It sees its own hand and public information,
without access to your hidden hand, deck order, or shuffle seed.
See [AI design](docs/ai.md).

## Run locally

Requires Node.js 24.

```sh
npm ci
npm run engine:setup
npm run dev
```

Open `http://localhost:5173`. Vite forwards API requests to the Node server on
port 3001. To serve a production build from one process:

```sh
npm run build
npm start
```

Open `http://localhost:3001`. `PORT` and `HOST` configure the server address.
Alternatively, use `docker build -t swu-command .` followed by
`docker run --rm -p 3001:3001 swu-command`.

## Rules and data

The MIT-licensed [Forceteki engine](https://github.com/SWU-Karabast/forceteki)
executes rules and card abilities. Its source is vendored at a pinned commit.
Decks with unsupported cards are rejected. Full script coverage is not a claim
that every possible card interaction is free of bugs.

Local correctness and hosting compatibility fixes are documented in
[upstream patches](docs/upstream-patches.md), including the regression test for
grouped Advantage triggers.

Card definitions use a local snapshot so playing does not depend on a live card
API. Card artwork loads from the card CDN. The three game backgrounds and both interface fonts are served locally. The official rulebook, errata, API sources,
and separately identified Reddit / BoardGameGeek interpretations are documented
in [rules and sources](docs/rules-and-sources.md). See
[rules version](docs/rules-version.md) for the implementation's version boundary.

## Validation

See the [10 October 2026 interaction audit](docs/interaction-audit-2026-10-10.md)
for verified behavior, fixes, and remaining upstream coverage gaps.

```sh
npm test
npm run test:smoke
npm run cards:check
npm run test:card-interactions
npm run build
npm run test:ui
npm run test:custom-ui
npm run test:series-ui
npm run test:rooms-ui
npm run test:workshop-ui
npm run test:motion-ui
npm run test:preview-ui
npm run test:ambush-hover-ui
npm run test:damage-ui
npm run test:menu-ui
npm run test:account-ui
npm run test:guidance-ui
npm run test:hand-ui
npm run test:storage-ui
npm run test:training-ui
npm run test:review-ui
npm run test:cloud-ui
node scripts/sync-card-catalog.cjs --check
```

The UI check requires Chromium (`npx playwright install chromium`) and uses a
local HTTP server with a deterministic, encrypted game checkpoint. It checks
manual card plays (including from the card inspector), artwork and zoom,
searchable deck details, loaded base artwork, portrait and landscape viewport
bounds, arena tabs, confirmation dialogs, language persistence, and game
restoration after a lost action response.

The motion check follows real engine actions through entry, repeated damage,
and shield loss. It verifies exhaustion tokens, image-only grayscale, effect
expiry, reduced motion, and portrait/landscape bounds.
The opponent preview check measures the three-second hold, queued plays,
blocked actions, image fallback, arena placement, and refresh during a preview.
The menu check exercises Yoda's player-selection toggles and U-Wing's numbered
selection order through real native actions and the mobile/desktop interface.
The guidance check resolves simultaneous space Ambush and When Played abilities,
including a choice with no current effect. The storage check covers invalid
preferences and custom-deck changes shared between browser tabs.

Tests exercise real games, manual human play from setup through regroup,
information privacy, illegal action rejection, and restoration of encrypted
checkpoints. The upstream engine includes its own detailed rules tests under
`vendor/forceteki/test`.

The custom-deck checks cover invalid lists, alternate printing identities,
special deck-building rules, real matches from ten expansion pools, and
restoration on a fresh server with no custom-deck library. The browser test
imports files and text, selects both custom decks, plays a unit, and restores
the match after removing the saved deck lists.

## Saved games and hosting

Optional [Google sign-in](docs/google-sign-in.md) separates each account's local
decks, preferences, and game checkpoint. Guest play remains available. Saves
stay in this browser; sign-in does not add cloud sync or extend game expiry.

Games are stored as encrypted browser checkpoints for six hours from creation.
The host can restore a game after its server instance changes without exposing
hidden cards. Use one browser tab per game. For local persistence across server
restarts, configure a stable `SWU_SESSION_SECRET`; development otherwise uses a
temporary key.

The client saves the checkpoint and its version together, limits request wait
times, and attempts a read-only restore if an action response is lost. It never
automatically repeats an uncertain action. Connection and browser-storage
problems are shown with a recovery message.

Custom deck recipes are included inside the encrypted game checkpoint, so
removing a deck from the collection does not prevent resuming that game.

See [deployment](docs/deployment.md) for Vercel build and environment settings.
The AI is a local tactical system and needs no LLM service or API key.

This application supports 1v1 Premier. Twin Suns is a different multiplayer
format. Product details and deck-list sources are in
[deck data](docs/deck-data.md).

Unofficial fan project. See [licenses and credits](THIRD_PARTY_NOTICES.md).
