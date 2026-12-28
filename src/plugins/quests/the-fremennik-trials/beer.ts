import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { hurt } from '@plugins/skills/agility/obstacles';
import { coinsHeld, payCoins, takeItems } from '@plugins/travel/fare';

import { WEAK_KEG } from './manni';
import { isUnderWay, stateOf, trialOf, update } from './stages';

/**
 * What it takes to beat Manni: the council's workman at the bridge gives his souvenir for a beer (vt_council_workman.rs2), and the poison
 * salesman of Seers' Village has turned to beer without alcohol (poison_salesman.rs2).
 */
export const WORKMAN = 'rs:council_workman';
export const SALESMAN = 'rs:poison_salesman';

export const STRANGE_OBJECT = 'rs:strange_object';
export const LIT_OBJECT = 'rs:lit_strange_object';
const FARE = 250;

const BEERS = ['rs:beer', 'rs:beer:3803'];
const OTHER_BREWS = ['rs:wizards_mind_bomb', 'rs:asgarnian_ale', 'rs:dwarven_stout', 'rs:dragon_bitter', 'rs:grog', 'rs:moonlight_mead'];
const WINES = ['rs:jug_of_bad_wine', 'rs:wine', 'rs:half_full_wine_jug', 'rs:vodka', 'rs:whisky', 'rs:gin', 'rs:brandy'];
export const DRINKS = [...BEERS, ...OTHER_BREWS, ...WINES];

export const drinkOnWorkman: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const says = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'workman' }], tree);
    const drink = DRINKS.find(key => gameId(key) === item.itemId);
    if (!drink) {
        player.sendMessage(NOTHING_INTERESTING);
    } else if (BEERS.includes(drink)) {
        if (takeItems(player, item.itemId, 1)) {
            player.giveItem(STRANGE_OBJECT);
            await says([
                workman => [
                    Mood.neutral,
                    `Ta very much, like. That'll hit the spot nicely. Here, you can have this. I picked it up as a souvenir on me last hols.`,
                ],
                player => [Mood.quiz, `What is it?`],
                workman => [Mood.neutral, `I dunno rightly, but if you use a tinderbox on it, it don't half make a loud noise!`],
            ]);
        }
    } else if (OTHER_BREWS.includes(drink)) {
        await says([workman => [Mood.neutral, `No ta, not my brand of beer.`]]);
    } else {
        await says([workman => [Mood.neutral, `No ta, not a big wine fan, me.`]]);
    }
};

const sellsKeg = (player: Player): DialogueTree => [
    options => [
        `Yes`,
        [
            player => [Mood.happy, `Yes please!`],
            leadTo(() => {
                if (coinsHeld(player) < FARE) {
                    return [
                        salesman => [
                            Mood.neutral,
                            `Sorry pal, we do not offer credit for any purchases made of Peter Potter's patented party potion! Come back when you have the cash!`,
                        ],
                    ];
                }
                if (player.inventory.isFull()) {
                    return [salesman => [Mood.neutral, `Sorry pal, doesn't look like you have room on you to carry it.`]];
                }
                return [
                    execute(() => {
                        payCoins(player, FARE);
                        player.giveItem(WEAK_KEG);
                    }),
                ];
            }),
        ],
        `No`,
        [player => [Mood.neutral, `No, not really.`]],
    ],
];

