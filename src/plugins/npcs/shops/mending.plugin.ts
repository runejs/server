import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { AXE_TOOLS, PICKAXE_TOOLS, type Tool } from '@plugins/random-events/core/tools';

/**
 * Bob of Lumbridge mends broken axes and Nurmof of the Dwarven Mine broken pickaxes, "for a price of course" and "for a small fee"
 * (Jagex's article on random events, 2 November 2006). The price is what the cache has the broken thing worth: nothing for the
 * cheapest, up to 1,800 coins for a dragon axe. The words are Lost City 377's (bob.rs2, nurmof.rs2), which has some of Bob's from
 * a film (bdvD8uxlEAs) and the rest from OSRS.
 *
 * UNVERIFIED (MR-47): Nurmof's words, which Lost City made after Bob's, from a film that shows them only in part (43nVXcCOOCM); and
 * the line for a mending that costs nothing. A film of either would settle it.
 */
interface Mender {
    npc: string;
    tools: readonly Tool[];
    name: string;
    mends: string;
    /** After the price: Nurmof's line ends without a full stop, on Lost City's film. */
    stop: string;
}

const MENDERS: Mender[] = [
    { npc: 'rs:lumbridge_bob', tools: AXE_TOOLS, name: 'Bob', mends: 'axe', stop: '.' },
    { npc: 'rs:nurmof', tools: PICKAXE_TOOLS, name: 'Nurmof', mends: 'pickaxe', stop: '' },
];

const COINS = 'rs:coins';

const says = async (player: Player, npc: Npc, mood: (typeof Mood)[keyof typeof Mood], words: string): Promise<void> => {
    await dialogue([player, { npc, key: 'mender' }], [mender => [mood, words]]);
};

const mend =
    ({ tools, name, mends, stop }: Mender) =>
    async ({ player, npc, item }: ItemOnNpcAction): Promise<void> => {
        const tool = tools.find(({ broken }) => gameId(broken) === item.itemId);
        if (!tool) {
            await says(player, npc, Mood.neutral, "Sorry friend, but I can't do anything with that.");
            return;
        }
        const price = findItem(item.itemId)?.value ?? 0;
        const canPay = (): boolean => player.inventory.amount(gameId(COINS)) >= price;
        if (!canPay()) {
            await says(player, npc, Mood.sad, `I'll need ${price}gp to repair that.`);
            return;
        }
        let agreed = false;
        await dialogue(
            [player, { npc, key: 'mender' }],
            [
                mender => [
                    Mood.neutral,
                    `Quite badly damaged, but easy to repair. Would you like me to repair it for ${price > 0 ? `${price}gp` : 'free'}?`,
                ],
                options => ['Yes, please.', [execute(() => (agreed = true))], 'No, thank you.', []],
            ],
        );
        // Asked again: they may have put it away, or the coins, while he spoke
        const slot = player.inventory.findIndex(item.itemId);
        if (!agreed || slot === -1 || !canPay()) {
            return;
        }
        if (price > 0) {
            const purse = player.inventory.findIndex(gameId(COINS));
            const left = player.inventory.items[purse]!.amount - price;
            player.inventory.set(purse, left > 0 ? { itemId: gameId(COINS), amount: left } : null);
        }
        player.inventory.set(slot, { itemId: gameId(tool.whole), amount: 1 });
        player.sendMessage(price > 0 ? `${name} fixes your ${mends} for ${price}gp${stop}` : `${name} fixes your ${mends} for free!`);
    };

/** Whether the player has a pickaxe for Nurmof to mend, on them or in their hand: he offers it in his talk only then. */
export const hasBrokenPickaxe = (player: Player): boolean =>
    PICKAXE_TOOLS.some(({ broken }) => player.inventory.has(gameId(broken)) || player.equipment.has(gameId(broken)));

export default {
    pluginId: 'rs:mending',
    hooks: MENDERS.map(mender => ({ type: 'item_on_npc', npcs: mender.npc, walkTo: true, handler: mend(mender) })),
} as ContentPlugin;
