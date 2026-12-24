import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import * as herblore from '../../../../data/config/herblore.json';

/**
 * Zahur, the herbalist of Nardah, identifies a player's herbs for 200 coins each (Jagex's manual, article 1947, 2 November 2006),
 * whatever their Herblore, and teaches them nothing by it (the RuneScape wiki, February 2008). The question, her answer and that all
 * the herbs are done at once, each where it lies, are filmed (6L0PaadWp0w, 22 April 2014, at 2:58), when OSRS still had the words of
 * August 2007 and herbs were still identified, not cleaned; the faces are recorded (OSRS cap3159, cap333).
 *
 * UNVERIFIED (MF-93): that talking to her comes straight to the question, as the 435 has no other option on her and no source has
 * her greeting of that time; her two refusals, which are OSRS's of today, recorded, and say "clean" for "identify"; and that a purse
 * too small for all pays for the first few. A film of her from before September 2007 would settle them.
 */
const PRICE = 200;
/** What grows in the jungle is beyond her (OSRS): those five are named `rs:herb`, the others `rs:grimy_...`. */
const HERBS = new Map(
    herblore.identify.filter(({ herb }) => herb.startsWith('rs:grimy_')).map(row => [gameId(row.herb), gameId(row.identified)]),
);

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'zahur' }];
    const herbs = () =>
        player.inventory.items.flatMap((item, slot) =>
            item && HERBS.has(item.itemId) ? [{ slot, identified: HERBS.get(item.itemId)! }] : [],
        );
    if (herbs().length === 0) {
        await dialogue(participants, [zahur => [Mood.sad, `I didn't find anything that I could clean.`]]);
        return;
    }
    if (coinsHeld(player) < PRICE) {
        await dialogue(participants, [zahur => [Mood.neutral, `I'll want 200 coins to clean each herb.`]]);
        return;
    }
    let agreed = false;
    await dialogue(participants, [
        options => titled(`Identify all your herbs at 200 coins each?`, [`Yes`, [execute(() => (agreed = true))], `No`, []]),
    ]);
    if (!agreed) {
        return;
    }
    const paidFor = herbs().slice(0, Math.floor(coinsHeld(player) / PRICE));
    if (paidFor.length === 0) {
        return;
    }
    payCoins(player, paidFor.length * PRICE);
    paidFor.forEach(({ slot, identified }) => player.inventory.set(slot, { itemId: identified, amount: 1 }));
    await dialogue(participants, [zahur => [Mood.happy, `There, all done.`]]);
};

export default {
    pluginId: 'rs:zahur',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:zahur', options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talk }],
} satisfies ContentPlugin;
