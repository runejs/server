import { PASS } from '@engine/action/hook/action-hook';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { shopFor } from '@plugins/items/capes/skillcape-shops';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';
import { PARTS, cannonOf, mayUseCannons, partsOut, replaceLost } from './multicannon';

/**
 * Nulodion, the dwarves' cannon engineer south of Ice Mountain: he sells cannons, whole for 750,000 coins or by the part, and gives
 * another to one whose cannon was lost where it stood (Jagex's manual, article 2188, 2 November 2006). A film has the sale word for word
 * (TeQXQDaawO0, 24 July 2006, 1:20 to 1:58), and the OSRS wiki's transcript is the same there, so the rest is the transcript's, but for
 * "Oh dear, I'm only allowed", which RuneScape's has with Lost City 377 where Old School's has "Actually".
 *
 * UNVERIFIED (CB-55): the words of what the film does not show, and the faces, which are Lost City 377's. A film of 2005-07 of somebody
 * asking for a lost cannon would settle the first.
 */
const NULODION = 'rs:nulodion';
const SHOP = 'rs:shop/mcannonshop';
const PRICE = 750_000;
const SOLD_WITH_IT = ['rs:ammo_mould', 'rs:instruction_manual'];
const SOLD = [...PARTS, ...SOLD_WITH_IT];

const STILL_STANDS = [
    '',
    "Hmmm. I think you'll find the base still happily parked on the spot where you put it.",
    "Hmmm. I think you'll find the base and stand still happily parked on the spot where you put them.",
    "Hmmm. I think you'll find most of the cannon still happily parked on the spot where you put it.",
    "Hmmm. I think you'll find it's still happily parked on the spot where you put it.",
];

/** The places free once so many coins are paid: the whole stack may go with them. */
const placesFree = (player: Player): number => player.inventory.getOpenSlotCount() + (coinsHeld(player) === PRICE ? 1 : 0);

const whole = (player: Player): DialogueTree => {
    if (placesFree(player) < SOLD.length) {
        return [
            nulodion => [
                Mood.neutral,
                "Okay. There are four pieces to carry, plus the mould and instruction book, so you'll need to free up some space.",
            ],
        ];
    }
    if (coinsHeld(player) < PRICE) {
        return [nulodion => [Mood.neutral, "Okay, come back when you've got the 750,000 coins."]];
    }
    return [
        nulodion => [Mood.shifty, "Okay then, but keep it quiet... This thing's top secret!"],
        execute(() => {
            payCoins(player, PRICE);
            SOLD.forEach(item => player.giveItem(gameId(item)));
        }),
        text => 'You give the Cannon engineer 750,000 coins...',
        text => 'He gives you the four parts that make the cannon, plus an ammo mould and an instruction manual.',
        nulodion => [Mood.neutral, 'There you go, you be careful with that thing.'],
        player => [Mood.happy, 'Will do, take care mate.'],
        nulodion => [Mood.happy, 'Take care adventurer.'],
    ];
};

