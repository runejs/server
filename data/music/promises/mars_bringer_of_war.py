"""
Sir Mordred's boss theme: Holst's "Mars, the Bringer of War" (1914-16, public domain), arranged for the 435 client's
General MIDI synth in a black-metal style. Written from the 1921 full score; nobody else's arrangement is used.

Material taken from Holst:
- the 5/4 ostinato on G: triplet, quarter, quarter, two eighths, quarter (strings col legno, harps, timpani);
- the opening theme (bassoons and horns, bars 3-6): G held, up to D, then D-flat falling to C;
- the dotted fanfare figure (tenor tuba solo before fig. II);
- the bitonal climax of fig. II (D-flat major held over the G ostinato);
- the ending (fig. XII): the ostinato hammered as chords, thinning out, rallentando to a held C.

GM only, 11 channels, drums on 10, no SysEx or banks, levels by CC7, pans by CC10. One pass is a seamless loop: it ends
on the held C and the timpani lead back into the G ostinato the pass starts with. The client never loops a song
(MidiPlayer plays it once), so the file holds several passes.

Usage: python3 mars_bringer_of_war.py <out.mid> [passes]  (the game file is 2 passes)
"""
import random
import struct
import sys

TPQ = 480
BAR = 5 * TPQ
BPM = 168

# Channels and GM programs (0-based programs)
GTR_TREM, GTR_RING, BASS, LOWBRASS, HORNS, CHOIR, ORGAN, PIZZ, TIMP, DRUMS, HARP = range(11)
PROGRAMS = {
    GTR_TREM: 30,  # Distortion Guitar: tremolo picking
    GTR_RING: 29,  # Overdriven Guitar: ringing power chords
    BASS: 33,  # Electric Bass (finger)
    LOWBRASS: 61,  # Brass Section, low: the droning lead
    HORNS: 60,  # French Horn: theme doubling, fanfares
    CHOIR: 52,  # Choir Aahs
    ORGAN: 19,  # Church Organ
    PIZZ: 45,  # Pizzicato Strings: Holst's col legno ostinato
    TIMP: 47,  # Timpani
    HARP: 46,  # Orchestral Harp: Holst's harps
}
# Channel levels, balanced through the game's soundbank (OSRS patches, see the client's MusicSoundbank): guitars and
# drums in front, pads behind
LEVELS = {GTR_TREM: 113, GTR_RING: 112, BASS: 105, LOWBRASS: 113, HORNS: 88, CHOIR: 85, ORGAN: 79, PIZZ: 105, TIMP: 104,
          DRUMS: 133, HARP: 84}
# Channel volume scale, so the theme sits about as loud as the game's own fight music (attack1-6) through the client
MASTER = 0.86
PANS = {GTR_TREM: 22, GTR_RING: 106, BASS: 64, LOWBRASS: 58, HORNS: 72, CHOIR: 64, ORGAN: 64, PIZZ: 44, TIMP: 64,
        DRUMS: 64, HARP: 84}

# Drum notes (GM)
# (key 47 for the middle tom: the game's soundbank, made from OSRS's kit, has no low tom 45 or high tom 50)
KICK, SNARE, CRASH, RIDE, CHINA, TOM_LO, TOM_MID, TOM_HI, HAT = 36, 38, 49, 51, 52, 41, 47, 48, 42

# MIDI notes
def n(name, octave):
    pcs = {'C': 0, 'Db': 1, 'D': 2, 'Eb': 3, 'E': 4, 'F': 5, 'Gb': 6, 'G': 7, 'Ab': 8, 'A': 9, 'Bb': 10, 'B': 11}
    return 12 * (octave + 1) + pcs[name]

# The ostinato: (offset, length) in ticks within a 5/4 bar
OSTINATO = [(0, 160), (160, 160), (320, 160), (480, 480), (960, 480), (1440, 240), (1680, 240), (1920, 480)]

rng = random.Random(1916)


class Song:
    def __init__(self):
        self.events = []  # (tick, order, channel, bytes)

    def note(self, ch, tick, length, pitch, velocity):
        velocity = max(1, min(127, int(velocity)))
        self.events.append((tick, 1, ch, bytes([0x90 | ch, pitch, velocity])))
        self.events.append((tick + max(1, length), 0, ch, bytes([0x90 | ch, pitch, 0])))

    def chord(self, ch, tick, length, pitches, velocity):
        for p in pitches:
            self.note(ch, tick, length, p, velocity)

    def cc(self, ch, tick, number, value):
        self.events.append((tick, 2, ch, bytes([0xB0 | ch, number, value])))

    def program(self, ch, tick, program):
        self.events.append((tick, 3, ch, bytes([0xC0 | ch, program])))

    def tempo(self, tick, bpm):
        mpq = int(round(60_000_000 / bpm))
        self.events.append((tick, 4, -1, b'\xff\x51\x03' + mpq.to_bytes(3, 'big')))


