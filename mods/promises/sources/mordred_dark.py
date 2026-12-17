"""
Sir Mordred's boss theme: Holst's "Mars, the Bringer of War" (1914-16, public domain), arranged dark and slow for the
435 client's General MIDI synth (the game soundbank). Written from the 1921 full score; nobody else's arrangement is
used. The operator chose this direction (sketch c) over a faster and a more orchestral one, and its sounds by ear.

Holst's material in it:
- the 5/4 ostinato on G: triplet, quarter, quarter, two eighths, quarter;
- the opening theme (bassoons and horns, bars 3-6): G held, up to D, then D-flat falling to C;
- the bitonal climax of fig. II: D-flat major held over the G ostinato;
- the ending of fig. XII: the ostinato hammered as chords, thinning, rallentando to C.

One pass, 56 bars of 5/4 at 112 bpm (about 2:32), is a seamless loop, drone to drone:
  bars  0-7   drone: organ and pad on an open G, the ostinato on soft timpani, the choir creeping in
  bars  8-15  theme: one raw tremolo guitar carries it, far back; sparse drums
  bars 16-27  build: a palm-muted guitar on the ostinato, the theme doubled in low brass, the harmony climbing
  bars 28-39  heavy: ringing power chords and toms on the ostinato, the theme stretched out, then fig. II's clash
  bars 40-47  fig. XII: the ostinato hammered as D-flat over C, thinning, slowing to a held C
  bars 48-55  the drone again, fading into the top
General MIDI only, drums on channel 10, no SysEx or banks, levels by CC7, pans by CC10, reverb sends by CC91. The client
plays a song once, so the server plays it again when it ends; the file holds two passes.

The game's file is two passes with the chosen sounds: python3 mordred_dark.py mars_bringer_of_war.mid
Usage: python3 mordred_dark.py [--lead 44:held:1.0:127,81:tremolo:0.7:127] [--rhythm 62:64,38:64] <out.mid> [passes]
"""
import random
import struct
import sys

TPQ = 480
BAR = 5 * TPQ
BPM = 112

# Channels and GM programs (0-based)
TREM, RHYTHM, BASS, BRASS, PAD, CHOIR, ORGAN, LEAD_LAYER, TIMP, DRUMS, RHYTHM_LAYER = 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10
# The lead (the theme line) and the rhythm part, each up to two layers. Lead layers: (program, style, velocity scale,
# channel level), style 'tremolo' (a stream of 16ths) or 'held'; rhythm layers: (program, channel level); a level of
# None keeps the channel's own in LEVELS. The operator chose tremolo strings with a low saw lead over the soundbank's
# guitars (which sounded "like a frog"), and synth brass on synth bass for the rhythm; the levels put each pair where
# v3's guitars sat in the mix, section by section. Other sounds can be tried from the command line (--lead, --rhythm).
# The levels are set for the Old_School_RuneScape soundbank (v5): channel by channel, each sits where it sat through
# the first soundbank (v4, in the history).
SOUNDS = {
    'lead': [(44, 'held', 1.0, 121), (81, 'tremolo', 0.7, 127)],
    'rhythm': [(62, 60), (38, 79)],
}
PROGRAMS = {
    BASS: 33,  # Electric Bass (finger): the drone
    BRASS: 61,  # Brass Section, low: the theme stretched out
    PAD: 89,  # Pad 2 (warm)
    CHOIR: 52,  # Choir Aahs
    ORGAN: 19,  # Church Organ
    TIMP: 47,  # Timpani: Holst's opening ostinato
}
# Levels through the game soundbank (see the client's MusicSoundbank), and MASTER to sit as loud as the game's music
LEVELS = {TREM: 92, LEAD_LAYER: 92, RHYTHM: 96, RHYTHM_LAYER: 96, BASS: 120, BRASS: 104, PAD: 80, CHOIR: 89, ORGAN: 91, TIMP: 105, DRUMS: 95}
MASTER = 0.97
PANS = {TREM: 76, LEAD_LAYER: 84, RHYTHM: 40, RHYTHM_LAYER: 48, BASS: 64, BRASS: 58, PAD: 64, CHOIR: 70, ORGAN: 52, TIMP: 64, DRUMS: 64}
REVERB = {TREM: 70, LEAD_LAYER: 70, RHYTHM: 40, RHYTHM_LAYER: 40, BASS: 30, BRASS: 60, PAD: 110, CHOIR: 110, ORGAN: 100, TIMP: 70, DRUMS: 60}

