import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { itemSelectionDialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import * as data from '../../../../data/config/crafting.json';
import { makeInBatches } from './batch';

/**
 * Weaving at a loom (data/config/crafting.json's `weaving`, with its sources): strips of cloth, empty sacks and
 * baskets, as many as the player picks.
 */
const { weaving } = data;
type Woven = (typeof weaving.products)[number];

const held = (player: Player, key: string): number =>
    player.inventory.items.reduce((total, item) => total + (item?.itemId === gameId(key) ? item.amount : 0), 0);

const weave = async ({ player }: ObjectInteractionAction): Promise<void> => {
    let chosen: { itemId: number; amount: number };
    try {
        chosen = await itemSelectionDialogue(
            player,
            'MAKING',
            weaving.products.map(({ item }) => ({ itemId: gameId(item), itemName: findItem(gameId(item))?.name ?? item })),
        );
    } catch {
        return;
    }
    const woven = weaving.products.find(({ item }) => gameId(item) === chosen.itemId) as Woven;
    // UNVERIFIED (LO-3): too low a level or too few materials is silent, as no source has the lines
    const ready = (): boolean => player.skills.getLevel('crafting') >= woven.level && held(player, woven.material) >= woven.amount;
    await makeInBatches(player, chosen.amount, {
        firstPieceTicks: weaving.firstPieceTicks,
        ready,
        start: () => {
            player.playAnimation(weaving.animation);
            player.playSound(weaving.sound, 1, weaving.soundDelay);
        },
        make: () => {
            if (!ready()) {
                return false;
            }
            for (let taken = 0; taken < woven.amount; taken++) {
                player.removeFirstItem(gameId(woven.material));
            }
            player.giveItem(woven.item);
            player.skills.addExp('crafting', woven.xp);
            return true;
        },
    });
};

export default {
    pluginId: 'rs:loom',
    hooks: [{ type: 'object_interaction', objectIds: weaving.looms, options: ['weave'], walkTo: true, handler: weave }],
} as ContentPlugin;
