import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { openBankInterface } from '@plugins/objects/bank/bank.plugin';

/**
 * The Mage Arena cave's banker and rune seller, with 2004scape's lines (`gundai.rs2`, `lundail.rs2`) and Lundail's
 * stock from its `mage_arena.inv`.
 *
 * UNVERIFIED (RT-1): "rune stones", where the script has "runes": both games' transcripts, so of August 2007 or before.
 */
const SHOP = 'rs:lundails_arena_side_rune_shop';

const openBank = (player: Player): void => openBankInterface({ player } as Parameters<typeof openBankInterface>[0]);
const openShop = (player: Player): void => findShop(SHOP)?.open(player);

const talkToGundai: npcInteractionActionHandler = async ({ player, npc }) => {
    // The bank opens once the conversation is over, as 2004scape's jump to @openbank leaves it
    let toTheBank = false;
    await dialogue(
        [player, { npc, key: 'gundai' }],
        [
            player => [Emote.WONDERING, 'Hello, what are you doing out here?'],
            gundai => [Emote.HAPPY, "I'm a banker, the only one around these dangerous parts."],
            options => [
                "Cool, I'd like to access my bank account please.",
                [execute(() => (toTheBank = true))],
                'Well, now I know.',
                [player => [Emote.GENERIC, 'Well, now I know.'], gundai => [Emote.GENERIC, 'Knowledge is power my friend.']],
            ],
        ],
    );
    if (toTheBank) {
        openBank(player);
    }
};

const talkToLundail: npcInteractionActionHandler = ({ player, npc }) => {
    const title = player.appearance.gender === 1 ? 'Miss' : 'Sir';
    void dialogue(
        [player, { npc, key: 'lundail' }],
        [
            lundail => [Emote.HAPPY, `Hello ${title}.`],
            lundail => [Emote.GENERIC, 'How can I help you, brave adventurer?'],
            options => [
                'What are you selling?',
                [
                    player => [Emote.WONDERING, 'What are you selling?'],
                    lundail => [
                        Emote.GENERIC,
                        "I sell rune stones. I've got some good stuff, some really powerful little rocks. Take a look.",
                    ],
                    execute(() => openShop(player)),
                ],
                "What's that big old building above us?",
                [
                    player => [Emote.WONDERING, "What's that big old building above us?"],
                    lundail => [
                        Emote.HAPPY,
                        'That, my friend, is the mage battle arena. Top mages come from all over RuneScape to compete in the arena.',
                    ],
                    player => [Emote.GENERIC, 'Wow.'],
                    lundail => [Emote.WONDERING, 'Few return, most get fried, hence the smell.'],
                    player => [Emote.WONDERING, 'Hmmm.. I did notice.'],
                ],
            ],
        ],
    );
};

export default {
    pluginId: 'rs:mage_arena_cave_npcs',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:gundai',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToGundai,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:lundail',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToLundail,
        },
        { type: 'npc_interaction', npcs: 'rs:lundail', options: 'trade', walkTo: true, handler: ({ player }) => openShop(player) },
    ],
};