const lost = (player: Player): DialogueTree => {
    const standing = cannonOf(player);
    if (standing) {
        return [
            nulodion => [Mood.confused, STILL_STANDS[standing.parts]],
            player => [Mood.confused, "Oh, is it still there? I thought I'd lost it."],
            nulodion => [Mood.laugh, 'Ha ha ha, what a muddle-headed numpty you are!'],
            player => [Mood.angry, '...'],
        ];
    }
    const parts = partsOut(player);
    if (player.inventory.getOpenSlotCount() < parts) {
        return [
            nulodion => [Mood.neutral, "That's unfortunate! But don't worry, I can sort you out if you free up some inventory space..."],
        ];
    }
    const sorry: DialogueTree = [nulodion => [Mood.neutral, "That's unfortunate! But don't worry, I can sort you out..."]];
    if (parts === 0) {
        return [
            ...sorry,
            nulodion => [
                Mood.sad,
                "Oh dear, I'm only allowed to replace cannons that were stolen in action. I'm sorry, but you'll have to buy a new set.",
            ],
        ];
    }
    const given = parts === 1 ? 'a new cannon part' : parts < PARTS.length ? 'new cannon parts' : 'a new cannon';
    return [
        ...sorry,
        execute(() => replaceLost(player)),
        text => `The dwarf gives you ${given}.`,
        nulodion => [Mood.neutral, "Keep that quiet or I'll be in real trouble!"],
        player => [Mood.neutral, 'Thanks a lot.'],
    ];
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    if (!mayUseCannons(player)) {
        // The quest's own to answer, once there is one
        return PASS;
    }
    let wantsParts = false;
    const toTheShop = (answer: string): DialogueTree => [
        nulodion => [Mood.happy, answer],
        execute(() => {
            wantsParts = true;
        }),
    ];
    await dialogue(
        [player, { npc, key: 'nulodion' }],
        [
            player => [Mood.neutral, 'Hello.'],
            nulodion => [Mood.happy, "Hello traveller, how's things?"],
            player => [Mood.neutral, 'Not bad thanks, yourself?'],
            nulodion => [Mood.neutral, "I'm good, just working hard as usual..."],
            options => [
                'I was hoping you might sell me a cannon?',
                [
                    player => [Mood.neutral, 'I was hoping you might sell me a cannon.'],
                    nulodion => [Mood.confused, 'Hmmmmmm...'],
                    nulodion => [
                        Mood.neutral,
                        "I shouldn't really, but as you helped us so much, well, I could sort something out. I'll warn you though, they don't come cheap!",
                    ],
                    player => [Mood.quiz, 'How much?'],
                    nulodion => [
                        Mood.neutral,
                        "For the full setup, 750,000 coins. Or I can sell you the separate parts... but it'll cost extra!",
                    ],
                    player => [Mood.shock, "That's not cheap!"],
                    options => [
                        "Okay, I'll take a cannon please.",
                        [player => [Mood.neutral, "Okay, I'll take a cannon please."], ...whole(player)],
                        'Can I look at the separate parts please?',
                        [player => [Mood.quiz, 'Can I look at the separate parts please?'], ...toTheShop('Of course!')],
                        "Sorry, that's too much for me.",
                        [
                            player => [Mood.sad, "Sorry, that's too much for me."],
                            nulodion => [Mood.neutral, "Fair enough, it's too much for most of us."],
                        ],
                        'Have you any ammo or instructions to sell?',
                        [player => [Mood.quiz, 'Have you any ammo or instructions to sell?'], ...toTheShop('Of course!')],
                    ],
                ],
                'Well, take care of yourself then.',
                [player => [Mood.neutral, 'Well, take care of yourself then.'], nulodion => [Mood.neutral, 'Indeed I will adventurer.']],
                'I want to know more about the cannon.',
                [
                    player => [Mood.neutral, 'I want to know more about the cannon.'],
                    nulodion => [
                        Mood.neutral,
                        "There's only so much I can tell you, adventurer. We've been working on this little beauty for some time now.",
                    ],
                    player => [Mood.quiz, 'Is it effective?'],
                    nulodion => [
                        Mood.neutral,
                        "In short bursts it's very effective, the most destructive weapon to date. The cannon automatically targets monsters close by. You just have to make the ammo and let rip.",
                    ],
                ],
                "I've lost my cannon.",
                [player => [Mood.sad, "I've lost my cannon."], ...lost(player)],
            ],
        ],
    );
    if (wantsParts) {
        shopFor(player, SHOP)?.open(player);
    }
};

export default {
    pluginId: 'rs:nulodion',
    hooks: [
        // Behind the quest's own talk with him
        { type: 'npc_interaction', npcs: NULODION, options: 'talk-to', walkTo: true, priority: -20, mayPass: true, handler: talk },
    ],
} satisfies ContentPlugin;
