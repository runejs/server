"""
"Oppi fjellet (Dark)": the Norwegian folk tune, arranged dark folk for the game soundbank. Song
promises:oppi_fjellet_dark, played by ::song only; nothing triggers it.

Melody: the traditional folk tune (public domain), a popular 19th-century melody usually sung to Kristofer Janson's
"Paa fjellet" (1861) and to Bjornson's "Og raeven laa under birkerod". Its notes follow the Anamnese collection's ABC
transcription (Eric Forgeot, marked "Trad.", E minor, 3/4). Halfdan Kjerulf's "Ingrids vise" (1858) is a different
melody. The harmony, form, parts and drums are this arrangement's own; nothing of anyone's arrangement is used.
Arranged by Claude (rune-js-music).

A Hardanger-style fiddle carries the tune. Under it:
- a sustained contrabass on the chord roots, and an organ pedal low E;
- a cello with the tune an octave down;
- choir and warm pad chords in the middle register, with reverb and chorus.

Form, 3/4 at 104 bpm, E minor:
  intro     8 bars   organ, choir and pad drone on E; the fiddle plays the first half alone, ornamented, its
                     understrings ringing E and B under it (a second, quiet fiddle)
  verse 1  15 bars   the tune on the fiddle, the cello an octave down, a harp plucking the chords, a frame-drum feel
  verse 2  15 bars   heavier: tremolo strings carry the tune an octave down, synth brass and synth bass stomp the
                     chords, the choir full, the fiddle doubling above
  interlude 8 bars   the drone again, the fiddle in an ornamented variation of the tune's first half
  verse 3  15 bars   everything
  outro     6 bars   a held E minor, re-struck, dying away

The game's file: python3 oppi_fjellet_dark.py oppi_fjellet_dark.mid
"""
import random
import struct
import sys

TPQ = 480
SIX = TPQ // 4  # a sixteenth
BAR = 3 * TPQ
BPM = 104

FIDDLE, HARP, TREM, BRASS, SBASS, CHOIR, ORGAN, BASS, UNDERSTRINGS, DRUMS, CELLO, PAD = 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11
PROGRAMS = {FIDDLE: 110, HARP: 46, TREM: 44, BRASS: 62, SBASS: 38, CHOIR: 52, ORGAN: 19, BASS: 43, UNDERSTRINGS: 110,
            CELLO: 42, PAD: 89}
LEVELS = {FIDDLE: 127, UNDERSTRINGS: 70, CELLO: 84, PAD: 80, HARP: 92, TREM: 110, BRASS: 76, SBASS: 80, CHOIR: 96, ORGAN: 84, BASS: 100, DRUMS: 94}
MASTER = 0.82
PANS = {FIDDLE: 74, UNDERSTRINGS: 80, CELLO: 50, PAD: 64, HARP: 44, TREM: 58, BRASS: 70, SBASS: 64, CHOIR: 64, ORGAN: 52, BASS: 64, DRUMS: 64}
REVERB = {FIDDLE: 70, UNDERSTRINGS: 90, CELLO: 80, PAD: 120, HARP: 70, TREM: 70, BRASS: 50, SBASS: 30, CHOIR: 110, ORGAN: 100, BASS: 30, DRUMS: 60}
KICK, SNARE, CRASH, RIDE, TOM_LO, TOM_HI = 36, 38, 49, 51, 41, 47

rng = random.Random(1861)
# The body parts (contrabass, cello, pad, choir chords) draw from their own generator, so the fiddle's stays as the
# operator first heard it, note for note
body_rng = random.Random(1862)
# Chorus sends (CC93): the pads, choir and organ widened
CHORUS = {CHOIR: 70, PAD: 90, ORGAN: 50}


def n(name, octave):
    pcs = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}
    return 12 * (octave + 1) + pcs[name]


