import { randomBetween } from '@engine/util/rng';
import { CHAMBERS } from './rooms';

/**
 * Which door is the true one, the same for everybody in the world. Of the four in each chamber another each time anybody begins to plunder (the RuneScape wiki,
 * 22 July and 18 September 2008), so that "the other players can then quickly follow the player that found the open door" (4 January 2007) for as long as nobody
 * does; of the pyramid's own four about every 25 minutes (the OSRS wiki, 26 August 2022; "which door the right one is seems to change", says Tarik). Another may
 * be the same again. Behind those four lie four tombs, each behind one of them: 101 doors in the recordings 1857, 552, 549 and 1843, shuffled anew at 2,500 ticks. After three wrong ones the fourth may be wrong too, if they have changed meanwhile: that it always opens is of 18 August 2016.
 *
 * UNVERIFIED (PP-13): that all of it was so in 2006, before anybody wrote it down. A film of two players at the doors would settle some of it.
 */
const DOORS = 4;
const drawn = (): number => randomBetween(0, DOORS - 1);
/** Which of the four tombs lies behind each door. */
const shuffled = (): number[] => {
    const tombs = [...Array(DOORS).keys()];
    for (let last = DOORS - 1; last > 0; last--) {
        const other = randomBetween(0, last);
        [tombs[last], tombs[other]] = [tombs[other], tombs[last]];
    }
    return tombs;
};

export const OUTER_DOORS_CHANGE_TICKS = 2_500;

export class TrueDoors {
    private inner: number[] = CHAMBERS.map(drawn);
    private outer = shuffled();
    private outerSince = 0;

    /** Somebody has begun to plunder. */
    public begun(): void {
        this.inner = CHAMBERS.map(drawn);
    }

    /** Whether a chamber's door leads on: never out of the last, behind whose four there is nothing. */
    public leadsOn(chamber: number, door: number): boolean {
        return chamber < CHAMBERS.length - 1 && this.inner[chamber] === door;
    }

    /** Which tomb is behind this door of the pyramid, at this tick of the world. The first is the mummy's. */
    public tombBehind(door: number, tick: number): number {
        if (tick - this.outerSince >= OUTER_DOORS_CHANGE_TICKS) {
            this.outerSince = tick;
            this.outer = shuffled();
        }
        return this.outer[door];
    }
}
