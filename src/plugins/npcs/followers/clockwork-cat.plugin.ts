import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { schedule } from '@engine/world/task';
import { hasFollower, isTheirs, letFollow, savedFollower, takesUp } from './followers';

/**
 * The clockwork cat of a house's workshop, which needs no winding: let go, it follows, and is picked up again. Recorded once (OSRS 2598, t7779 to
 * t7785), sounds and movement.
 *
 * UNVERIFIED (GC-35): that it is there again after a logout and stays with whoever dies; what is said to one who has a follower already, to one who
 * reaches for another's and of a full pack, which are the kittens' lines. A film or recording of any of it would settle that part.
 */
const ITEM = 'rs:toy_cat';
const CAT = 'rs:clockwork_cat';
const PUT_DOWN = 'rs:sound/put_down';

const release: itemInteractionActionHandler = ({ player, itemSlot }) => {
    if (hasFollower(player)) {
        player.sendMessage('You already have a follower.');
        return;
    }
    player.inventory.remove(itemSlot);
    player.playSound(PUT_DOWN);
    // On their own tile, which it leaves as they do
    void letFollow(player, CAT, player.position.copy());
};

const pickUp: npcInteractionActionHandler = async ({ player, npc }) => {
    if (!isTheirs(player, npc)) {
        player.sendMessage("That isn't yours to take.");
        return;
    }
    if (!player.inventory.hasSpace()) {
        player.sendMessage("You don't have enough inventory space to pick up your cat.");
        return;
    }
    await takesUp(player, npc, ITEM);
};

const comesBack: playerInitActionHandler = ({ player }) => {
    if (savedFollower(player) === CAT) {
        void schedule(1).then(() => (player.hasLeft ? undefined : letFollow(player, CAT)));
    }
};

export default {
    pluginId: 'rs:clockwork_cat',
    hooks: [
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: ITEM, options: 'release', handler: release },
        { type: 'npc_interaction', npcs: CAT, options: 'pick-up', walkTo: true, handler: pickUp },
        { type: 'player_init', handler: comesBack },
    ],
} satisfies ContentPlugin;
