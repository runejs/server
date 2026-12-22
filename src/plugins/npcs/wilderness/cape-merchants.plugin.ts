import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { dialogue, execute, goto } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The ten merchants who sell team capes about the Wilderness, since 22 Feb 2005: five colours each, from the first
 * merchant's 1, 11, 21, 31 and 41 on. They share one talk, the OSRS wiki's Transcript:William (rev 14680603), Simon and
 * Neil. Trade is the shops plugin's.
 *
 * UNVERIFIED (MT-20): no source gives their faces, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;

const SHOPS: Record<string, string> = {
    'rs:william': 'rs:shop/wildernesscapeshop1',
    'rs:ian': 'rs:shop/wildernesscapeshop2',
    'rs:larry': 'rs:shop/wildernesscapeshop3',
    'rs:darren': 'rs:shop/wildernesscapeshop4',
    'rs:edward': 'rs:shop/wildernesscapeshop5',
    'rs:richard': 'rs:shop/wildernesscapeshop6',
    'rs:neil': 'rs:shop/wildernesscapeshop7',
    'rs:edmond:1785': 'rs:shop/wildernesscapeshop8',
    'rs:simon': 'rs:shop/wildernesscapeshop9',
    'rs:sam:1787': 'rs:shop/wildernesscapeshop10',
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    let trades = false;
    await dialogue(
        [player, { npc, key: 'merchant' }],
        [
            merchant => [face, `Hello there, are you interested in buying one of my special capes?`],
            (options, tag_CAPE_CHOICES) => [
                `What's so special about your capes?`,
                [
                    player => [face, `What's so special about your capes?`],
                    merchant => [
                        face,
                        `Ahh well they make it less likely that you'll accidently attack anyone wearing the same cape as you and easier to attack everyone else. They also make it easier to distinguish people who're wearing the same cape as you`,
                    ],
                    merchant => [
                        face,
                        `from everyone else. They're very useful when out in the wilderness with friends or anyone else you don't want to harm.`,
                    ],
                    merchant => [face, `So would you like to buy one?`],
                    goto('tag_CAPE_CHOICES'),
                ],
                `Yes please!`,
                [execute(() => (trades = true))],
                `No thanks.`,
                [player => [face, `No thanks.`]],
            ],
        ],
    );
    if (trades) {
        findShop(SHOPS[npc.key])?.open(player);
    }
};

export default {
    pluginId: 'rs:cape_merchants',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: Object.keys(SHOPS),
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
