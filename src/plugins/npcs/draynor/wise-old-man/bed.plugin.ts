import type { NpcDeathAction } from '@engine/action/pipe/npc-death.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Npc } from '@engine/world/actor/npc';
import { isPlayer } from '@engine/world/actor/util';
import { schedule } from '@engine/world/task';
import { callOffFight, endFightsWith } from '@plugins/combat/core/call-off';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { byItself } from '../../by-itself';
import { favourOf } from './favours';

/**
 * The bed upstairs in the Wise Old Man's house, and what is under it. Anybody may kick the bed; for one whom he has asked to rid him of it, the thing sets about the kicker. It is
 * gone two minutes after the kick, and comes at the next (the OSRS wiki, Thing under the bed). Its movements and sounds are its own by Jagex's names (wom_bed_*).
 *
 * UNVERIFIED (RT-11): that the bed of all becomes the thing, and not one for the kicker alone, as Jagex's names have it (wom_bed_inactive, wom_bed_active: one NPC that changes);
 * the tick between the kick and that, with which the jingle begins; and that "A Thing Under the Bed!" is jingle 201: by its title inside ("Scape Main", as only Swan Song's is besides), its
 * length and its place in the archive's alphabet, as nobody has recorded it; and that the kick is silent, though a kick in a fight has a sound (2565). A film of the fight would settle them.
 *
 * The bed stirs by itself, with nobody near and without a sound: every 10 to 29 ticks, 419 of 420 times (OSRS recordings 3202 and 3209).
 */
const BED = 'rs:bed';
const THING = 'rs:thing_under_the_bed';
const KICK = 423;
const STAYS = 200;
/** wom_bed_block */
const STIRS = 2168;
const STIRS_EVERY = [10, 29] as const;
const JINGLE = 'rs:thing_under_the_bed';

const becomesBed = async (npc: Npc): Promise<void> => {
    await schedule(STAYS);
    if (npc.exists && npc.key === THING && !isDying(npc)) {
        // Theirs with it, and its own, which would go on as a bed's
        endFightsWith(npc);
        const { target } = combatStateOf(npc);
        if (target && isPlayer(target)) {
            callOffFight(npc, target);
        }
        npc.changeType(BED);
    }
};

const kicks: npcInteractionActionHandler = async ({ player, npc }) => {
    player.playAnimation(KICK);
    const favour = favourOf(player);
    if (favour?.kind !== 'monster' || favour.isBeaten) {
        return;
    }
    await schedule(1);
    if (npc.exists && npc.key === BED) {
        npc.changeType(THING);
        turnOn(npc, player);
        player.music.jingle(JINGLE);
        void becomesBed(npc);
    }
};

const stirs = (npc: Npc): void => {
    if (npc.key === BED) {
        npc.playAnimation(STIRS);
    }
};

const isRidOf = ({ killer }: NpcDeathAction): void => {
    const favour = killer && isPlayer(killer) ? favourOf(killer) : undefined;
    if (favour?.kind === 'monster') {
        favour.isBeaten = true;
    }
};

export default {
    pluginId: 'rs:wise_old_mans_bed',
    hooks: [
        { type: 'npc_init', npcs: BED, handler: byItself(STIRS_EVERY, stirs) },
        { type: 'npc_interaction', npcs: BED, options: 'kick', walkTo: true, handler: kicks },
        { type: 'npc_death', npcs: THING, handler: isRidOf },
    ],
} satisfies ContentPlugin;
