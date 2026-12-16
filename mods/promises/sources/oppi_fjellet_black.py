"""
"Oppi fjellet (Black)": the Norwegian folk tune, arranged black-metal for the game soundbank. Song
promises:oppi_fjellet_black, played by ::song only; nothing triggers it.

Melody: the traditional folk tune (public domain), a popular 19th-century melody usually sung to Kristofer Janson's
"Paa fjellet" (1861). Its notes follow the Anamnese collection's ABC transcription (Eric Forgeot, marked "Trad.",
E minor, 3/4). Halfdan Kjerulf's "Ingrids vise" (1858) is a different melody. Everything else here is this
arrangement's own: the riffs, the drums, the harmony and the form. Nothing is taken from any recorded version.
Arranged by Claude (rune-js-music).

The tune moves at 104 bpm, in half-time over a 208 bpm bed: each of its notes lasts two beats of the bed, while the
saw tremolo-picks sixteenths and the drums blast at 208 (the operator's choice: the tune at the dark version's speed,
the drive at full speed).

Sounds, as in Sir Mordred's theme (the soundbank's guitars sound "like a frog"):
- the lead: tremolo strings held, with a saw lead tremolo-picked under it;
- the riffing: synth brass on synth bass;
- a cold drone of organ, choir and halo pad;
- one fiddle interlude.

Form, 3/4, E minor (Phrygian where the riffs lean on F):
  intro     8 bars  208 bpm  the cold drone; a lone saw tremolo creeping in on B
  riff A    8 bars           E5 F5 E5 D5 E5 F5 G5 F5 tremolo-picked, chugs under it, double kick
  verse 1  29 bars           the tune on the lead in half-time, power chords, blast beats
  riff B    8 bars           E5 D5 C5 B5 falling, double kick, the choir
  fiddle   10 bars  104 bpm  the tune on the fiddle, ornamented, over the drone; a tom roll back up
  verse 2  29 bars  208 bpm  the lead an octave up, low brass with the tune beneath, blasts
  riff B    8 bars           again
  outro     6 bars           the riff falls into the drone, a last hit

The game's file: python3 oppi_fjellet_black.py oppi_fjellet_black.mid
Other settings: python3 oppi_fjellet_black.py [--augment N] [--tempo BPM] <out.mid>
  (--augment 1 --tempo 176 is the first version: the tune at the bed's own speed)
"""
import random
import struct
import sys

TPQ = 480
SIX = TPQ // 4
BAR = 3 * TPQ
FAST, SLOW = 208, 104
# How many times longer each note of the tune is than the folk tune's own, over the bed's tempo
AUGMENT = 2

LEAD, LEAD_SAW, RIFF, RIFF_BASS, LOWBRASS, CHOIR, ORGAN, PAD, FIDDLE, DRUMS, CONTRA = 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10
PROGRAMS = {LEAD: 44, LEAD_SAW: 81, RIFF: 62, RIFF_BASS: 38, LOWBRASS: 61, CHOIR: 52, ORGAN: 19, PAD: 94, FIDDLE: 110,
            CONTRA: 43}
LEVELS = {LEAD: 120, LEAD_SAW: 120, RIFF: 74, RIFF_BASS: 72, LOWBRASS: 96, CHOIR: 92, ORGAN: 76, PAD: 76, FIDDLE: 120,
          CONTRA: 74, DRUMS: 100}
MASTER = 1.0
PANS = {LEAD: 70, LEAD_SAW: 84, RIFF: 36, RIFF_BASS: 64, LOWBRASS: 56, CHOIR: 64, ORGAN: 48, PAD: 80, FIDDLE: 74,
        CONTRA: 64, DRUMS: 64}
REVERB = {LEAD: 70, LEAD_SAW: 60, RIFF: 40, RIFF_BASS: 20, LOWBRASS: 60, CHOIR: 110, ORGAN: 100, PAD: 120, FIDDLE: 80,
          CONTRA: 40, DRUMS: 50}
CHORUS = {CHOIR: 60, PAD: 90, ORGAN: 40}
KICK, SNARE, CRASH, RIDE, CHINA, TOM_LO, TOM_MID, TOM_HI = 36, 38, 49, 51, 52, 41, 45, 48

rng = random.Random(1995)


def n(name, octave):
    pcs = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}
    return 12 * (octave + 1) + pcs[name]


# The folk tune, in sixteenths (pitch, length), None a rest: the pickup, then A, A, B
PICKUP = (n('B', 3), 2)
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
TUNE = FIRST_HALF + [FIRST_ENDING] + FIRST_HALF + [SECOND_ENDING] + SECOND_HALF
# Power-chord roots under the tune, a bar each (this arrangement's)
TUNE_ROOTS = ['E', 'B', 'E', 'E', 'E', 'B', 'E', 'E', 'G', 'D', 'C', 'B', 'E', 'E']
RIFF_A = ['E', 'F', 'E', 'D', 'E', 'F', 'G', 'F']
RIFF_B = ['E', 'D', 'C', 'B', 'E', 'D', 'C', 'B']

