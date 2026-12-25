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

/** A line as a recording has it: '601:15' is sound 601 with a delay of fifteen, 'jingle 76', and 'moves 2292' the player's own movement. */
export type Line = [tick: number, what: string];

const inWords = ({ type, soundId, delay, songId, id }: Observation): string | undefined => {
    switch (type) {
        case 'message.PlaySound':
            return `${soundId}${Number(delay) ? `:${delay}` : ''}`;
        case 'message.PlayQuickSong':
            return `jingle ${songId}`;
        case 'self.animation':
            return Number(id) > 0 ? `moves ${id}` : undefined;
        default:
            return undefined;
    }
};

/** What the client is told in the next ticks, as a recording has it. */
export const writesDown = async (time: Lockstep, ticks: number): Promise<Line[]> =>
    (await time.advance(ticks)).observations.flatMap(o => {
        const what = inWords(o);
        return what ? [[Number(o.tick), what] as Line] : [];
    });

/** Of these lines only those that say one of `only`, with their ticks counted from the first of them. */
export const countedFromFirst = (lines: Line[], only: string[]): Line[] => {
    const wanted = lines.filter(([, what]) => only.includes(what));
    return wanted.map(([tick, what]) => [tick - wanted[0][0], what]);
};
