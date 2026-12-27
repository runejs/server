import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';

const SNORE = 'rs:sound/troll_snore';
/** troll_zeds */
const ZEDS = 277;
const HEARD_WITHIN = 5;

export const snore = (npc: Npc, heardWithin: number): void =>
    activeWorld.playLocationSound(npc.position, npc.instance.instanceId, SNORE, 1, heardWithin, heardWithin);

/** The Zs over one who sleeps. */
export const showZeds = (npc: Npc): void => npc.playGraphics({ id: ZEDS, delay: 0, height: 0 });

/** A snore that is seen as well: every one of 818 recorded, of the guard in Port Sarim's jail and of the troll by the goutweed. */
export const snoresInSleep = (npc: Npc, heardWithin = HEARD_WITHIN): void => {
    showZeds(npc);
    snore(npc, heardWithin);
};
