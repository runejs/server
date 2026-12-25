import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { random, randomBetween } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import { animationIds } from '@engine/world/config/animation-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import { giveOrDrop } from '@plugins/items/give-or-drop';

/** The sheep that carry wool, and what each looks like shorn: Lost City 377's sheepunsheered, 2 and 3 (white, black, brown). */
const SHORN: Record<string, string> = {
    'rs:sheep': 'rs:naked_sheep',
    'rs:sheep:1763': 'rs:sheep:1762',
    'rs:sheep:1765': 'rs:sheep:1764',
};
const WOOLLY_SHEEP = Object.keys(SHORN);
const SHORN_SHEEP = Object.values(SHORN);

/** Client cycles into the movement that the shears are heard: 29 of 29 recorded in OSRS (cap1718 and cap96). */
const SHEARS_HEARD_AFTER = 10;
/**
 * From the shears to the wool, the sheep bald on the same tick: two ticks in all 53 of recordings 69, 1718 and 3276, and
 * Lost City 377's two p_delay(0). It bleats a tick later, and its rhythm starts anew.
 */
const SHEAR_TICKS = 2;
const BLEAT_AFTER_SHEARING_TICKS = 1;
/** A sheep, shorn or not, bleats 25 to 49 ticks after its last bleat, evenly spread (OSRS recordings 1441, 349, 1552). */
const BLEAT_MIN_TICKS = 25;
const BLEAT_MAX_TICKS = 49;
// UNVERIFIED (CQ-29): both numbers are Lost City 377's, which doubts the chance itself ("confirm this chance?"). That
// sheep get away sometimes is in tip.it's guide of October 2006. The OSRS recordings have wool back after 10 ticks, but
// in Leagues only; outside it (3276) a sheep is still bald after 16. A 2006 video would settle both.
const ESCAPE_CHANCE = 1 / 4;
const WOOL_GROWS_TICKS = 100;
const ESCAPE_STEPS = 5;

/**
 * An NPC's own scripts run on its queue, so a wait ends with the NPC: the queue rejects when it is destroyed.
 */
const npcWait = async (npc: Npc, ticks: number): Promise<boolean> => {
    try {
        await npc.tickQueue.requestTicks({ ticks });
        return npc.exists;
    } catch {
        return false;
    }
};

/** Each sheep's running rhythm: starting it anew ends the one before. */
const rhythms = new WeakMap<Npc, symbol>();

const baa = (npc: Npc): void => {
    npc.say('Baa!');
    npc.playSound(soundIds.sheepBaa);
};

/** A sheep bleats, each at its own rhythm, for as long as it exists. */
export const bleat = async (npc: Npc, firstWait = randomBetween(BLEAT_MIN_TICKS, BLEAT_MAX_TICKS)): Promise<void> => {
    const rhythm = Symbol('bleat');
    rhythms.set(npc, rhythm);
    let wait = firstWait;
    while ((await npcWait(npc, wait)) && rhythms.get(npc) === rhythm) {
        baa(npc);
        wait = randomBetween(BLEAT_MIN_TICKS, BLEAT_MAX_TICKS);
    }
};

const initAction: npcInitActionHandler = ({ npc }) => {
    void bleat(npc);
};

/** Bald: spawned so, or shorn a while ago (it keeps the key it was spawned with, and changes its look). */
const isShorn = (npc: Npc): boolean => !(npc.key in SHORN) || npc.id === findNpc(SHORN[npc.key]).gameId;

export const shearAction: itemOnNpcActionHandler = async ({ player, npc }) => {
    if (isShorn(npc)) {
        // On film: video eQEYx8hwA_I, 7 October 2005, at 2:41
        player.sendMessage('This sheep has already been shorn.');
        return;
    }
    player.playAnimation(animationIds.shearSheep);
    player.playSound(soundIds.shearSheep, 1, SHEARS_HEARD_AFTER);
    if (random() < ESCAPE_CHANCE) {
        player.sendMessage('The sheep manages to get away from you!');
        npc.forceMovement(player.faceDirection, ESCAPE_STEPS);
        return;
    }
    // Face the player so it does not look odd once they walk away.
    npc.face(player.position);
    await player.delayManager.applyDelay(SHEAR_TICKS);

    player.sendMessage('You get some wool.');
    giveOrDrop(player, { itemId: gameId('rs:wool'), amount: 1 });
    npc.transformInto(SHORN[npc.key]);
    void bleat(npc, BLEAT_AFTER_SHEARING_TICKS);
    if (await npcWait(npc, WOOL_GROWS_TICKS)) {
        npc.transformInto(npc.key);
    }
};

export default {
    pluginId: 'rs:sheep_shearing',
    hooks: [
        {
            type: 'npc_init',
            npcs: [...WOOLLY_SHEEP, ...SHORN_SHEEP],
            handler: initAction,
        },
        {
            type: 'item_on_npc',
            npcs: [...WOOLLY_SHEEP, ...SHORN_SHEEP],
            itemIds: [gameId('rs:shears'), gameId('rs:shears:5603')],
            walkTo: true,
            handler: shearAction,
        },
    ],
};