const ofHisBeer = (player: Player): DialogueTree => {
    if (stateOf(player).knowsSalesman) {
        return [
            player => [Mood.quiz, `I understand you have some low alcohol beer for sale...?`],
            salesman => [
                Mood.neutral,
                `That I do, and sales are rocketing upwards as word of mouth spreads of it's clean taste and cool flavour! So... you want to buy some?`,
            ],
            leadTo(sellsKeg),
        ];
    }
    return [
        player => [Mood.neutral, `Hello.`],
        salesman => [Mood.neutral, `Howdy! You seem like someone with discerning taste! Howsabout you try my brand new range of alcohol?`],
        player => [Mood.quiz, `Didn't you used to sell poison?`],
        salesman => [
            Mood.neutral,
            `That I did, indeed! Peter Potter's Patented Multipurpose poison! A miracle of modern apothecarys! My exclusive concoction has been tested on...`,
        ],
        player => [Mood.quiz, `Uh, yeah, I've already heard the sales pitch.`],
        salesman => [Mood.sad, `Sorry stranger, old habits die hard I guess.`],
        player => [Mood.quiz, `So you don't sell poison any more?`],
        salesman => [
            Mood.neutral,
            `Well, I would, but I ran out of stock. Business wasn't helped with that stuff that happened up at the Sinclair Mansion much either, I'll be honest.`,
        ],
        salesman => [Mood.neutral, `So, being the man of enterprise that I am I decided to branch out a little bit!`],
        player => [Mood.quiz, `Into alcohol?`],
        salesman => [
            Mood.neutral,
            `Absolutely! The basic premise between alcohol and poison is pretty much the same, after all! The difference is that my alcohol has a unique property others do not!`,
        ],
        player => [Mood.quiz, `And what is that?`],
        text => `The salesman takes a deep breath.`,
        salesman => [
            Mood.happy,
            `Ever been too drunk to find your own home? Ever wished that you could party away all night long, and still wake up fresh as a daisy the next morning?`,
        ],
        salesman => [
            Mood.neutral,
            `Thanks to the miracles of modern magic we have come up with just the solution you need! Peter Potter's Patented Party Potions!`,
        ],
        salesman => [Mood.neutral, `It looks just like beer! It tastes just like beer! It smells just like beer! But... it's not beer!`],
        salesman => [
            Mood.neutral,
            `Our mages have mused for many moments to bring you this miracle of modern magic! It has all the great tastes you'd expect, but contains absolutely no alcohol!`,
        ],
        salesman => [
            Mood.neutral,
            `That's right! You can drink Peter Potters Patented Party Potion as much as you want, and suffer absolutely no ill effects whatsoever!`,
        ],
        salesman => [
            Mood.neutral,
            `The clean fresh taste you know you can trust, from the people who brought you; Peter Potters Patented multipurpose poison, Peter Potters peculiar paint packs`,
        ],
        salesman => [
            Mood.neutral,
            `and Peter Potters paralysing panic pins. Available now from all good stockists! Ask your local bartender now, and experience the taste revolution of the century!`,
        ],
        text => `He seems to have finished for the time being.`,
        player => [Mood.quiz, `So... when you say 'all good stockists'...`],
        salesman => [Mood.happy, `Yes?`],
        player => [Mood.quiz, `How many inns actually sell this stuff?`],
        salesman => [
            Mood.neutral,
            `Well... nobody has actually bought any yet. Everyone I try and sell it to always asks me what exactly the point of beer that has absolutely no effect on you is.`,
        ],
        player => [Mood.quiz, `So what is the point?`],
        salesman => [Mood.confused, `Well... Um... Er... Hmmm. You, er, don't get drunk.`],
        player => [Mood.neutral, `I see...`],
        salesman => [
            Mood.sad,
            `Aw man... You don't want any now do you? I've really tried to push this product, but I just don't think the world is ready for beer that doesn't get you drunk.`,
        ],
        salesman => [
            Mood.neutral,
            `I'm a man ahead of my time I tell you! It's not that my products are bad, it's that they're too good for the market!`,
        ],
        execute(() => update(player, { knowsSalesman: true })),
        ...(trialOf(player, 'manni')
            ? [
                  player => [Mood.neutral, `Actually, I would like some. How much do you want for it?`],
                  salesman => [Mood.shock, `Y-you would??? Um, okay! I knew I still had the old salesmans skills going on!`],
                  salesman => [Mood.neutral, `I'll sell you a keg of it for only 250 gold pieces! So what do you say?`],
                  leadTo(sellsKeg),
              ]
            : []),
    ];
};

/** Asked of by whoever is on the trials; of poison he speaks as ever. */
export const talkToSalesman: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'salesman' }],
        [
            options => [
                `Talk about the Murder Mystery Quest`,
                [salesman => [Mood.sad, `I'm afraid I'm all sold out of poison at the moment. People know a bargain when they see it!`]],
                `Talk about the Fremennik Trials`,
                [leadTo(ofHisBeer)],
            ],
        ],
    );
};

/**
 * UNVERIFIED (FT-4): 70 to 100 seconds, OSRS's transcript's; Lost City 289 has 140 to 200 ticks. A recording, or a film with the lighting and
 * the bang, would settle it. The harm is the same in both.
 */
const FUSE_BURNS = [117, 167] as const;
const HISSES = 'rs:sound/exploding_vial';
const HISS_HEARD = 5;
/** The fuse each player last lit: what goes off, goes off once, with all they have lit by then. */
const fuses = new WeakMap<Player, object>();

const goesOff = (player: Player): void => {
    const lit = takeItems(player, gameId(LIT_OBJECT), player.inventory.size);
    if (!lit) {
        return;
    }
    player.sendMessage('The strange object you lit earlier explodes in your inventory!');
    player.overhead('Ow!');
    for (let left = 1; left < lit; left++) {
        player.giveItem(STRANGE_OBJECT);
    }
    hurt(player, Math.max(2, Math.floor(player.skills.getLevel('hitpoints') / 25)));
};

export const lightsObject: itemOnItemActionHandler = ({ player }) => {
    if (player.removeFirstItem(STRANGE_OBJECT) === -1) {
        return;
    }
    player.sendMessage('You light the string of the strange object. It starts to hiss slightly.');
    player.giveItem(LIT_OBJECT);
    activeWorld.playLocationSound(player.position, player.instance.instanceId, HISSES, 1, HISS_HEARD, HISS_HEARD);
    if (fuses.has(player)) {
        return;
    }
    const fuse = {};
    fuses.set(player, fuse);
    void schedule(randomBetween(...FUSE_BURNS)).then(() => {
        fuses.delete(player);
        if (activeWorld.playerOnline(player)) {
            goesOff(player);
        }
    });
};

const inThePipe = async (player: Player, line: string): Promise<void> => {
    if (player.removeFirstItem(LIT_OBJECT) === -1) {
        return;
    }
    player.sendMessage(line);
    update(player, { crackerInPipe: true });
    await dialogue(
        [player],
        [
            player => [
                Mood.happy,
                `That is going to make a really loud bang when it goes off! It would be a perfect distraction to help me cheat in the drinking contest!`,
            ],
        ],
    );
};

export const objectOnPipe: itemOnObjectActionHandler = ({ player }) => inThePipe(player, 'You put the lit strange object into the pipe.');

const REACHES_DOWN = 827;
export const putsInPipe: objectInteractionActionHandler = async ({ player }) => {
    if (!player.inventory.has(LIT_OBJECT)) {
        await dialogue([player], [player => [Mood.confused, `I don't have anything I really want to put inside a smelly old drain pipe.`]]);
        return;
    }
    player.playAnimation(REACHES_DOWN);
    if (await waitsThere(player, 0)) {
        await inThePipe(player, 'You put the lit strange object into the pipe.');
    }
};
