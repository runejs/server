import { type NpcInteractionActionHook, PASS, type npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { orderBarcrawlDrink } from './drinks';
import { type BarId, QUEST_ID, Stage, offersBarcrawl } from './stages';

/**
 * What the barkeepers share: a talk that ends in something done after the chat (a drink bought, the barcrawl's
 * drink ordered, a shop opened), and the beers and food they sell, as their 2004scape scripts do it.
 */

/** Something done once the conversation is over: what the chosen option led to. */
export type Then = (after: () => unknown) => ReturnType<typeof execute>;

/** Talks with a barkeeper (`barkeeper =>` in the tree), then does what the option chosen led to. */
export const pubTalk = async (player: Player, npc: Npc, tree: (then: Then) => DialogueTree): Promise<void> => {
    let after: (() => unknown) | null = null;
    const then: Then = next =>
        execute(() => {
            after = next;
        });
    const finished = await dialogue([player, { npc, key: 'barkeeper' }], tree(then));
    if (finished && after) {
        await (after as () => unknown)();
    }
};

/** A drink or a dish over the bar: its price, what the player is told on buying it, their line when short. */
export interface Sale {
    item: string;
    price: number;
    /** The game message on buying (2004scape's `mes`), or a box (`~mesbox`). */
    bought?: string;
    boughtBox?: string;
    short: [keyof typeof Mood, string];
    /** The player's line once they can pay (the Rusty Anchor's "Ok, here you go."). */
    paying?: [keyof typeof Mood, string];
    /** Foresters Arms: no room, no sale. */
    needsSpace?: boolean;
}

/** How long a bought item that did not fit the inventory lies at the player's feet for them. */
const DROPPED_TICKS = 300;

/** The sale, once the barkeeper has named the price: 2004scape's `inv_total(inv, coins) < price` check, then the trade. */
export const serve = async (player: Player, npc: Npc, sale: Sale): Promise<void> => {
    if (sale.needsSpace && !player.inventory.hasSpace()) {
        await dialogue([player], [player => [Mood.sad, "Oh dear. I don't seem to have enough space to carry it."]]);
        return;
    }
    if (coinsHeld(player) < sale.price) {
        const [mood, text] = sale.short;
        await dialogue([player], [player => [Mood[mood], text]]);
        return;
    }
    if (sale.paying) {
        const [mood, text] = sale.paying;
        if (!(await dialogue([player], [player => [Mood[mood], text]])) || coinsHeld(player) < sale.price) {
            return;
        }
    }
    payCoins(player, sale.price);
    if (!player.giveItem(sale.item)) {
        player.instance.spawnWorldItem({ itemId: gameId(sale.item), amount: 1 }, player.position.copy(), {
            owner: player,
            expires: DROPPED_TICKS,
        });
    }
    if (sale.bought) {
        player.sendMessage(sale.bought);
    }
    if (sale.boughtBox) {
        const box = sale.boughtBox;
        await dialogue([player, { npc, key: 'barkeeper' }], [text => box]);
    }
};

/** The menu entry for the barcrawl, offered only while this bar may still sign the card. */
export const barcrawlOption = (player: Player, npc: Npc, bar: BarId, label: string, then: Then): (string | DialogueTree)[] =>
    offersBarcrawl(player, bar) ? [label, [then(() => orderBarcrawlDrink(player, npc, bar))]] : [];

/**
 * A barkeeper whose talk another plugin answers without a hook point (no `walkTo`, no `mayPass`: the Blue Moon
 * Inn's): this quest's hook answers alone while the barcrawl is under way, gated on the quest's stage, as the
 * pipeline lets a quest-gated hook do, and gives the whole of the barkeeper's 2004scape talk with the barcrawl in it.
 */
export const underWayTalk = (npcs: string | string[], handler: npcInteractionActionHandler): NpcInteractionActionHook => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    questRequirement: { questId: QUEST_ID, stage: Stage.started },
    handler,
});

/**
 * A barkeeper whose other talk is not this quest's (Blurberry's cocktail bar): the barcrawl's drink first, for a
 * player it is offered to; anyone else is passed on to whatever else answers, or, with nothing behind, hears the
 * game's ordinary answer rather than silence.
 */
export const barcrawlFirst = (npcs: string | string[], bar: BarId): NpcInteractionActionHook => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    priority: 10,
    mayPass: true,
    handler: ({ player, npc, fallback }) => {
        if (offersBarcrawl(player, bar)) {
            return orderBarcrawlDrink(player, npc, bar);
        }
        if (fallback) {
            return PASS;
        }
        player.sendMessage(`${npc.name} is not interested in talking.`);
    },
});
