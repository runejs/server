import type { Advance, Observation } from '../clock';
import type { Lockstep } from '../time';

/** A sound (Jagex's number for it) or a jingle, as the client was told to play it. */
export interface Heard {
    tick: number;
    id: number;
    jingle?: true;
}

/**
 * Keeps an ear on a scene from now on: every sound and jingle its player's client is sent, in order. `heard.splice(0)` takes what
 * has been heard so far.
 */
export const listen = (time: Lockstep): Heard[] => {
    const heard: Heard[] = [];
    const note = <Passed extends Advance>(passed: Passed): Passed => {
        for (const { type, tick, soundId, songId } of passed.observations) {
            if (type === 'message.PlaySound') {
                heard.push({ tick, id: Number(soundId) });
            } else if (type === 'message.PlayQuickSong') {
                heard.push({ tick, id: Number(songId), jingle: true });
            }
        }
        return passed;
    };
    const { advance, until } = time;
    time.advance = async ticks => note(await advance.call(time, ticks));
    time.until = async options => note(await until.call(time, options));
    return heard;
};

/**
 * A line as a recording has it: '601:15' is sound 601 with a delay of fifteen, '@2215' one placed on a tile, 'jingle 76', and 'moves 2292' the player's own
 * movement.
 */
export type Line = [tick: number, what: string];

const inWords = ({ type, soundId, delay, songId, id }: Observation): string | undefined => {
    const late = Number(delay) ? `:${delay}` : '';
    switch (type) {
        case 'message.PlaySound':
            return `${soundId}${late}`;
        case 'message.PlaySoundAtPosition':
            return `@${soundId}${late}`;
        case 'message.PlayQuickSong':
            return `jingle ${songId}`;
        case 'self.animation':
            return Number(id) > 0 ? `moves ${id}` : undefined;
        default:
            return undefined;
    }
};

/** Writes down all the client is told while `during` lasts, or in so many ticks, as a recording has it. */
export const writesDown = async (time: Lockstep, during: number | (() => Promise<unknown>)): Promise<Line[]> => {
    const lines: Line[] = [];
    const { advance } = time;
    time.advance = async ticks => {
        const passed = await advance.call(time, ticks);
        for (const seen of passed.observations) {
            const what = inWords(seen);
            if (what) {
                lines.push([Number(seen.tick), what]);
            }
        }
        return passed;
    };
    try {
        await (typeof during === 'number' ? time.advance(during) : during());
    } finally {
        time.advance = advance;
    }
    return lines;
};

/** Of these lines only those that say one of `only`, with their ticks counted from the first of them; those of a tick by their words. */
export const countedFromFirst = (lines: Line[], only: string[]): Line[] => {
    const wanted = lines.filter(([, what]) => only.includes(what));
    return wanted
        .map(([tick, what]): Line => [tick - wanted[0][0], what])
        .sort(([one, a], [other, b]) => one - other || a.localeCompare(b));
};
