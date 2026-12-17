# Tasks

Findings from the Cook's Assistant play-through of 2026-09-04 (see `.harness/screenshots/claude105n-*`), ordered by
what a player notices first. Each task lists the evidence, the cause where known, and how it is verified.

## Server

- [x] **Quest points double-counted on completion.** Fixed: `questPointsFor` in `quest.ts` sends the total
  once, so a first one-point quest shows 1, not 2 (`quest.test.ts`).
- [ ] **Quest points show 0 after relog.** Separate client login-protocol bug, not the quest logic. The server
  sends the points config in `init()` (`player.ts:291`, verified queued as `101=1`), and the client applies no
  varp reset, yet varp 101 reads 0 in game while a later init config like 427 sticks. Re-sending the same config
  after the player is in game applies it (proven with the new `varp` harness op). Likely the first config in the
  login flush is misaligned. Fix candidate: resend the quest tab on the client's first in-game tick, or find the
  flush-ordering fault. Verify: `player.varp(101)` in a scene test after a placed-complete login.
- [x] **Quest journal lines clipped.** Fixed: wraps at 331 px; `journal.scene.test.ts` checks every line's rendered width. `quest-journal.plugin.ts` wraps at 395 px, the journal text widget is 331 px
  wide, so long lines lose both edges (screenshot 005). Wrap to the widget's width. Verify: scene test reads the
  journal widgets and asserts every line fits.
- [x] **Journal after handing an ingredient in.** Fixed with `@str@` lines (`cooks-assistant-quest.plugin.test.ts`). Stays "I have found a bucket of milk to give to the cook"; 2006
  reads "I have given the cook a bucket of milk." (struck through in later clients). Update
  `cooks-assistant-quest.plugin.ts` for milk, flour, egg. Verify: unit test of the journal handler per state.
- [x] **`[debug] see issue #417` stubs leave the player stuck.** Ported to `applyDelay` + `tickQueue.requestTicks` per the timing proposal: pickables, hopper, controls, crates, prospecting, sheep, Taverly ladder; unit tests on `createPlayerHarness`, `wheat.scene.test.ts` end to end. Pickables (wheat, cabbage, onion, potato, flax),
  mill hopper, hopper controls, crates, prospecting, sheep shearing and the Taverly ladder set `busy` and never
  clear it; the player cannot walk until relog. Restore the behaviour with tick tasks (`schedule` / `ActorTask`)
  so wheat can be picked and flour milled. Verify: unit tests per plugin driving ticks; scene test picking wheat.
- [x] **No pot on the kitchen table.** Spawn added at 3211,3212 (the table by the range); tile chosen from the scene, 2006 exact tile unverified. The cook's own line says "there should be one on the table in here"; 2006
  had a pot spawn there. Add the item spawn. Verify: scene test placing the player in the kitchen sees the pot.
- [x] **Cook dialogue typos were corrected.** Restored. 2007 text: "Its all standard cook's issue uniform...", "stripey
  trousers ensemble - it works. It make you looks like a real cook." Restore for authenticity. Low priority.
- [ ] **Object changes are not seen by other clients.** A gate opened by one player toggles in the global instance
  but a second client keeps showing it closed and gets "Custom object" when clicking it (admin only). Find why
  chunk object updates are not broadcast to players already in the chunk. Verify: live scene test with two clients.
- [ ] **Unverified for 2006, decide with a source:** the cook's extra hints about taking a pot and buying a bucket;
  the option text "Can you make me a cake?" vs the spoken line; the "You still need to get:" punctuation.

## Harness

- [x] Widgets in hover-only layers are clickable (`inside` vs `visible` in `Widgets.java`); the completion screen
  closes by its button.
- [x] `varp` op and `player.varp(index)` read a client player-variable, for asserting what interfaces render.
- [x] `placePlayer({ quests })` seeds quest progress into the save, so a scene can start mid- or post-quest.
- [ ] `time_advance` in live mode returns every observation since the previous call, not just the window; document
  or add a `since` option.

## Music

- [ ] **Backlog: find a complete OSRS soundfont.** The live one is the operator's `Old_School_RuneScape.sf2`
      (Polyphone, Rodolfo Ruiz-Velasco), on the host at `/opt/runejs/config/soundbank.sf2`, served as cache archive 13.
      It has all 128 GM programs and its kits in bank 128, but the standard kit lacks keys 31-34 and 67 (sticks, square
      click, metronome click and bell, high agogo): 2,830 silent notes in 44 songs and jingles (jingle 71 12%, In
      Between 7%, Incantation 5.5%, Al-Kharid 5%). A font whose standard kit has those keys, and is otherwise as complete,
      would replace it server-side only (no client release). Until then the client's kit fill (rune-js-music, next
      client release) borrows them from the same font's kit 9. Its guitars (29/30) sound like a frog; a real
      distorted guitar would come from a mod overlay (MUSIC-PLAN.md, Future). Keep the font out of git.

## Mods

- [ ] **Backlog: real file formats for mods' cache data.** Mods store Jagex's binary kinds as `.dat` (models,
      framemaps, frames, sequences, maps later); songs are already standard `.mid`. Not a priority. Later, look at
      each kind: some may map to an existing format (e.g. a model to a standard 3D format, with a converter in the
      importer), some may be custom config files (JSON like item and NPC configs), and some may need their own tool to
      convert to and from. Don't invent extensions in the meantime (the operator, 2026-12-17).
- [ ] **Backlog: sound effects as a mod kind (MODS-PLAN M8).** GWD is silent: OSRS sends sounds for attacks, deaths,
      impacts and the Bandos door's gong, but mods have no sound-effect kind and OSRS sound ids aren't 435's. First
      check whether OSRS's synth sound format matches 435's (Jagex's synth format); if it does, the import is a copy,
      not a conversion. Then codec, registry, build, importer roots, and sounds on NPC attacks and objects.