KICK, SNARE, CRASH, RIDE, CHINA, TOM_LO, TOM_HIFLOOR, TOM_MID = 36, 38, 49, 51, 52, 41, 43, 47

OSTINATO = [(0, 160), (160, 160), (320, 160), (480, 480), (960, 480), (1440, 240), (1680, 240), (1920, 480)]
THEME = [(0, 8 * TPQ, 'G'), (8 * TPQ, 2 * TPQ, 'D'), (10 * TPQ, 3 * TPQ, 'Db'), (13 * TPQ, 7 * TPQ, 'C')]

rng = random.Random(1916)


def n(name, octave):
    pcs = {'C': 0, 'Db': 1, 'D': 2, 'Eb': 3, 'E': 4, 'F': 5, 'Gb': 6, 'G': 7, 'Ab': 8, 'A': 9, 'Bb': 10, 'B': 11}
    return 12 * (octave + 1) + pcs[name]


def triad(root, octave, minor):
    base = n(root, octave)
    return [base, base + (3 if minor else 4), base + 7]


# The order of events at one tick: notes end, then programs and controllers are set, then notes start. (Starting a
# note before its channel's program change plays it on program 0, a piano.)
NOTE_OFF, PROGRAM, CONTROL, NOTE_ON = 0, 1, 2, 3


class Song:
    def __init__(self):
        self.events = []

    def note(self, ch, tick, length, pitch, velocity):
        velocity = max(1, min(127, int(velocity)))
        self.events.append((tick, NOTE_ON, ch, bytes([0x90 | ch, pitch, velocity])))
        self.events.append((tick + max(1, length), NOTE_OFF, ch, bytes([0x90 | ch, pitch, 0])))

    def chord(self, ch, tick, length, pitches, velocity):
        for p in pitches:
            self.note(ch, tick, length, p, velocity)

    def cc(self, ch, tick, number, value):
        self.events.append((tick, CONTROL, ch, bytes([0xB0 | ch, number, value])))

    def program(self, ch, tick, program):
        self.events.append((tick, PROGRAM, ch, bytes([0xC0 | ch, program])))

    def tempo(self, tick, bpm):
        self.events.append((tick, 4, -1, b'\xff\x51\x03' + int(round(60_000_000 / bpm)).to_bytes(3, 'big')))


def ostinato(bar_tick, gap=30):
    for off, length in OSTINATO:
        yield bar_tick + off, length - gap


