import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Ali the Leaflet Dropper, north of Al Kharid's mine (10 April 2006), and his flyer. OSRS capture 3172 has his greeting, his
 * menu, the flyer taken and read, and his shouts, all with their faces and ticks; the rest is the OSRS wiki's transcripts,
 * with the Duel Arena where OSRS now has the Emir's Arena.
 *
 * UNVERIFIED (OO-8): the faces of the lines the capture does not have, neutral here. A recording of them would settle it.
 */
const LEAFLET_DROPPER = 'rs:ali_the_leaflet_dropper';
const FLYER = 'rs:al_kharid_flyer';

const SHOUTS = [
    [`Ali's Discount Wares...`, `The finest store in the world!`],
    [`Dommik's crafting store...`, `The place for all your crafting needs.`],
    [`Ellis' Tannery...`, `The prices are better than the smell!`],
    [`Run your enemies through in style...`, `with a Scimitar from Zeke's Superior Scimitars!`],
    [`Visit Louie's Armoured Legs Bazaar...`, `Number one for clanky trousers!`],
    [`Visit Ranael's Super Skirt Store .. `, `for the most stylish protection money can buy!`],
    [`Keep west as you travel south ...`, `to avoid the killer scorpions!`],
    [`The world's finest market can be found to the south ...`, `in Al Kharid!`],
];
/** From one shout to the next, and to its second half. */
const SHOUT_EVERY = 17;
const SECOND_HALF_AFTER = 2;

const shout: npcInitActionHandler = async ({ npc }) => {
    const wait = (ticks: number) => npc.tickQueue.requestTicks({ ticks, pausable: true });
    try {
        while (npc.exists) {
            await wait(SHOUT_EVERY - SECOND_HALF_AFTER);
            const [first, second] = SHOUTS[randomBetween(0, SHOUTS.length - 1)];
            npc.say(first);
            await wait(SECOND_HALF_AFTER);
            npc.say(second);
        }
    } catch {
        // He has left the world
    }
};

/** A flyer, for whoever has none and room for one, in his words. */
const handOut = (player: Player): DialogueTree => {
    if (player.inventory.has(gameId(FLYER))) {
        return [
            ali => [Mood.neutral, `Are you trying to be funny or has age turned your brain to mush? Look at the flyer you already have!`],
        ];
    }
    if (!player.giveItem(gameId(FLYER))) {
        return [
            ali => [
                Mood.neutral,
                `I'd give you a flyer but it looks like your hands are full. Come back when you have space for my flyer.`,
            ],
        ];
    }
    return [
        ali => [Mood.bored, `Here! Take one and let me get back to work.`],
        ali => [
            Mood.quiz,
            `I still have hundreds of these flyers to hand out, I wonder if Ali would notice if I quietly dumped them somewhere?`,
        ],
    ];
};

