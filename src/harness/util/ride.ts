import type { Advance } from '../clock';
import type { Lockstep } from '../time';

/** What a fade plays in the client (fade.ts). */
const FADES: Record<number, string> = { 1377: 'dark', 1378: 'light' };

/** One moment of a ride: the view's dark or light begun, or the tile the player has come to. */
export type Moment = [tick: number, what: string];

/** Keeps from now on, in order, each dark and light the player's client is told to begin and each tile it sees them come to. */
export const watchRide = (time: Lockstep): Moment[] => {
    const moments: Moment[] = [];
    const note = <Passed extends Advance>(passed: Passed): Passed => {
        for (const { type, tick, animationId, to } of passed.observations) {
            if (type === 'message.AnimateWidgetModel' && FADES[Number(animationId)]) {
                moments.push([tick, FADES[Number(animationId)]]);
            } else if (type === 'self.moved') {
                const { x, y } = to as { x: number; y: number };
                moments.push([tick, `${x},${y}`]);
            }
        }
        return passed;
    };
    const { advance, until } = time;
    time.advance = async ticks => note(await advance.call(time, ticks));
    time.until = async options => note(await until.call(time, options));
    return moments;
};

/** The moments from the last dark on, by the tick from it; those of one tick by the alphabet. */
export const sinceDark = (moments: Moment[]): Moment[] => {
    const dark = moments.map(([, what]) => what).lastIndexOf('dark');
    if (dark < 0) {
        return [];
    }
    const since = moments.slice(dark).map(([tick, what]): Moment => [tick - moments[dark][0], what]);
    return since.sort(([tick, what], [other, otherWhat]) => tick - other || what.localeCompare(otherWhat));
};