def tremolo_line(song, ch, start, notes, octave, velocity, spread=6):
    """A raw tremolo line: every note of the melody as a stream of 16ths, the first of each a little harder."""
    for off, length, name in notes:
        for j in range(length // 120 - 1):
            song.note(ch, start + off + j * 120, 100, n(name, octave), velocity + (8 if j == 0 else 0) + rng.randint(-spread, spread))


def lead(song, start, notes, octave, velocity):
    """The theme on the lead's layers: a tremolo stream or held notes, each layer at its level."""
    for ch, (_, style, level, _) in zip((TREM, LEAD_LAYER), SOUNDS['lead']):
        if style == 'held':
            for off, length, name in notes:
                song.note(ch, start + off, length - 40, n(name, octave), velocity * level)
        else:
            tremolo_line(song, ch, start, notes, octave, round(velocity * level))


def lead_chord(song, tick, length, pitches, velocity):
    for ch, (_, _, level, _) in zip((TREM, LEAD_LAYER), SOUNDS['lead']):
        song.chord(ch, tick, length, pitches, velocity * level)


def rhythm(song, tick, length, pitches, velocity):
    for ch in (RHYTHM, RHYTHM_LAYER)[: len(SOUNDS['rhythm'])]:
        song.chord(ch, tick, length, pitches, velocity)


def pads(song, start, bars, root, minor, velocity, organ_velocity, with_choir=True, drone=True):
    """Organ, pad and choir on a chord over G, and the G bass drone unless the bass is playing the ostinato."""
    chord = triad(root, 3, minor)
    length = bars * BAR - 20
    song.chord(ORGAN, start, length, [n('G', 2)] + chord, organ_velocity)
    song.chord(PAD, start, length, [chord[0], chord[0] + 12], velocity - 8)
    if with_choir:
        song.chord(CHOIR, start, length, [p + 12 for p in chord], velocity)
    if drone:
        song.note(BASS, start, length, n('G', 1), velocity)


def pass_(song, t0):
    bar = lambda i: t0 + i * BAR
    song.tempo(t0, BPM)

    # ---- bars 0-7: the drone -------------------------------------------------------------------------------------
    song.chord(ORGAN, bar(0), 8 * BAR - 20, [n('G', 2), n('D', 3), n('G', 3)], 84)
    song.chord(PAD, bar(0), 8 * BAR - 20, [n('G', 3), n('D', 4)], 70)
    song.note(BASS, bar(0), 8 * BAR - 20, n('G', 1), 84)
    song.chord(CHOIR, bar(4), 4 * BAR - 20, [n('G', 4), n('D', 5)], 64)
    for i in range(4, 8):
        for tick, length in ostinato(bar(i)):
            song.note(TIMP, tick, length, n('G', 2), 48 + (i - 4) * 8)

    # ---- bars 8-15: the theme on one tremolo guitar, far back; sparse drums -----------------------------------------
    for k, (root, minor) in enumerate([('G', True), ('Ab', False), ('G', True), ('Db', False)]):
        pads(song, bar(8 + 2 * k), 2, root, minor, 84, 88)
    for start in (8, 12):
        lead(song, bar(start), THEME, 3, 74)
    for i in range(8, 16):
        for off in (0, 160, 320):
            song.note(DRUMS, bar(i) + off, 60, KICK, 86)
        song.note(DRUMS, bar(i) + 1920, 60, SNARE, 96)
        song.note(DRUMS, bar(i), 60, CRASH if i % 4 == 0 else RIDE, 78)
        for tick, length in ostinato(bar(i)):
            song.note(TIMP, tick, length, n('G', 2), 70)

    # ---- bars 16-27: the build -----------------------------------------------------------------------------------
    climb = [('G', True), ('Ab', False), ('Bb', False), ('Db', False), ('G', True), ('Ab', False)]
    for k, (root, minor) in enumerate(climb):
        pads(song, bar(16 + 2 * k), 2, root, minor, 88 + k * 3, 92 + k * 2)
    for start in (16, 20, 24):
        lead(song, bar(start), THEME, 3, 80 + (start - 16))
        for off, length, name in THEME:
            song.note(BRASS, bar(start) + off, length - 40, n(name, 2), 92 + (start - 16) * 2)
    for i in range(16, 28):
        grow = (i - 16) * 2
        for tick, length in ostinato(bar(i), gap=70):
            rhythm(song, tick, length, [n('G', 2), n('D', 3)], 70 + grow)
            song.note(DRUMS, tick, 60, KICK, 84 + grow)
        song.note(DRUMS, bar(i) + 960, 60, SNARE, 98 + grow // 2)
        song.note(DRUMS, bar(i) + 1920, 60, SNARE, 104 + grow // 2)
        song.note(DRUMS, bar(i), 60, CRASH if i % 4 == 0 else RIDE, 84)
        for beat in (1, 2, 3, 4):
            song.note(DRUMS, bar(i) + beat * TPQ, 60, RIDE, 64)

    # ---- bars 28-39: heavy, then fig. II ---------------------------------------------------------------------------
    for i in range(28, 40):
        b = bar(i)
        clash = i >= 32
        for tick, length in ostinato(b, gap=30):
            rhythm(song, tick, length, [n('G', 2), n('D', 3), n('G', 3)], 98)
            song.note(BASS, tick, length, n('G', 1), 100)
            song.note(DRUMS, tick, 60, KICK, 98)
        # toms on the ostinato's long notes, the snare on 3 and 5, the crash and china on the downbeats
        for off, drum in ((480, TOM_MID), (960, SNARE), (1440, TOM_HIFLOOR), (1680, TOM_LO), (1920, SNARE)):
            song.note(DRUMS, b + off, 60, drum, 100)
        song.note(DRUMS, b, 80, CRASH if i % 2 == 0 else CHINA, 104)
        if not clash:
            pads(song, b, 1, 'G', True, 100, 100, drone=False)
    # the tremolo guitar now in fifths, on the theme
    for start in (28, 32, 36):
        lead(song, bar(start), THEME, 3, 92)
        lead(song, bar(start), [(o, l, {'G': 'D', 'D': 'A', 'Db': 'Ab', 'C': 'G'}[m]) for o, l, m in THEME], 3, 84)
    # the theme stretched out in the low brass, a note per two bars
    for k, name in enumerate(['G', 'D', 'Db', 'C', 'G', 'Db']):
        song.note(BRASS, bar(28 + 2 * k), 2 * BAR - 60, n(name, 2), 112)
    # fig. II: D-flat major held over the G ostinato, the choir and organ full
    for k in range(4):
        b = bar(32 + 2 * k)
        song.chord(CHOIR, b, 2 * BAR - 20, [n('Db', 4), n('F', 4), n('Ab', 4), n('Db', 5)], 108)
        song.chord(ORGAN, b, 2 * BAR - 20, [n('G', 2), n('Db', 3), n('F', 3), n('Ab', 3), n('Db', 4)], 100)
        song.chord(PAD, b, 2 * BAR - 20, [n('Db', 3), n('Ab', 3)], 96)
        song.chord(BRASS, b + BAR, BAR - 40, [n('Db', 3), n('F', 3)], 104)

    # ---- bars 40-47: fig. XII, hammered and thinning, slowing to C --------------------------------------------------
    hammer = [
        [0, 160, 320, 480, 960, 1440, 1680, 1920],
        [0, 480, 960, 1920],
        [0, 160, 320, 480, 960],
        [0, 960, 1920],
    ]
    for k, onsets in enumerate(hammer):
        b = bar(40 + k)
        for off in onsets:
            t = b + off
            rhythm(song, t, 200, [n('C', 2), n('G', 2), n('C', 3)], 116)
            lead_chord(song, t, 200, [n('Db', 3), n('F', 3), n('Ab', 3)], 104)
            song.note(BASS, t, 200, n('C', 1), 112)
            song.chord(BRASS, t, 200, [n('C', 2), n('Db', 3), n('Ab', 3)], 112)
            song.note(TIMP, t, 200, n('C', 2), 116)
            song.note(DRUMS, t, 60, KICK, 116)
            song.note(DRUMS, t, 60, CRASH if off == 0 else TOM_LO, 110)
        song.chord(CHOIR, b, BAR - 20, [n('C', 4), n('Db', 4), n('F', 4), n('Ab', 4)], 104)
        song.chord(ORGAN, b, BAR - 20, [n('C', 2), n('C', 3), n('Db', 3), n('Ab', 3)], 104)
    for k, bpm in enumerate([104, 96, 90, 86]):
        song.tempo(bar(42 + k), bpm)
    # the held C (bars 44-47), the timpani rolling under it and dying away
    b = bar(44)
    rhythm(song, b, 4 * BAR - 20, [n('C', 2), n('G', 2), n('C', 3)], 112)
    song.note(BASS, b, 4 * BAR - 20, n('C', 1), 112)
    song.chord(BRASS, b, 4 * BAR - 20, [n('C', 2), n('G', 2)], 108)
    song.chord(CHOIR, b, 4 * BAR - 20, [n('C', 4), n('G', 4), n('C', 5)], 104)
    song.chord(ORGAN, b, 4 * BAR - 20, [n('C', 2), n('C', 3), n('G', 3), n('C', 4)], 104)
    song.note(DRUMS, b, 80, CRASH, 120)
    song.note(DRUMS, b, 80, KICK, 120)
    for j in range(4 * 20):
        song.note(TIMP, b + j * 120, 110, n('C', 2), max(30, 104 - j))

    # ---- bars 48-55: the drone again, into the top ---------------------------------------------------------------------
    song.tempo(bar(48), BPM)
    song.chord(ORGAN, bar(48), 8 * BAR - 20, [n('G', 2), n('D', 3), n('G', 3)], 84)
    song.chord(PAD, bar(48), 8 * BAR - 20, [n('G', 3), n('D', 4)], 70)
    song.note(BASS, bar(48), 8 * BAR - 20, n('G', 1), 84)
    song.chord(CHOIR, bar(48), 4 * BAR - 20, [n('G', 4), n('Bb', 4), n('D', 5)], 72)
    for i in range(48, 52):
        for tick, length in ostinato(bar(i)):
            song.note(TIMP, tick, length, n('G', 2), 72 - (i - 48) * 8)
    return bar(56)


def parse_sounds(argv):
    """--lead 44:held:1.0:127,81:tremolo:0.7:127 --rhythm 62:64,38:64 (program, style, velocity scale, channel level;
    program, channel level; the last parts optional). v3 as first rendered: --lead 30:tremolo --rhythm 29. The rest of
    the arguments are positional."""
    rest = []
    it = iter(argv)
    for arg in it:
        if arg == '--lead':
            SOUNDS['lead'] = [
                (int(p[0]), p[1], float(p[2]) if len(p) > 2 else 1.0, int(p[3]) if len(p) > 3 else None)
                for p in (part.split(':') for part in next(it).split(','))
            ]
        elif arg == '--rhythm':
            SOUNDS['rhythm'] = [
                (int(p[0]), int(p[1]) if len(p) > 1 else None) for p in (part.split(':') for part in next(it).split(','))
            ]
        else:
            rest.append(arg)
    return rest


def main():
    args = parse_sounds(sys.argv[1:])
    out = args[0]
    passes = int(args[1]) if len(args) > 1 else 2
    song = Song()
    channels = {**PROGRAMS}
    levels = {**LEVELS}
    for ch, (program, _, _, level) in zip((TREM, LEAD_LAYER), SOUNDS['lead']):
        channels[ch] = program
        levels[ch] = level if level is not None else levels[ch]
    for ch, (program, level) in zip((RHYTHM, RHYTHM_LAYER), SOUNDS['rhythm']):
        channels[ch] = program
        levels[ch] = level if level is not None else levels[ch]
    for ch, program in channels.items():
        song.program(ch, 0, program)
    for ch in list(channels) + [DRUMS]:
        song.cc(ch, 0, 7, min(127, round(levels[ch] * MASTER)))
        song.cc(ch, 0, 10, PANS[ch])
        song.cc(ch, 0, 91, REVERB[ch])
    t = 0
    for _ in range(passes):
        t = pass_(song, t)
    write(out, song, t)


def varlen(value):
    out = [value & 0x7f]
    value >>= 7
    while value:
        out.insert(0, (value & 0x7f) | 0x80)
        value >>= 7
    return bytes(out)


def track_bytes(events, end):
    events = sorted(events, key=lambda e: (e[0], e[1]))
    data = bytearray()
    last = 0
    status = None
    for tick, _, _, msg in events:
        data += varlen(tick - last)
        last = tick
        if msg[0] == 0xff:
            data += msg
            status = None
        elif msg[0] == status:
            data += msg[1:]
        else:
            data += msg
            status = msg[0]
    data += varlen(max(0, end - last)) + b'\xff\x2f\x00'
    return b'MTrk' + struct.pack('>I', len(data)) + bytes(data)


def write(path, song, end):
    tracks = [track_bytes([e for e in song.events if e[2] == -1], end)]
    for ch in sorted({e[2] for e in song.events if e[2] >= 0}):
        tracks.append(track_bytes([e for e in song.events if e[2] == ch], end))
    with open(path, 'wb') as f:
        f.write(b'MThd' + struct.pack('>IHHH', 6, 1, len(tracks), TPQ) + b''.join(tracks))


if __name__ == '__main__':
    main()
