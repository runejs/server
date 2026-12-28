import type { NpcDeathAction } from '@engine/action/pipe/npc-death.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Npc } from '@engine/world/actor/npc';
import { isPlayer } from '@engine/world/actor/util';
import { schedule } from '@engine/world/task';
import { endFightsWith } from '@plugins/combat/core/call-off';
import { isDying } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { favourOf } from './favours';

/**
 * The bed upstairs in the Wise Old Man's house, and what is under it. Anybody may kick the bed; for one whom he has asked to rid him of it, the thing sets about the kicker. It is
 * gone two minutes after the kick, and comes at the next (the OSRS wiki, Thing under the bed). Its movements and sounds are its own by Jagex's names (wom_bed_*).
 *
 * UNVERIFIED (RT-11): that the bed of all becomes the thing, and not one for the kicker alone, as Jagex's names have it (wom_bed_inactive, wom_bed_active: one NPC that changes);
 * the tick between the kick and that; and its jingle, "A Thing Under the Bed!", which is not played, as its number in our cache is not known. A film of the fight would settle them.
 */
const BED = 'rs:bed';
const THING = 'rs:thing_under_the_bed';
const KICK = 423;
const STAYS = 200;

const becomesBed = async (npc: Npc): Promise<void> => {
    await schedule(STAYS);
    if (npc.exists && npc.key === THING && !isDying(npc)) {
        endFightsWith(npc);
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
        void becomesBed(npc);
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
        { type: 'npc_interaction', npcs: BED, options: 'kick', walkTo: true, handler: kicks },
        { type: 'npc_death', npcs: THING, handler: isRidOf },
    ],
} satisfies ContentPlugin;
