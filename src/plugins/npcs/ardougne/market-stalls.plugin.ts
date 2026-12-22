import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { stallOwnerCatchesThief, stoleFromStallLately } from '@plugins/skills/thieving/stall-memory';

/**
 * The stall owners of Ardougne's market: the bakers, the fur trader, the gem merchant, the silver merchant and the spice
 * seller. Each greets and offers the stall's shop, by the plan's order:
 *
 * - The bakers (571): a 2007 capture (ardybakershop.gif, archived from runescape.salmoneus.net, which Lost City 377's
 *   baker.rs2 cites and matches): "Good day Monsieur. Would you like ze nice freshly baked bread?...", "Madame" to a
 *   woman (the script's); the OSRS transcript keeps it as its Historical dialogue. The shop opens at once.
 * - The fur trader: no transcript, so fur_trader.rs2.
 * - The gem merchant (Transcript rev 14292032 = gem_merchant.rs2): his line, then the shop.
 * - The silver merchant (rev 15174231, before Making History): the player's "Yes please." before the shop, which
 *   silver_merchant.rs2 does without (that line takes the neutral face: needs-source).
 * - The spice seller (rev 14785791 = spice_seller.rs2).
 *
 * The moods are the scripts'. A player the owner remembers robbing the stall (thieving's stall-memory, Lost City's
 * stolen_from_stall timers) gets the owner's alarm instead, stall_owner_alert_guards; the silver merchant's Talk-to
 * alone only says "You stole from me. Talk to me when you've considered your actions!" (silver_merchant.rs2).
 */
type MoodId = (typeof Mood)[keyof typeof Mood];

interface Stall {
    /** The owner's key in thieving's stall data (the bakers are all rs:baker there). */
    owner: string;
    /** What the owner says instead of calling the guards, if anything (the silver merchant's Talk-to). */
    scolds?: string;
    shop: string;
    greeting: (player: Player) => [MoodId, string];
    /** The choices, or none for an owner who opens the shop after the greeting. */
    choices?: { yes: string; yesSaid?: boolean; no: string };
}

const STALLS: Record<string, Stall> = {
    baker: {
        owner: 'rs:baker',
        shop: 'rs:shop/bakery',
        greeting: player => [
            Mood.happy,
            `Good day ${player.appearance.gender === 0 ? 'Monsieur' : 'Madame'}. Would you like ze nice freshly baked bread? Or perhaps a nice piece of cake?`,
        ],
        choices: { yes: `Let's see what you have.`, no: `No thank you.` },
    },
    fur: {
        owner: 'rs:fur_trader',
        shop: 'rs:shop/furshop',
        greeting: () => [Mood.happy, `Would you like to trade in fur?`],
        choices: { yes: `Yes please.`, no: `No thanks.` },
    },
    gem: {
        owner: 'rs:gem_merchant',
        shop: 'rs:shop/ardougnegemstall',
        greeting: () => [Mood.neutral, `Here, look at my lovely gems.`],
    },
    silver: {
        owner: 'rs:silver_merchant',
        scolds: `You stole from me. Talk to me when you've considered your actions!`,
        shop: 'rs:shop/silverstall',
        greeting: () => [Mood.happy, `Silver! Silver! Best prices for buying and selling in all Kandarin!`],
        choices: { yes: `Yes please.`, yesSaid: true, no: `No thank you.` },
    },
    spice: {
        owner: 'rs:spice_seller',
        shop: 'rs:shop/spicestall',
        greeting: () => [Mood.neutral, `Are you interested in buying or selling spice?`],
        choices: { yes: `Yes please.`, no: `No thanks.` },
    },
};

const talkFor =
    (stall: Stall): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        if (stall.scolds) {
            if (stoleFromStallLately(player, stall.owner)) {
                npc.say(stall.scolds);
                return;
            }
        } else if (await stallOwnerCatchesThief(player, npc, stall.owner)) {
            return;
        }
        let shop = !stall.choices;
        const tree: DialogueTree = [owner => stall.greeting(player)];
        if (stall.choices) {
            const { yes, yesSaid, no } = stall.choices;
            tree.push(options => [
                yes,
                // UNVERIFIED (MT-1): no source has a face for the silver merchant's customer here; it is neutral. A recording would settle it.
                [...(yesSaid ? [player => [Mood.neutral, yes]] : []), execute(() => (shop = true))],
                no,
                [player => [Mood.neutral, no]],
            ]);
        }
        const finished = await dialogue([player, { npc, key: 'owner' }], tree);
        if (shop && finished !== false) {
            findShop(stall.shop)?.open(player);
        }
    };

const hook = (npcs: string | string[], stall: Stall) => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    priority: -20,
    mayPass: true,
    walkTo: true,
    handler: talkFor(stall),
});

export default {
    pluginId: 'rs:ardougne_market_stalls',
    hooks: [
        hook(['rs:ardougne_baker:0', 'rs:ardougne_baker:1', 'rs:baker'], STALLS.baker),
        hook('rs:fur_trader', STALLS.fur),
        hook('rs:gem_merchant', STALLS.gem),
        hook('rs:silver_merchant', STALLS.silver),
        hook('rs:spice_seller', STALLS.spice),
    ],
};
