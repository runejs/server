# Music plan: boss themes for The Unholy Grail

Seat `rune-js-music`, worktree `RuneJS/music/server`, branch `feat/music` (off `feat/dynamic-quest-system` 2607aa49).
Goal: the operator's own songs, adapted, as boss music for Sir Mordred (Keep Le Faye) and the False Knight. Sir Mordred
first, end to end. Status: **step 2 built and proven (Sir Mordred); see Progress at the end.**

## 1. How the 435 client plays music (verified)

**There is no game soundfont in 435.** The client plays standard MIDI files from the cache through whatever Java's
`MidiSystem.getReceiver()` returns. The game's own instrument patches came with later revisions.

Evidence:
- `MidiPlayer` (client `sound/MidiPlayer.java`) does `receiver = MidiSystem.getReceiver()` and
  `sequencer = MidiSystem.getSequencer(false)`, and plays the cache bytes with `MidiSystem.getSequence(bytes)`. It only
  filters messages: it tracks held notes, rescales CC7/CC39 channel volume by the music volume (a square-law curve), and
  on reset sends all-notes-off, reset-controllers, **bank select 0 and program 0 on all 16 channels**.
- The client loads archives 0 to 12 only (`GameStartup`). **Archive 6 = songs** (459 groups, ids 0..646, named: group
  names hash `"scape main"`, `"lightwalk"`, ...), **archive 11 = jingles** (232 groups, ids 0..233, unnamed). Every one
  of the 446 songs and 232 jingles in our cache starts with `MThd` (13 song groups are missing from the local cache).
  No archive holds instruments.
- `MidiSystem.getReceiver()` prefers a **MIDI port** over a software synth (JDK `MidiSystem.getFirstDevice`: ports
  first, then synthesizers). So the instruments depend on the player's machine:
  - **Windows**: the OS lists *Microsoft GS Wavetable Synth* as a MIDI out port, so the music plays on it (Roland GS
    sound set, `gm.dls`). This is what players heard in 2006.
  - **macOS** (this Mac, Temurin 21, checked with a probe): no MIDI ports, so **Gervill** with its **"Emergency GM
    sound set"**, 129 instruments *generated* by the JDK (no `lib/audio` soundbank in modern JDKs; cached in
    `~/.gervill/soundbank-emg.sf2`). A Mac with an IAC bus or a USB MIDI device enabled sends the music *there*, often
    to silence.
  - **Linux**: Gervill with `/usr/share/sounds/sf2/default.sf2` (or similar) if present, else the emergency set.
- The music player starts on its own thread (client 123399ee) and **headless harness clients never start it**
  (97461b33, `AudioOutput.available()` is false with `java.awt.headless`). `MusicSystem.currentSongId` and
  `songTimeout` are still kept headless, so the client's state can be reported even with no audio.