# At one tick: notes end, then programs and controllers are set, then notes start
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


def power(root, octave):
    base = n(root, octave)
    return [base, base + 7, base + 12]


def lead_tune(song, start, transpose, velocity):
    """The tune on the lead: tremolo strings hold each note, the saw tremolo-picks it in sixteenths underneath."""
    notes = [(start - 2 * SIX * AUGMENT, PICKUP[0], PICKUP[1] * AUGMENT)]
    t = start
    for bar in TUNE:
        for pitch, length in bar:
            if pitch is not None:
                notes.append((t, pitch, length * AUGMENT))
            t += length * SIX * AUGMENT
    for at, pitch, length in notes:
        p = pitch + transpose
        song.note(LEAD, at, length * SIX - 10, p, velocity)
        for j in range(length):
            song.note(LEAD_SAW, at + j * SIX, SIX - 10, p, velocity * 0.75 + (8 if j == 0 else 0) + rng.randint(-5, 5))


def riff(song, start, roots, velocity, top_octave=3):
    """A riff of power chords, a bar each: the lead tremolo-picks the chord's top, the synth brass and synth bass chug
    eighths under it, the low E string's weight in the contrabass."""
    for k, root in enumerate(roots):
        at = start + k * BAR
        top = n(root, top_octave) + 12
        song.note(LEAD, at, BAR - 20, top, velocity - 6)
        for j in range(12):
            song.note(LEAD_SAW, at + j * SIX, SIX - 10, top, velocity * 0.75 + (10 if j % 4 == 0 else 0) + rng.randint(-5, 5))
        for e in range(6):
            accent = 12 if e % 2 == 0 else 0
            song.chord(RIFF, at + e * 2 * SIX, 2 * SIX - 30, power(root, 2), velocity - 8 + accent)
            song.note(RIFF_BASS, at + e * 2 * SIX, 2 * SIX - 30, n(root, 1), velocity + accent)
        song.note(CONTRA, at, BAR - 20, n(root, 1), velocity - 10)


def chugs(song, start, roots, velocity):
    """Power chords under the tune, sixteenths on the synth bass, eighths on the synth brass."""
    for k, root in enumerate(roots):
        at = start + k * BAR
        for j in range(12):
            song.note(RIFF_BASS, at + j * SIX, SIX - 15, n(root, 1), velocity + (10 if j % 4 == 0 else 0) + rng.randint(-4, 4))
        for e in range(6):
            song.chord(RIFF, at + e * 2 * SIX, 2 * SIX - 30, power(root, 2), velocity - 10 + (10 if e % 2 == 0 else 0))
        song.note(CONTRA, at, BAR - 20, n(root, 1), velocity - 10)


def blast(song, start, bars, velocity):
    """Blast beats: kick on every sixteenth, snare on every eighth, ride on the beat, a crash every other bar."""
    for k in range(bars):
        at = start + k * BAR
        for j in range(12):
            song.note(DRUMS, at + j * SIX, 50, KICK, velocity - 6 + rng.randint(-4, 4))
            if j % 2 == 0:
                song.note(DRUMS, at + j * SIX, 50, SNARE, velocity + (8 if j == 0 else 0) + rng.randint(-4, 4))
            if j % 4 == 0:
                song.note(DRUMS, at + j * SIX, 50, RIDE, velocity - 16)
        if k % 2 == 0:
            song.note(DRUMS, at, 80, CRASH if k % 4 == 0 else CHINA, velocity + 10)


def double_kick(song, start, bars, velocity):
    """Double kick in sixteenths, the snare on two, a crash on each bar's one."""
    for k in range(bars):
        at = start + k * BAR
        for j in range(12):
            song.note(DRUMS, at + j * SIX, 50, KICK, velocity - 8 + rng.randint(-4, 4))
        song.note(DRUMS, at + TPQ, 50, SNARE, velocity + 6)
        song.note(DRUMS, at, 80, CRASH if k % 2 == 0 else CHINA, velocity + 6)
        for beat in range(3):
            song.note(DRUMS, at + beat * TPQ, 50, RIDE, velocity - 18)


