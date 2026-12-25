import type { Advance } from '../clock';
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