**The real palette** (all 446 songs + 232 jingles, analysed with the JDK's own MIDI parser): General MIDI, type 1,
480 or 960 PPQ, drums on channel 10 in 419/446 songs, all 16 channels used, at most **34 notes sounding at once**
(average song 221 s, longest 531 s). **No SysEx, no bank selects** (2 CC0=0 in the whole corpus), almost no reverb or
chorus CCs (CC91: 21 events). Controllers used: CC1 modulation (heavily), CC7 volume, CC10 pan, CC6/97-99 RPN/NRPN data
entry, pitch bend. Most used programs: 45 pizzicato, 49 slow strings, 46 harp, 52 choir aahs, 60 French horn, 47
timpani, 48 strings, 4 e-piano, 32 acoustic bass, 73 flute, 24 nylon guitar, 14 tubular bells, 35 fretless bass,
56 trumpet. That is the house style a boss theme should sit in.

**What "adapting to the soundfont" therefore means:** a General MIDI arrangement, 16 channels, drums on 10, no
SysEx/bank/GS/XG tricks, about 32 voices or fewer, levels set with CC7 like the existing songs, that sounds right on
**both** players' synths: MS GS Wavetable (Windows) and Gervill's emergency set (Mac). The second is the harsher test:
its strings and brass are fine, its drums and plucked sounds are crude.

### Decision for the coordinator/operator (not blocking Sir Mordred)

- **A. Keep 435 as it is** (my default): GM arrangements tuned to work on both synths. Previews for the Mac path are
  exact (same Gervill, same soundbank, same reset and volume curve). Previews for the Windows path are an
  approximation (gm.dls is Microsoft's and not on this Mac; I would use a free GS-style SoundFont).
- **B. The client ships its own SoundFont** and plays through Gervill explicitly: every player hears the same thing,
  previews are exact, and all 446 existing songs stop sounding like the emergency set on Macs. Costs: a client change
  and release, 6-30 MB of soundbank (licence must allow bundling, e.g. GeneralUser GS), and Windows players lose the
  2006 GS sound. Worth deciding separately; the arrangements below work for either.

Which OS do the operator and teammates play on? That decides how much weight the Mac path gets.

### Option C, researched (2026-12-16): OSRS's own synth and instruments

What it would take, checked against the OpenOSRS deob source and an OpenRS2 OSRS cache (build 243):
- **Data**: OSRS index 15 = instrument patches (192 groups, 16 KiB), index 14 = vorbis samples (612 groups, 4.1 MiB),
  plus the synth sound effects in OSRS index 4 that patches point at (20 MiB index, only the referenced groups needed;
  their ids clash with 435's index 4, so they need a store of their own). About 4-5 MB compressed, 24-32 MB of 8-bit
  PCM once decoded. Caches: archive.openrs2.org.
- **Code**: about 2,300-2,700 lines across about 12 classes: MidiPcmStream, MidiFileReader, MusicPatch, MusicPatchNode(2),
  MusicPatchPcmStream, SoundCache, and a vorbis decoder (VorbisSample/Codebook/Floor/Residue/Mapping, about 1,000
  lines). 435's RawPcmStream (522 lines) would need OSRS's version (about 1,200: pan, ramps, loops). 435 already has
  PcmPlayer (22050 Hz, as OSRS), the mixer, RawSound and the synth sound classes.
- **Behaviour**: patch = bank MSB << 14 + LSB << 7 + program, so bank 0 is General MIDI; channel 10 starts at patch 128
  (GS drum kits). The game's 446 songs would play, but a CC32 = 0 on channel 10 turns its drums melodic. OSRS gives
  CCs 16/48, 17/49, 65 and 81 meanings of its own. It ignores SysEx, reverb and chorus, and has no voice cap.
- **Legal**: the patches, samples and synth code are Jagex's (OSRS); the deob has no licence. That is a second Jagex
  product on top of the 435 cache already in use.
- **Cheaper middle way** ("C-lite"): convert OSRS patches and samples to an SF2 (open tools do this, e.g.
  brandoncouey/2008-music-tracks ExportSF2, BSD-2) and play it through the client's existing Gervill path, as in option
  B. Less faithful to the in-game sound, by its authors' own account, but no synth port.
Arrangements written GM-clean (as this one is) work under A, B and C.

## 2. How the server picks and plays songs (verified)

- `PLAY_SONG` (217): `player.playSong(id)` sends an LE short; it requires a `musicRegions.json` entry, writes "now
  playing" (interface 239 child 177) and stores `savedMetadata.currentSongIdPlaying` (**saved**). The client ignores a
  song id equal to the one already playing and cross-fades otherwise.
- Region music: `rs:music_regions` plays the region's song on `region_change` when the player is in AUTO mode and
  unlocks it (423 tracks, `data/config/music/musicRegions.json`, song id + name + tab button + region ids). Keep Le
  Faye (2760,3402) is region 11061: **Lightwalk (74)**. Camelot is 11062/11063 (Camelot, 104).
- Music tab: interface 239 (460 children), one cache-defined text child per track. A new song in the *list* needs an
  interface edit in archive 3; "now playing" can show any name today.
- **`PLAY_QUICK_SONG` (40, jingles) is broken in our client.** The original 435 read `medium BE` = the jingle's length in
  ms, then `short BE` = the jingle id, and called `playSoundJingle` (archive 11, no loop; when the time runs out the
  client resumes the area song by itself). The refactor a2786305 (2023) replaced it with a decoder that reads one LE
  short from the *first two bytes of the length* and plays it as a **song from archive 6**. On the server,
  `playQuickSong(songId, previousSongId)` mislabels the length as a song id, and the cutscene runner's `jingle` step
  passes `currentSongIdPlaying` as the length. So no jingle has ever played right; the packet test only saw the bytes.

## 3. How a new song gets into the cache

A song is one more group in archive 6 (file 0 = the MIDI bytes, named by the name hash), fetched on demand. The client
reads the reference tables once at startup (CACHE-DATA-PLAN facts), so **a new song needs a cache rebuild and a client
restart, not a client release.** Cache building is rune-js-cache-data's (`build-cache.ts`, `Js5Store`, and the coming
MODS-PLAN.md). Proposal to that seat:
- Source: `data/music/<namespace>/<slug>.mid` plus a songs file (`key`, `name`, `loop`, archive `song`|`jingle`), the
  key namespaced like live items (`<namespace>:<slug>`, game songs `rs:`).
- Ids: new song groups from 700 up (archive 6 ends at 646), recorded in a ledger the cache seat owns, never renumbered.
- The build writes the group and rewrites archive 6's reference table, same versioning as the item group; music is one
  package kind in the mod packages.
- The server's song registry reads the same file: `rs:` songs from musicRegions (names) and new ones by key.
- The music *tab list* entry (interface 239) waits for an interface codec; until then boss songs show in "now playing"
  only. Unlocking a boss track in the list is a later phase.

## 4. Boss music: when it starts, how the area's music returns

- **Engine: a music override on the player** (not saved). While a fight or cutscene holds it, region changes still
  unlock tracks but do not change the music. When it is released, the player gets the region's song (AUTO) or their own
  manual choice back. `currentSongIdPlaying` keeps the area song, so a crash or restart mid-fight never brings boss
  music back at login.
- **Bosses: `music` in `data/config/bosses/*.json`** (a song key), optionally per phase (a harder second half). The
  fight runner takes the override when the fight starts (during the fade-out) and lets go in `end()` for every outcome
  (won, died, left). Optional `victoryJingle`: on a win, the jingle plays first and the client resumes the area song
  itself when its length runs out (that is what the jingle's ms length is for).
- **Cutscenes: a `song` step** (and the `jingle` step fixed to send the real length, read from the cache MIDI). Two of
  Mordred's three entries play `mordred_steps_forward` first; starting the theme there leads into the fight, and the
  fight's override of the same song does not restart it (the client ignores a repeat).
- Beats need nothing new: `fight` + `boss` already names the boss, and the boss names its music.

## 5. The adaptation pipeline

1. **Originals stay untouched** in my scratchpad, never committed, published or sent anywhere. Only the adapted MIDI
   (with the operator's OK) goes into the repo.
2. **Best source: MIDI** (a DAW export, one track per part, plus a bounce of the real mix as a reference for how it
   should feel). A DAW project or stems as audio also help as reference.
3. **If only audio is sent:** the 435 client cannot play audio files, only MIDI. Automatic transcription of a full mix
   gives a rough sketch at best; a boss theme from it means re-arranging by hand from the sketch (melody, bass, chords,
   drums), realistic for a loop of 1-2 minutes, not a faithful copy. Streaming real audio would be a client rewrite I
   don't recommend.
4. **Adapt:** map parts to GM programs from the palette above, max 16 channels with drums on 10, strip SysEx/bank
   selects/GS-XG controllers, thin to about 32 voices, set CC7 levels against existing songs (loudness matched to
   Lightwalk/Camelot so the switch is not a jump), and make it **loop cleanly**: the client loops the whole sequence end
   to start, so it must end on a bar line with no long tail.
5. **Check** with a tool in the repo: GM-only, channel/voice limits, loop length, loudness vs the corpus.
6. **Previews:** an offline renderer (already working in scratch) plays the MIDI through Gervill exactly as
   `MidiPlayer` does (its reset, its volume curve at music volume 255) and writes WAV/M4A: the Mac path exactly, the
   Windows path through a free GS-style soundfont (approximate). Also an A/B against the area song. Files go to the
   operator through Claudiverse only.

## 6. Step 2 (after the go): Sir Mordred end to end

1. Client (branch `feat/music` in my own client worktree, my own jar there, shared jars untouched):
   - fix the jingle decoder to the original layout;
   - harness `status` gains `music`: current song id, jingle id and ms left, and the last group fetched from archive
     6/11 (id, byte count, CRC), so a scene sees what the client actually loaded, not just what the server sent;
   - optional harness flag to start the real `MidiPlayer` on Gervill's offline stream (no audio device) and record the
     scene's music to a WAV: proof that the fetched bytes play through the client's own code.
2. Server (`feat/music`): music override, boss `music`/`victoryJingle`, cutscene `song` step, jingle length fix,
   `playQuickSong(jingleId, lengthMs)`, song registry by key.
3. Cache: with rune-js-cache-data, the Mordred theme as the first music package (group 700).
4. Scene `music-boss-mordred`: player at the keep hears Lightwalk (client reports 74), the fight starts (client reports
   the boss song and fetched group 700 with the right CRC), the fight is won (victory jingle, then Lightwalk again),
   and a second run where the player dies (Lightwalk again, no boss music after relog).
5. Report to the coordinator for merge; host deploy needs the cache rebuild and players restarting their clients.

The scenes for step 2 need my client jar (music status). d74cb has no music state to report; I'll ask before pointing a
scene anywhere else.

## Open questions

- Operator: MIDI available? Which OS do you and the teammates play on? Is the theme for the whole fight, or a calmer
  first phase and a harder one after the lights go out (phase 2 at 66%)?
- Coordinator: option A or B (section 1); OK to fix the jingle decoder on client master.
- Cache seat: song ids from 700 and the packaging shape in section 3.

## Progress

### Step 2 (2026-12-16): Sir Mordred, end to end

Coordinator's go: fix the jingle bug, scenes on my own client jar, the design as planned. The operator picked the piece:
**Holst's "Mars, the Bringer of War"** (public domain), arranged black-metal.

- **Arrangement** `data/music/promises/mars_bringer_of_war.py` writes `mars_bringer_of_war.mid`. It was written from the
  1921 full score (Goodwin & Tabb / B&H, archive.org `Holst_ThePlanets`); no one else's MIDI or arrangement was used.
  Holst's material in it: the 5/4 ostinato (triplet, quarter, quarter, two eighths, quarter on G), the opening theme
  (G held, D, D-flat to C), the tenor tuba's dotted fanfare, the bitonal fig. II climax (D-flat over G), and the fig. XII
  ending (the ostinato hammered as chords, thinning, rallentando to C).
  - **Intro** (8 bars): Holst's opening on pizzicato, timpani and harp, the theme in the horns.
  - **Verse** (16 bars): distorted guitars and the drums on the ostinato, the theme as a low brass drone, the choir.
  - **Climax** (16 bars): tremolo-picked guitar and blast beats, the theme in augmentation.
  - **Interlude** (8 bars): half time, the theme in the organ.
  - **Breakdown** (12 bars): D-flat over C, slowing to the held C; the timpani turn to G and the loop starts again.

  One pass is 112 s and seamless. The file is two passes (48 KB; the game's own songs top out at 61 KB), GM only,
  11 channels, at most 23 voices, no SysEx. Loudness through the client's synth is measured against the game's fight
  music: median RMS 5194 against attack5's 5237 (Gervill emergency); a little quieter through GeneralUser GS.
- **The 435 client never loops a song** (`aBoolean1790` is always false, so `setLoopCount(0)`): songs play once, then
  silence. A held song is therefore re-sent by the server when it runs out (stop, then play again).
- **Cache**: `data/music/songs.json` (key, name, archive, id, file) feeds the song registry and the cache build.
  `buildCache` writes each added song as archive 6 group <id> (gzip, named by hash) or archive 11, and the build stamp
  hashes the songs. Found and fixed on the way: `encodeGroupFiles` wrote a size table even for a one-file group, which
  the client (and our decoder) read as the raw file, so a song would have had 5 junk bytes on the end.
- **Server**: `PlayerMusic` (hold/change/release with linger, jingle with its real length, area song back on release),
  boss `music`/phase `music`/`victoryJingle`, cutscene `song` step and a fixed `jingle` step (key or id),
  `playQuickSong(jingleId, lengthMs)`, `::quicksong <id>`, `midiDurationMs` (agrees with the JDK on the cache's files).
- **Client** (`refactored-client-435` branch `feat/music`, worktree `RuneJS/music/client`): the jingle decoder fixed,
  the harness status `music` block, `-Drunejs.music.record=<wav>` (real MidiPlayer on Gervill as a stream, headless).
- **Proof**: scene `src/harness/music.scene.test.ts` on my jar (9/9).
  - **At the keep**: the client reports song 74 (Lightwalk), loaded from archive 6 group 74 and playing.
  - **Fight**: the client reports song 700, and the bytes and CRC it loaded match `data/music`. It stays 700 for the
    whole fight and goes to 74 as Mordred falls.
  - **Jingle**: jingle 12 plays from archive 11 with its 8.3 s length; the client then goes back to Lightwalk by itself.
  - **Recording**: the client's own recording has sound.
  - **Death**: the client plays the area's song where the player wakes up; after a relog, never the boss's.

  The harness had muted every client (`soundMuted: true`), so a recording client is now unmuted.

Still open:
- **Lead-in**: the cutscene `mordred_steps_forward` could start the theme (a `song` step at 0). It is canon (keeper,
  canon.sh), so not a git edit of mine.
- **Victory jingle**: not set until the operator picks one (the game's jingles are unnamed; I can render candidates).
- **Music tab**: the list entry for the new song needs an interface edit (archive 3, interface 239); "now playing"
  already shows "Bringer of War".
- **Deploy**: a cache rebuild on the host, and players restart their clients (new archive 6 group). The jingle fix
  reaches players with the next client release.
- **False Knight**: same path, once the operator sends or picks a piece.
