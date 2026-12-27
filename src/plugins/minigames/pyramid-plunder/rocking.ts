import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { logger } from '@runejs/common';
import type { LandscapeObject } from '@runejs/filestore';
import { CHAMBERS } from './rooms';

/**
 * The sarcophagi rock by themselves, those of the first seven chambers all to one beat, whoever has opened them, and the eighth never: some 16,000 times in the
 * recordings 1857, 552, 549 and 1843, and not once off it.
 */
const SARCOPHAGUS = 16547;
const BEAT = 5;
const Seq = { READY: 4337, ROCKS: 4336 };
const ROCKING = CHAMBERS.slice(0, -1).map(({ sarcophagus: [x, y] }) => new Position(x, y, 0));

let isRocking = false;

/** On for as long as anybody is there to see it. */
export const rockWhile = (plunderers: () => Player[]): void => {
    if (isRocking) {
        return;
    }
    isRocking = true;
    void rock(plunderers)
        .catch(error => logger.error('Error rocking the sarcophagi', error))
        .finally(() => (isRocking = false));
};

const rock = async (plunderers: () => Player[]): Promise<void> => {
    const [first] = plunderers();
    const { instance } = first;
    const sarcophagi = ROCKING.map(at => activeWorld.findObjectAtLocation(first, SARCOPHAGUS, at).object).filter(
        (object): object is LandscapeObject => object !== null,
    );
    for (let tick = 0; plunderers().length > 0; tick = (tick + 1) % BEAT) {
        if (tick <= 1) {
            sarcophagi.forEach(object => instance.animateGameObject(object, tick === 0 ? Seq.READY : Seq.ROCKS));
        }
        await activeWorld.ticks(1);
    }
};