# The tune, in sixteenths (pitch, length); None is a rest. From the folk transcription: E minor, 3/4.
PICKUP = [(n('B', 3), 2)]
FIRST_HALF = [
    [(n('E', 4), 3), (n('F#', 4), 1), (n('G', 4), 4), (n('F#', 4), 3), (n('E', 4), 1)],
    [(n('F#', 4), 3), (n('D#', 4), 1), (n('B', 3), 4), (n('D#', 4), 3), (n('B', 3), 1)],
    [(n('E', 4), 4), (n('E', 4), 4), (n('D#', 4), 3), (n('B', 3), 1)],
]
FIRST_ENDING = [(n('E', 4), 4), (n('E', 4), 4), (None, 2), (n('B', 3), 2)]
SECOND_ENDING = [(n('E', 4), 4), (n('E', 4), 4), (None, 2), (n('F#', 4), 2)]
SECOND_HALF = [
    [(n('G', 4), 3), (n('F#', 4), 1), (n('G', 4), 4), (n('B', 4), 3), (n('B', 4), 1)],
    [(n('B', 4), 3), (n('A', 4), 1), (n('F#', 4), 6), (n('A', 4), 2)],
    [(n('G', 4), 3), (n('F#', 4), 1), (n('E', 4), 3), (n('F#', 4), 1), (n('G', 4), 3), (n('E', 4), 1)],
    [(n('F#', 4), 3), (n('D#', 4), 1), (n('B', 3), 4), (n('D#', 4), 3), (n('B', 3), 1)],
    [(n('E', 4), 4), (n('E', 4), 4), (n('D#', 4), 3), (n('B', 3), 1)],
    [(n('E', 4), 4), (n('E', 4), 4), (None, 4)],
]
# The whole tune bar by bar (A, A, B), the pickup before it: 3 + 1 + 3 + 1 + 6 = 14 bars
TUNE = FIRST_HALF + [FIRST_ENDING] + FIRST_HALF + [SECOND_ENDING] + SECOND_HALF
# The harmony, a chord per bar (root, minor), this arrangement's own, from the tune's notes
HARMONY = ([('E', True), ('B', False), ('E', True), ('E', True)] * 2
           + [('G', False), ('D', False), ('C', False), ('B', False), ('E', True), ('E', True)])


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


def triad(root, octave, minor):
    base = n(root, octave)
    return [base, base + (3 if minor else 4), base + 7]