const takeFlyer: npcInteractionActionHandler = ({ player, npc }) => void dialogue([player, { npc, key: 'ali' }], handOut(player));

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'ali' }];
    let wantsFlyer = false;
    await dialogue(participants, [
        ali => [Mood.neutral, `I don't have time to talk right now! Ali Morrisane is paying me to hand out these flyers.`],
        options => [
            `Who is Ali Morrisane?`,
            [
                player => [Mood.neutral, `Who is Ali Morrisane?`],
                ali => [Mood.neutral, `Ali Morrisane is the greatest merchant in the east!`],
                player => [Mood.neutral, `Were you paid to say that?`],
                ali => [Mood.neutral, `Of course I was! You can find him on the north edge of town.`],
            ],
            `What are the flyers for?`,
            [
                player => [Mood.neutral, `What are the flyers for?`],
                ali => [
                    Mood.neutral,
                    `Well, Ali Morrisane isn't too popular with the other traders in Al Kharid, mainly because he's from Pollnivneach and they feel he has no business trading in their town.`,
                ],
                ali => [Mood.neutral, `I think they're just sour because he's better at making money than them.`],
                ali => [Mood.neutral, `The flyer advertises the different shops you can find in Al Kharid.`],
                ali => [
                    Mood.neutral,
                    `It also entitles you to money off your next purchase in any of the shops listed on it. It's Ali's way of getting on the good side of the traders.`,
                ],
                player => {
                    wantsFlyer = true;
                    return [Mood.neutral, `Which shops?`];
                },
            ],
            `What is there to do round here, boy?`,
            [
                player => [Mood.neutral, `What is there to do round here, boy?`],
                ali => [Mood.neutral, `I'm very busy, so listen carefully! I shall say this only once.`],
                ali => [
                    Mood.neutral,
                    `Apart from a busy and wonderous market place in Al Kharid to the south, there is the Duel Arena to the south-east where you can challenge other players to a fight.`,
                ],
                ali => [Mood.neutral, `If you're here to make money, there is a mine to the south.`],
                ali => [
                    Mood.neutral,
                    `Watch out for scorpions though, they'll take a pop at you if you go too near them. To avoid them just follow the western fence as you travel south.`,
                ],
                ali => [
                    Mood.neutral,
                    `If you're in the mood for a little rest and relaxation, there are a couple of nice fishing spots south of the town.`,
                ],
                player => [Mood.neutral, `Thanks for the help!`],
            ],
        ],
    ]);
    if (wantsFlyer) {
        await dialogue(participants, handOut(player));
    }
};

const read: itemInteractionActionHandler = ({ player }) =>
    void dialogue(
        [player],
        [
            item => [
                FLYER,
                `<col=000080>Come to the Al Kharid Market place! High quality produce at low, low prices! Show this flyer to a merchant for money off your next purchase, courtesy of Ali Morrisane!</col>`,
            ],
            text => 'You notice that the money off voucher is out of date.',
        ],
    );

const giveBack: itemOnNpcActionHandler = ({ player, npc }) =>
    void dialogue(
        [player, { npc, key: 'ali' }],
        [
            player => [Mood.neutral, `I don't want this! It's out of date!`],
            ali => [Mood.neutral, `Then why would I want it? Keep moving, I have to hand all these flyers out before I get paid.`],
        ],
    );

/** The merchants it names, none of whom take it; the tanner has less to say. */
const MERCHANTS = ['rs:alkharid_dommik', 'rs:alkharid_louie', 'rs:alkharid_ranael', 'rs:zeke'];
const TANNER = 'rs:ellis';

const showMerchant: itemOnNpcActionHandler = ({ player, npc }) =>
    void dialogue(
        [player, { npc, key: 'merchant' }],
        [
            player => [Mood.neutral, `Hi! I have this money-off voucher!`],
            merchant => [Mood.neutral, `So I see! Unfortunately, it seems to have expired yesterday! Nevermind.`],
            player => [Mood.neutral, `But I only just got it!`],
            merchant => [Mood.neutral, `I'm sorry, there's nothing I can do. Goodbye.`],
        ],
    );
const showTanner: itemOnNpcActionHandler = ({ player, npc }) =>
    void dialogue([player, { npc, key: 'tanner' }], [tanner => [Mood.neutral, `Er... Thanks, but no thanks!`]]);

const plugin: ContentPlugin = {
    pluginId: 'rs:leaflet_dropper',
    hooks: [
        { type: 'npc_init', npcs: LEAFLET_DROPPER, handler: shout },
        { type: 'npc_interaction', npcs: LEAFLET_DROPPER, options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talk },
        { type: 'npc_interaction', npcs: LEAFLET_DROPPER, options: 'take-flyer', walkTo: true, handler: takeFlyer },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: FLYER, options: 'read', handler: read },
        { type: 'item_on_npc', npcs: LEAFLET_DROPPER, itemIds: FLYER, walkTo: true, handler: giveBack },
        { type: 'item_on_npc', npcs: MERCHANTS, itemIds: FLYER, walkTo: true, handler: showMerchant },
        { type: 'item_on_npc', npcs: TANNER, itemIds: FLYER, walkTo: true, handler: showTanner },
    ],
};

export default plugin;
