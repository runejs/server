import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import { dealDamage } from '@plugins/combat/core/hits';

/**
 * Gertrude's cat, upstairs in the Lumber Yard, and the crates her kittens mew in, for a player who is not looking for them (Lost
 * City 377's quest_fluffs.rs2; the OSRS wiki's Transcript:Gertrude's Cat has the same cries and lines). The rest is the quest's.
 */
const CAT = 'rs:gertrude_s_cat';
const CRATE = 'rs:crate';

/** human_pickupfloor and cat_attack. */
const REACH_DOWN = 827;
const CAT_ATTACK = 315;
// UNVERIFIED (MF-87): how much the scratch hurts is Lost City's alone
const SCRATCH = 3;

/** The crates mew one time in five, every 5 to 24 ticks. UNVERIFIED (MF-87): Lost City's alone. */
const MEW = { every: [5, 24], oneIn: 5 } as const;

/** She hisses and scratches whoever reaches for her. False if the player left meanwhile. */
const scratched = async ({ player, npc }: NpcInteractionAction): Promise<boolean> => {
    npc.face(player.position);
    player.playAnimation(REACH_DOWN);
    try {
        await player.delayManager.scriptDelay(1);
        npc.say('Hisss!');
        npc.playAnimation(CAT_ATTACK);
        await player.delayManager.scriptDelay(0);
        dealDamage(player, { damage: SCRATCH, atOnce: true });
        player.forceChat('Ouch!');
        await player.delayManager.scriptDelay(3);
    } catch {
        return false;
    }
    return true;
};

const pickUp = async (action: NpcInteractionAction): Promise<void> => {
    await scratched(action);
};

const stroke = async (action: NpcInteractionAction): Promise<void> => {
    if (await scratched(action)) {
        await dialogue([action.player], [text => 'Perhaps the cat wants something?']);
    }
};

// UNVERIFIED (MF-87): what a search says outside the quest is Lost City's alone. A film of 2005-07 would settle it.
const searchCrate = async ({ player }: NpcInteractionAction): Promise<void> => {
    player.sendMessage('You search the crate.');
    try {
        await player.delayManager.scriptDelay(4);
    } catch {
        return;
    }
    player.sendMessage('You find nothing.');
};

const mew = async (crate: Npc): Promise<void> => {
    try {
        while (crate.exists) {
            await crate.tickQueue.requestTicks({ ticks: randomBetween(...MEW.every), pausable: true });
            if (randomBetween(1, MEW.oneIn) === 1) {
                crate.say('Mew!');
            }
        }
    } catch {
        // The crate left the world
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:gertrudes_cat',
    hooks: [
        { type: 'npc_interaction', npcs: CAT, options: 'pick-up', priority: -20, mayPass: true, walkTo: true, handler: pickUp },
        { type: 'npc_interaction', npcs: CAT, options: 'stroke', priority: -20, mayPass: true, walkTo: true, handler: stroke },
        { type: 'npc_interaction', npcs: CRATE, options: 'search', priority: -20, mayPass: true, walkTo: true, handler: searchCrate },
        { type: 'npc_init', npcs: CRATE, handler: ({ npc }: { npc: Npc }) => void mew(npc) },
    ],
};

export default plugin;
