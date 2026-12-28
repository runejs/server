import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * The candle seller by the hole into the Lumbridge Swamp caves, since 14 Mar 2005: a lit candle for a thousand coins, and
 * how to make a lantern, which he then offers to explain at once. The words are the OSRS wiki's Transcript:Candle seller
 * (rev 14853336), the faces 2009scape's (community) but where recorded (OSRS 75 t11659).
 */
const PRICE = 1000;

const LANTERNS: DialogueTree = [
    player => [Mood.quiz, `How do you make lanterns?`],
    seller => [Mood.happy, `Out of glass. The more advanced lanterns have a metal component as well.`],
    seller => [
        Mood.happy,
        `Firstly you can make a simple candle lantern out of glass. It's just like a candle, but the flame isn't exposed, so it's safer.`,
    ],
    seller => [
        Mood.happy,
        `Then you can make an oil lamp, which is brighter but has an exposed flame. But if you make an iron frame for it you can turn it into an oil lantern.`,
    ],
    seller => [Mood.happy, `Finally there's the bullseye lantern. You'll need to make a frame out of steel and add a glass lens.`],
    seller => [
        Mood.happy,
        `Once you've made your lamp or lantern, you'll need to make lamp oil for it. The chemist near Rimmington has a machine for that.`,
    ],
    seller => [Mood.happy, `For any light source, you'll need a tinderbox to light it. Keep your tinderbox handy in case it goes out!`],
    seller => [Mood.happy, `But if all that's too complicated, you can buy a candle right here for 1000 gold!`],
];
const RATHER_DARKNESS: DialogueTree = [player => [Mood.shock, `No thanks, I'd rather curse the darkness.`]];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'seller' }];
    let buys = false;
    const buy = execute(() => (buys = true));
    const giveIn = [`All right, you win, I'll buy a candle.`, [player => [Mood.neutral, `All right, you win, I'll buy a candle.`], buy]];
    const lanterns: DialogueTree = [
        ...LANTERNS,
        execute(() => (player.savedMetadata.toldOfLanterns = true)),
        options => [...giveIn, `No thanks, I'd rather curse the darkness.`, RATHER_DARKNESS],
    ];
    await dialogue(participants, [
        seller => [Mood.neutral, `Do you want a lit candle for 1000 gold?`],
        options => [
            `Yes please.`,
            [player => [Mood.neutral, `Yes please.`], buy],
            `One thousand gold?!`,
            [
                player => [Mood.shock, `One thousand gold?!`],
                seller => [Mood.neutral, `Look, you're not going to be able to survive down that hole without a light source.`],
                seller => [
                    Mood.neutral,
                    `So you could go off to the candle shop to buy one more cheaply. You could even make your own lantern, which is a lot better.`,
                ],
                seller => [
                    Mood.happy,
                    `But I bet you want to find out what's down there right now, don't you? And you can pay me 1000 gold for the privilege!`,
                ],
                options => [...giveIn, `No way.`, [player => [Mood.angry, `No way.`]], `How do you make lanterns?`, lanterns],
            ],
            `No thanks, I'd rather curse the darkness.`,
            RATHER_DARKNESS,
            ...(player.savedMetadata.toldOfLanterns ? [`How do you make lanterns?`, lanterns] : []),
        ],
    ]);
    if (!buys) {
        return;
    }
    if (coinsHeld(player) < PRICE) {
        await dialogue(participants, [
            player => [Mood.neutral, `But I don't have that kind of money on me.`],
            seller => [Mood.neutral, `Well then, no candle for you!`],
        ]);
        return;
    }
    payCoins(player, PRICE);
    giveOrDrop(player, { itemId: gameId('rs:lit_candle'), amount: 1 });
    await dialogue(participants, [
        seller => [Mood.happy, `Here you go then.`],
        seller => [
            Mood.neutral,
            `I should warn you, though, it can be dangerous to take a naked flame down there. You'd be better off making a lantern.`,
        ],
        options => [
            `What's so dangerous about a naked flame?`,
            [player => [Mood.neutral, `What's so dangerous about a naked flame?`], seller => [Mood.neutral, `Heh heh... You'll find out.`]],
            `How do you make lanterns?`,
            [...LANTERNS, execute(() => (player.savedMetadata.toldOfLanterns = true))],
            `Thanks, bye.`,
            [player => [Mood.neutral, `Thanks, bye.`]],
        ],
    ]);
};

export default {
    pluginId: 'rs:candle_seller',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:candle_seller',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