def cold_drone(song, start, bars, velocity, choir=True, tension=False):
    """Organ on E with its fifth and the low octave, the halo pad, the choir; with tension, the choir's F rubs on E."""
    for k in range(bars):
        at = start + k * BAR
        song.chord(ORGAN, at, BAR - 20, [n('E', 1), n('E', 2), n('B', 2), n('E', 3)], velocity)
        song.chord(PAD, at, BAR - 20, [n('E', 3), n('B', 3), n('E', 4)], velocity - 8)
        if choir:
            top = n('F', 4) if tension and k >= bars - 2 else n('E', 4)
            song.chord(CHOIR, at, BAR - 20, [n('B', 3), top, n('B', 4)], velocity - 4)


def choir_chords(song, start, roots, velocity):
    for k, root in enumerate(roots):
        song.chord(CHOIR, start + k * BAR, BAR - 20, [n(root, 3) + 12, n(root, 3) + 19], velocity)


def fiddle_tune(song, start, bars, velocity):
    """The fiddle's ornamented first half: a quick upper neighbour before every note of a quarter or longer."""
    t = start - 2 * SIX
    song.note(FIDDLE, t, 2 * SIX - 10, PICKUP[0], velocity - 10)
    t = start
    for bar in bars:
        for pitch, length in bar:
            ticks = length * SIX
            if pitch is not None:
                if length >= 4:
                    song.note(FIDDLE, t, 40, pitch + 2, velocity - 18)
                    song.note(FIDDLE, t + 40, ticks - 55, pitch, velocity + rng.randint(-4, 4))
                else:
                    song.note(FIDDLE, t, ticks - 15, pitch, velocity + rng.randint(-5, 5))
            t += ticks


def build(song):
    at = 2 * SIX  # the first downbeat; a pickup may sit before it
    song.tempo(0, FAST)

    # intro: the cold drone, a lone saw creeping in on B
    cold_drone(song, at, 8, 76, tension=True)
    for j in range(4 * 12):
        song.note(LEAD_SAW, at + 4 * BAR + j * SIX, SIX - 10, n('B', 4), 40 + j)
    song.note(DRUMS, at + 7 * BAR, 80, CRASH, 90)
    at += 8 * BAR

    # riff A
    riff(song, at, RIFF_A, 96)
    double_kick(song, at, 8, 96)
    choir_chords(song, at, RIFF_A, 84)
    at += 8 * BAR

    # verse 1: the tune on the lead, blasts
    roots = [root for root in TUNE_ROOTS for _ in range(AUGMENT)]
    lead_tune(song, at, 0, 100)
    chugs(song, at, roots, 92)
    blast(song, at, len(roots), 96)
    choir_chords(song, at, roots, 88)
    at += (len(roots) + 1) * BAR

    # riff B
    riff(song, at, RIFF_B, 98)
    double_kick(song, at, 8, 98)
    choir_chords(song, at, RIFF_B, 92)
    at += 8 * BAR

    # the fiddle interlude, slow, over the drone; a tom roll back up
    song.tempo(at, SLOW)
    cold_drone(song, at, 10, 72)
    fiddle_tune(song, at + 2 * SIX, FIRST_HALF + [FIRST_ENDING] + FIRST_HALF + [SECOND_ENDING], 100)
    for j in range(12):
        song.note(DRUMS, at + 9 * BAR + j * SIX, 60, [TOM_HI, TOM_MID, TOM_LO][j % 3], 70 + j * 4)
    at += 10 * BAR

    # verse 2: the lead an octave up, the low brass with the tune beneath, blasts
    song.tempo(at, FAST)
    lead_tune(song, at, 12, 104)
    t = at
    for bar in TUNE:
        for pitch, length in bar:
            if pitch is not None:
                song.note(LOWBRASS, t, length * SIX * AUGMENT - 20, pitch - 12, 100)
            t += length * SIX * AUGMENT
    chugs(song, at, roots, 96)
    blast(song, at, len(roots), 100)
    choir_chords(song, at, roots, 94)
    at += (len(roots) + 1) * BAR

    # riff B again
    riff(song, at, RIFF_B, 100)
    double_kick(song, at, 8, 100)
    choir_chords(song, at, RIFF_B, 96)
    at += 8 * BAR

    # outro: the riff falls into the drone, a last hit
    riff(song, at, ['E', 'F'], 96)
    double_kick(song, at, 2, 92)
    cold_drone(song, at + 2 * BAR, 4, 80)
    song.chord(RIFF, at + 2 * BAR, BAR, power('E', 2), 110)
    song.note(DRUMS, at + 2 * BAR, 80, CRASH, 112)
    song.note(DRUMS, at + 2 * BAR, 60, KICK, 112)
    return at + 6 * BAR


def main():
    global AUGMENT, FAST
    args = sys.argv[1:]
    while args and args[0].startswith('--'):
        flag, value = args[0], int(args[1])
        args = args[2:]
        if flag == '--augment':
            AUGMENT = value
        elif flag == '--tempo':
            FAST = value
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
    write(args[0], song, end + BAR)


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
