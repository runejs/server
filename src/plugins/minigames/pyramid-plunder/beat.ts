import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';
import { CHAMBERS } from './rooms';

/**
 * The beat of the tomb, one for everybody: every fifth tick the sarcophagi of the first seven chambers are made ready and in the next begin to slide open, whoever
 * has opened them, some 16,000 times in the recordings 1857, 552, 549 and 1843. Shut or open they have nothing that moves, so none of it is seen but on a lid that gives,
 * and those give on the beat alone (120 of 120, in the eighth chamber too, which is never sent it).
 */
const SARCOPHAGUS = 16547;
const BEAT = 5;
/** Whether the tick being played, or the one to come between two, is the beat's. */
export const isOnBeat = (): boolean => activeWorld.currentTick % BEAT === 0;

/** ntk_sarcophagi_anim_ready and ntk_sarcophagi_anim */
const Seq = { READY: 4337, SLIDES: 4336 };
const ON_THE_BEAT = CHAMBERS.slice(0, -1).map(({ sarcophagus: [x, y] }) => new Position(x, y, 0));

let isBeating = false;

/** On for as long as anybody is there to see it. */
export const beatWhile = (plunderers: () => Player[]): void => {
    if (isBeating) {
        return;
    }
    isBeating = true;
    void beat(plunderers)
        .catch(error => logger.error('Error in the beat of the sarcophagi', error))
        .finally(() => (isBeating = false));
};

const beat = async (plunderers: () => Player[]): Promise<void> => {
    const [first] = plunderers();
    const { instance } = first;
    const sarcophagi = ON_THE_BEAT.map(at => activeWorld.findObjectAtLocation(first, SARCOPHAGUS, at).object).filter(
        (object): object is LandscapeObject => object !== null,
    );
    for (let isAfterBeat = false; plunderers().length > 0; ) {
        const beats = isOnBeat();
        if (beats || isAfterBeat) {
            sarcophagi.forEach(object => instance.animateGameObject(object, beats ? Seq.READY : Seq.SLIDES));
        }
        isAfterBeat = beats;
        await activeWorld.ticks(1);
    }
};