def ostinato_notes(bar_tick, gap=20):
    for off, length in OSTINATO:
        yield bar_tick + off, length - gap


def power(root):
    return [root, root + 7, root + 12]


def pass_(song, t0):
    """One pass of the loop starting at tick t0; returns the tick it ends on."""
    song.tempo(t0, BPM)
    bar = lambda i: t0 + i * BAR

    # ---------------- Intro, bars 0-7: Holst's opening -------------------------------------------------------
    for i in range(8):
        crescendo = 50 + i * 6
        for tick, length in ostinato_notes(bar(i)):
            song.note(PIZZ, tick, length, n('G', 2), crescendo + (8 if tick == bar(i) else 0))
            song.note(TIMP, tick, length, n('G', 2), crescendo - 4)
        # harps: G with the octave and D above, on the ostinato's long notes
        for off in (0, 480, 960, 1920):
            song.chord(HARP, bar(i) + off, 400, [n('G', 1), n('G', 2), n('D', 3)], crescendo)
        if i % 2 == 0:
            song.note(DRUMS, bar(i), 400, CHINA, 34 + i * 4)  # the gong's swell, thinly
    # the theme, bassoon-and-horn register: G (8 beats), D (2) | Db (3), C (2) | C held
    theme = [(0, 8 * TPQ, 'G'), (8 * TPQ, 2 * TPQ, 'D'), (10 * TPQ, 3 * TPQ, 'Db'), (13 * TPQ, 7 * TPQ, 'C')]
    for start_bar, octave, vel in ((2, 3, 70), (6, 3, 84)):
        for off, length, name in theme:
            if bar(start_bar) + off >= bar(8):
                break
            end = min(length, bar(8) - (bar(start_bar) + off))
            song.note(HORNS, bar(start_bar) + off, end - 30, n(name, octave), vel)
    # the guitars creep in under bar 6: palm-muted chugs on the ostinato
    for i in (6, 7):
        for tick, length in ostinato_notes(bar(i), gap=60):
            song.chord(GTR_RING, tick, length, [n('G', 2), n('D', 3)], 60 + (i - 6) * 14)
            song.note(BASS, tick, length, n('G', 1), 70 + (i - 6) * 12)
    # a tom roll into the verse
    for k in range(10):
        song.note(DRUMS, bar(7) + 1440 + k * 96, 90, [TOM_HI, TOM_MID, TOM_LO][k % 3], 70 + k * 5)

    # ---------------- Verse, bars 8-23: the band and the theme ---------------------------------------------------
    for i in range(8, 24):
        b = bar(i)
        # the ostinato chugged on G, with Holst's accent on each long note
        for tick, length in ostinato_notes(b, gap=50):
            accent = 14 if (tick - b) in (0, 480, 960, 1920) else 0
            song.chord(GTR_RING, tick, length, power(n('G', 2)), 86 + accent)
            song.note(BASS, tick, length, n('G', 1), 94 + accent)
            song.note(DRUMS, tick, 60, KICK, 92 + accent)
        # snare on beats 3 and 5, ride on every beat, crash at the top of each phrase
        song.note(DRUMS, b + 960, 60, SNARE, 104)
        song.note(DRUMS, b + 1920, 60, SNARE, 110)
        for beat in range(5):
            song.note(DRUMS, b + beat * TPQ, 60, RIDE, 70 + (12 if beat == 0 else 0))
        if (i - 8) % 4 == 0:
            song.note(DRUMS, b, 60, CRASH, 112)
    # the theme as a low droning lead, twice: the second time an octave higher in the horns and with the choir
    for start_bar, second in ((8, False), (12, False), (16, True), (20, True)):
        for off, length, name in theme:
            song.note(LOWBRASS, bar(start_bar) + off, length - 40, n(name, 2), 104)
            if second:
                song.note(HORNS, bar(start_bar) + off, length - 40, n(name, 3), 96)
    # choir and organ: G minor colour, then the Db-major clash as the verse ends
    for i, chord in ((16, ['G', 'Bb', 'D']), (18, ['G', 'Bb', 'D']), (20, ['Ab', 'C', 'Eb']), (22, ['Db', 'F', 'Ab'])):
        song.chord(CHOIR, bar(i), 2 * BAR - 60, [n(c, 4) for c in chord], 74)
        song.chord(ORGAN, bar(i), 2 * BAR - 60, [n(chord[0], 3)] + [n(c, 4) for c in chord], 70)
    # the fanfare figure (tenor tuba, before fig. II) in the horns over the last bars: a dotted leap of a fourth
    for i in (21, 22, 23):
        for beat in (2, 4):
            t = bar(i) + beat * TPQ
            song.note(HORNS, t - 60, 50, n('D', 4), 92)
            song.note(HORNS, t, 380, n('G', 4), 104)

    # ---------------- Climax, bars 24-39: tremolo and blast beats, fig. II --------------------------------------
    # each chord for two bars; the theme in augmentation underneath (G, D, Db, C)
    harmony = [('G', 'G'), ('Ab', 'G'), ('Db', 'D'), ('C', 'Db'), ('G', 'C'), ('Ab', 'C'), ('Bb', 'D'), ('Db', 'G')]
    for k, (root, bass) in enumerate(harmony):
        b = bar(24 + 2 * k)
        minor = root in ('G', 'C')
        triad = [n(root, 3), n(root, 3) + (3 if minor else 4), n(root, 3) + 7]
        # tremolo picking: a 16th stream, every note of the ostinato re-attacked at its onset
        for j in range(2 * 20):
            t = b + j * 120
            accent = 16 if (j % 20) * 120 in (0, 480, 960, 1440, 1920) else 0
            song.chord(GTR_TREM, t, 100, [triad[0] + 12, triad[2] + 12], 86 + accent + rng.randint(-5, 5))
        # the other guitar and the bass keep the ostinato on the bass note
        for half in range(2):
            for tick, length in ostinato_notes(b + half * BAR, gap=40):
                song.chord(GTR_RING, tick, length, power(n(bass, 2)), 100)
                song.note(BASS, tick, length, n(bass, 1), 104)
        # choir and organ hold the chord, fff
        song.chord(CHOIR, b, 2 * BAR - 40, [triad[0] + 12, triad[1] + 12, triad[2] + 12], 92)
        song.chord(ORGAN, b, 2 * BAR - 40, [n(root, 2), triad[0], triad[1], triad[2]], 84)
        # blast: kick on every 16th, snare on every 8th, ride on the beat, crash on the bar
        for j in range(2 * 20):
            t = b + j * 120
            song.note(DRUMS, t, 50, KICK, 88 + rng.randint(-4, 4))
            if j % 2 == 0:
                song.note(DRUMS, t, 50, SNARE, 98 + (10 if j % 10 == 0 else 0) + rng.randint(-4, 4))
            if j % 4 == 0:
                song.note(DRUMS, t, 50, RIDE, 86)
        song.note(DRUMS, b, 80, CRASH, 120)
        song.note(DRUMS, b + BAR, 80, CHINA, 108)
    # the low lead: the theme stretched over the climax, one note per four bars
    for k, name in enumerate(['G', 'D', 'Db', 'C']):
        song.note(LOWBRASS, bar(24 + 4 * k), 4 * BAR - 60, n(name, 2), 112)
        song.note(HORNS, bar(24 + 4 * k), 4 * BAR - 60, n(name, 3), 104)

    # ---------------- Interlude, bars 40-47: half time, the theme in the organ ------------------------------------
    for i in range(40, 48):
        b = bar(i)
        for tick, length in ostinato_notes(b, gap=60):
            song.note(BASS, tick, length, n('G', 1), 92)
            song.note(DRUMS, tick, 60, KICK, 96)
            song.note(TIMP, tick, length, n('G', 2), 80)
        song.note(DRUMS, b + 1440, 60, SNARE, 108)  # half time: one snare a bar
        song.note(DRUMS, b, 60, CRASH if i % 4 == 0 else RIDE, 96)
        # the ringing guitar holds a G power chord across the bar
        song.chord(GTR_RING, b, BAR - 40, power(n('G', 2)), 88)
    for start_bar in (40, 44):
        for off, length, name in theme:
            song.chord(ORGAN, bar(start_bar) + off, length - 40, [n(name, 2), n(name, 3)], 92)
            song.note(CHOIR, bar(start_bar) + off, length - 40, n(name, 4), 70)

    # ---------------- Breakdown, bars 48-59: the ending's hammered chords, slow and heavy -------------------------
    # Holst's last page: the ostinato as chords with rests opening between them. Db major over C, then C alone.
    hammer = [
        [0, 160, 320, 480, 960, 1440, 1680, 1920],  # the whole ostinato
        [0, 480, 960, 1920],
        [0, 160, 320, 480, 960],
        [0, 960, 1920],
        [0, 160, 320, 480, 960, 1440, 1680, 1920],
        [0, 480, 1920],
        [0, 960],
        [0, 1920],
    ]
    clash = [n('Db', 3), n('F', 3), n('Ab', 3)]
    for k, onsets in enumerate(hammer):
        b = bar(48 + k)
        for off in onsets:
            t = b + off
            song.chord(GTR_RING, t, 140, power(n('C', 2)), 116)
            song.chord(GTR_TREM, t, 140, [c + 12 for c in clash], 112)
            song.note(BASS, t, 140, n('C', 1), 116)
            song.chord(LOWBRASS, t, 140, [n('C', 2)] + clash, 112)
            song.note(TIMP, t, 140, n('C', 2), 116)
            song.note(DRUMS, t, 60, KICK, 120)
            song.note(DRUMS, t, 60, SNARE if off % 960 == 0 else TOM_LO, 112)
            if off == 0:
                song.note(DRUMS, t, 60, CRASH, 124)
        song.chord(CHOIR, b, BAR - 40, [n('C', 4), n('Db', 4), n('F', 4), n('Ab', 4)], 80)
    # rallentando into the last chord
    for k, bpm in enumerate([150, 136, 122, 108]):
        song.tempo(bar(52 + k), bpm)
    # the last chord: C, fff, held, everybody (bars 56-59), the timpani rolling under it
    b = bar(56)
    song.chord(GTR_RING, b, 3 * BAR, power(n('C', 2)), 124)
    song.chord(GTR_TREM, b, 3 * BAR, [n('C', 3), n('G', 3), n('C', 4)], 118)
    song.note(BASS, b, 3 * BAR, n('C', 1), 124)
    song.chord(LOWBRASS, b, 3 * BAR, [n('C', 2), n('G', 2), n('C', 3)], 124)
    song.chord(HORNS, b, 3 * BAR, [n('C', 3), n('G', 3)], 116)
    song.chord(CHOIR, b, 3 * BAR, [n('C', 4), n('G', 4), n('C', 5)], 100)
    song.chord(ORGAN, b, 3 * BAR, [n('C', 2), n('C', 3), n('G', 3), n('C', 4)], 100)
    song.note(DRUMS, b, 80, CRASH, 127)
    song.note(DRUMS, b, 80, CHINA, 120)
    song.note(DRUMS, b, 80, KICK, 127)
    for j in range(3 * 20):
        song.note(TIMP, b + j * 120, 110, n('C', 2), 110 - j)
    # the last bar: the timpani alone turn to G and lead back into the ostinato
    song.tempo(bar(59), BPM)
    for j in range(20):
        song.note(TIMP, bar(59) + j * 120, 110, n('G', 2), 40 + j)
    return bar(60)


def main():
    out = sys.argv[1]
    passes = int(sys.argv[2]) if len(sys.argv) > 2 else 4
    song = Song()
    for ch, program in PROGRAMS.items():
        song.program(ch, 0, program)
    for ch in list(PROGRAMS) + [DRUMS]:
        song.cc(ch, 0, 7, round(LEVELS[ch] * MASTER))
        song.cc(ch, 0, 10, PANS[ch])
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
            data += msg[1:]  # running status
        else:
            data += msg
            status = msg[0]
    data += varlen(max(0, end - last)) + b'\xff\x2f\x00'
    return b'MTrk' + struct.pack('>I', len(data)) + bytes(data)


def write(path, song, end):
    tracks = [track_bytes([e for e in song.events if e[2] == -1], end)]
    for ch in sorted({e[2] for e in song.events if e[2] >= 0}):
        tracks.append(track_bytes([e for e in song.events if e[2] == ch], end))
    header = b'MThd' + struct.pack('>IHHH', 6, 1, len(tracks), TPQ)
    with open(path, 'wb') as f:
        f.write(header + b''.join(tracks))


if __name__ == '__main__':
    main()