def tune(song, ch, start, bars, transpose, velocity, ornament=False, staccato=False):
    """Plays bars of the tune from `start` (the pickup goes just before). With ornament, the Hardanger fiddle's grace
    notes: a quick upper neighbour before every note of a quarter or longer."""
    t = start - 2 * SIX
    song.note(ch, t, 2 * SIX - 10, PICKUP[0][0] + transpose, velocity - 10)
    t = start
    for bar in bars:
        for pitch, length in bar:
            ticks = length * SIX
            if pitch is not None:
                p = pitch + transpose
                if ornament and length >= 4:
                    grace = 40
                    song.note(ch, t, grace, p + 2, velocity - 18 + rng.randint(-4, 4))
                    song.note(ch, t + grace, ticks - grace - 15, p, velocity + rng.randint(-4, 4))
                else:
                    song.note(ch, t, (ticks // 2) if staccato else ticks - 15, p, velocity + rng.randint(-5, 5))
            t += ticks


def drone(song, start, bars, velocity, choir=True):
    """E and B under everything, re-struck each bar."""
    for k in range(bars):
        at = start + k * BAR
        song.chord(ORGAN, at, BAR - 20, [n('E', 1), n('E', 2), n('B', 2), n('E', 3)], velocity)
        if choir:
            song.chord(CHOIR, at, BAR - 20, [n('E', 4), n('G', 4), n('B', 4)], velocity - 6)
        song.chord(PAD, at, BAR - 20, [n('E', 3), n('G', 3), n('B', 3), n('E', 4)], velocity - 4)
        song.note(BASS, at, BAR - 20, n('E', 1), velocity)


def understrings(song, start, bars, velocity):
    """The Hardanger fiddle's understrings ringing under the tune: E and B, quietly, re-struck each bar."""
    for k in range(bars):
        song.chord(UNDERSTRINGS, start + k * BAR, BAR - 30, [n('E', 3), n('B', 3)], velocity)


def body_chords(song, start, velocity):
    """The middle register under a verse: choir and warm pad on each bar's chord, the cello on its root and fifth."""
    for k, (root, minor) in enumerate(HARMONY):
        at = start + k * BAR
        chord = triad(root, 3, minor)
        song.chord(CHOIR, at, BAR - 20, [p + 12 for p in chord], velocity)
        song.chord(PAD, at, BAR - 20, chord + [chord[0] + 12], velocity - 6)


def cello_tune(song, start, bars, transpose, velocity):
    """The cello carrying the tune an octave down, legato, under the fiddle."""
    t = start - 2 * SIX
    song.note(CELLO, t, 2 * SIX - 10, PICKUP[0][0] + transpose, velocity - 10)
    t = start
    for bar in bars:
        for pitch, length in bar:
            if pitch is not None:
                song.note(CELLO, t, length * SIX - 10, pitch + transpose, velocity + body_rng.randint(-4, 4))
            t += length * SIX


def cello_roots(song, start, velocity):
    """The cello holding each bar's root and fifth, for the heavier verse."""
    for k, (root, minor) in enumerate(HARMONY):
        song.chord(CELLO, start + k * BAR, BAR - 20, [n(root, 2), n(root, 2) + 7], velocity)


def harp_chords(song, start, velocity):
    """The harp plucks each bar's chord up and back (eighths), a bar per chord."""
    for k, (root, minor) in enumerate(HARMONY):
        chord = triad(root, 3, minor)
        pattern = [chord[0] - 12, chord[0], chord[1], chord[2], chord[1], chord[0]]
        for j, pitch in enumerate(pattern):
            song.note(HARP, start + k * BAR + j * 2 * SIX, 2 * SIX * 2, pitch, velocity + (8 if j == 0 else 0) + rng.randint(-4, 4))


def frame_drum(song, start, bars, velocity):
    """A frame-drum feel: the low tom on one, the high tom on three, the kick under the first."""
    for k in range(bars):
        at = start + k * BAR
        song.note(DRUMS, at, 60, KICK, velocity)
        song.note(DRUMS, at, 60, TOM_LO, velocity - 10)
        song.note(DRUMS, at + 2 * TPQ, 60, TOM_HI, velocity - 18)


def stomp(song, start, velocity):
    """The heavier verse's halling stomp: synth brass and synth bass on the chords, kick and snare, ride, crashes."""
    for k, (root, minor) in enumerate(HARMONY):
        at = start + k * BAR
        chord = triad(root, 3, minor)
        for beat, accent in ((0, 12), (1, 0), (2, 6)):
            t = at + beat * TPQ
            song.chord(BRASS, t, TPQ - 60, [chord[0], chord[0] + 7, chord[0] + 12], velocity + accent)
            song.note(SBASS, t, TPQ - 60, n(root, 2), velocity + accent)
        song.note(DRUMS, at, 60, KICK, velocity + 10)
        song.note(DRUMS, at + TPQ + TPQ // 2, 60, KICK, velocity)
        song.note(DRUMS, at + 2 * TPQ, 60, SNARE, velocity + 8)
        for e in range(6):
            song.note(DRUMS, at + e * (TPQ // 2), 50, RIDE, velocity - 20)
        if k % 4 == 0:
            song.note(DRUMS, at, 80, CRASH, velocity + 12)
        song.chord(CHOIR, at, BAR - 20, [p + 12 for p in chord], velocity)
        song.chord(ORGAN, at, BAR - 20, [n('E', 1), n('E', 2)] + chord, velocity - 10)


def build(song):
    song.tempo(0, BPM)
    bar = lambda i: i * BAR + 2 * SIX  # every section's first downbeat, the pickup before it
    # intro: the drone, the fiddle alone on the tune's first half, ornamented
    drone(song, 0, 8, 70, choir=False)
    song.chord(CHOIR, bar(4), BAR - 20, [n('E', 4), n('B', 4)], 56)
    for k in range(5, 8):
        song.chord(CHOIR, bar(k), BAR - 20, [n('E', 4), n('B', 4)], 60)
    tune(song, FIDDLE, bar(1), FIRST_HALF + [FIRST_ENDING], 0, 84, ornament=True)
    understrings(song, bar(1), 7, 60)

    # verse 1 (bars 8-22): fiddle, harp, frame drum, the drone low
    v1 = 8
    tune(song, FIDDLE, bar(v1), TUNE, 0, 92, ornament=True)
    harp_chords(song, bar(v1), 72)
    drone(song, bar(v1), 14, 66)
    frame_drum(song, bar(v1), 14, 84)
    understrings(song, bar(v1), 14, 62)
    body_chords(song, bar(v1), 70)
    cello_tune(song, bar(v1), TUNE, -12, 80)

    # verse 2 (bars 23-37): heavier
    v2 = v1 + 15
    tune(song, TREM, bar(v2), TUNE, -12, 104)
    tune(song, FIDDLE, bar(v2), TUNE, 12, 84, ornament=True)
    stomp(song, bar(v2), 92)
    cello_roots(song, bar(v2), 84)
    for k in range(14):
        song.chord(PAD, bar(v2) + k * BAR, BAR - 20, triad(HARMONY[k][0], 3, HARMONY[k][1]), 80)
    for k in range(14):
        song.note(BASS, bar(v2) + k * BAR, BAR - 20, n(HARMONY[k][0], 1), 100)

    # interlude (bars 38-45): the drone again, the fiddle's ornamented variation on the first half, staccato
    il = v2 + 15
    drone(song, bar(il), 8, 72)
    tune(song, FIDDLE, bar(il), FIRST_HALF + [FIRST_ENDING], 0, 86, ornament=True, staccato=True)
    tune(song, FIDDLE, bar(il + 4), FIRST_HALF + [FIRST_ENDING], 12, 80, ornament=True)
    understrings(song, bar(il), 8, 60)

    # verse 3 (bars 46-60): everything
    v3 = il + 8
    tune(song, TREM, bar(v3), TUNE, -12, 108)
    tune(song, FIDDLE, bar(v3), TUNE, 12, 90, ornament=True)
    harp_chords(song, bar(v3), 78)
    stomp(song, bar(v3), 98)
    cello_tune(song, bar(v3), TUNE, -12, 88)
    for k in range(14):
        song.chord(PAD, bar(v3) + k * BAR, BAR - 20, triad(HARMONY[k][0], 3, HARMONY[k][1]), 84)
    for k in range(14):
        song.note(BASS, bar(v3) + k * BAR, BAR - 20, n(HARMONY[k][0], 1), 104)

    # outro (bars 61-66): E minor held, re-struck, dying away; the fiddle's open E last
    out = v3 + 15
    for k in range(6):
        v = 96 - k * 12
        at = bar(out + k)
        song.chord(ORGAN, at, BAR - 20, [n('E', 2), n('B', 2), n('E', 3), n('G', 3)], v)
        song.chord(CHOIR, at, BAR - 20, [n('E', 4), n('G', 4), n('B', 4)], v - 6)
        song.note(BASS, at, BAR - 20, n('E', 1), v)
        song.note(FIDDLE, at, BAR - 30, n('E', 4), v - 14)
    song.note(DRUMS, bar(out), 80, CRASH, 100)
    song.note(DRUMS, bar(out), 60, KICK, 104)
    return bar(out + 6)


def main():
    song = Song()
    for ch, program in PROGRAMS.items():
        song.program(ch, 0, program)
    for ch in list(PROGRAMS) + [DRUMS]:
        song.cc(ch, 0, 7, min(127, round(LEVELS[ch] * MASTER)))
        song.cc(ch, 0, 10, PANS[ch])
        song.cc(ch, 0, 91, REVERB[ch])
        if ch in CHORUS:
            song.cc(ch, 0, 93, CHORUS[ch])
    end = build(song)
    write(sys.argv[1], song, end + BAR // 2)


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
