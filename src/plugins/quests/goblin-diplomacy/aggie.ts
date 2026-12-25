import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, goto } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { skinPasteOption } from '@plugins/quests/prince-ali-rescue/disguise';
import { coinsHeld, payCoins, takeItems } from '@plugins/travel/fare';
import { BLUE_DYE, RED_DYE, YELLOW_DYE } from './dyes';

/**
 * Aggie the witch in Draynor, who makes the dyes: 2004scape's aggie.rs2, whose script 2009scape's AggieDialogue cuts
 * down (no way out of the dye menu, no choice before she makes one). Her dye-making is as OSRS recordings 90 and 549 have it
 * (stirTheCauldron).
 *
 * Only her dyes and small talk are here. Prince Ali Rescue's skin paste is that quest's: 2004scape offers
 * "Could you think of a way to make skin paste?" first in her menu while %princequest is between
 * ^prince_spoken_osman and ^prince_saved, and `topics` puts that quest's option there.
 */

const CAULDRON = new Position(3085, 3258, 0);
/** Where she stirs it from, whichever is nearest: the three tiles recorded. */
const BY_THE_CAULDRON = [new Position(3086, 3259, 0), new Position(3086, 3258, 0), new Position(3085, 3259, 0)];
/** aggie_dye_making, in the 435 cache. */
const DYE_MAKING = 4352;
/** Longer than she needs from anywhere in her house. */
const WALK_TICKS = 8;
const HUMAN_PICKPOCKET = 881;
const PICK_SOUND = 'rs:sound/pick';
const DYE_PRICE = 5;

interface Dye {
    colour: string;
    key: string;
    ingredient: string;
    needed: number;
    /** As the ingredients are called when they are short, and when they are handed over. */
    short: string;
    handed: string;
    recipe: string;
    /** Where she says to find them. */
    found: string;
}

const DYES: Dye[] = [
    {
        colour: 'red',
        key: RED_DYE,
        ingredient: 'rs:redberries',
        needed: 3,
        short: 'berries',
        handed: 'berries',
        recipe: `3 lots of redberries and 5 coins to you.`,
        found: `I pick mine from the woods south of Varrock. The food shop in Port Sarim sometimes has some as well.`,
    },
    {
        colour: 'yellow',
        key: YELLOW_DYE,
        ingredient: 'rs:onion',
        needed: 2,
        short: 'onions',
        handed: 'onions',
        recipe: `Yellow is a strange colour to get, comes from onion skins. I need 2 onions and 5 coins to make yellow dye.`,
        found: `There are some onions growing on a farm to the East of here, next to the sheep field.`,
    },
    {
        colour: 'blue',
        key: BLUE_DYE,
        ingredient: 'rs:woad_leaf',
        needed: 2,
        short: 'woad leaves',
        handed: 'woad leaves',
        recipe: `2 woad leaves and 5 coins to you.`,
        found: `Woad leaves are fairly hard to find. My other customers tell me the chief gardener in Falador grows them.`,
    },
];

const OTHER_COLOURS = `What other colours can you make?`;

/** The ingredient as the player asks after it. */
const gathered = (dye: Dye): string => (dye.colour === 'red' ? 'redberries' : dye.short);

/**
 * She goes up to her cauldron as the box opens, and stirs it: at once if she stands by it, else the tick after she is there
 * (OSRS recordings 90, t5341 to 5342, and 549, t3355 to 3357 and t3360).
 */
const stirTheCauldron = async (npc: Npc): Promise<void> => {
    const places = [...BY_THE_CAULDRON].sort((a, b) => npc.position.distanceBetween(a) - npc.position.distanceBetween(b));
    const isThere = (): boolean => places.some(place => npc.position.equals(place));
    if (!isThere()) {
        npc.haltRandomMovement();
        npc.face(null);
        npc.walkingQueue.clear();
        npc.pathfinding.walkTo(places[0], { pathingSearchRadius: WALK_TICKS });
        try {
            let inTheWay = false;
            for (let tick = 0; tick < WALK_TICKS && !isThere(); tick++) {
                const from = npc.position.copy();
                await npc.tickQueue.requestTicks({ ticks: 1 });
                // Somebody stands where she would step, as whoever asked her may: she goes round them, to whichever side is free
                inTheWay ||= npc.position.equals(from);
                const step = places.map(place => npc.pathfinding.naiveStep(npc.position, place)).find(step => step !== null);
                if (inTheWay && !isThere() && step) {
                    npc.walkingQueue.clear();
                    npc.walkingQueue.valid = true;
                    npc.walkingQueue.add(step.x, step.y);
                }
            }
            await npc.tickQueue.requestTicks({ ticks: 1 });
        } catch {
            // She has left the world
            return;
        } finally {
            npc.resumeWandering();
        }
    }
    // Somebody may stand on all her ways to it: its corner will do, and from further off there is nothing to stir
    if (npc.position.withinInteractionDistance(CAULDRON, 1)) {
        npc.face(CAULDRON, false);
        npc.playAnimation(DYE_MAKING);
    }
};

/** 2004scape's @aggie_red_dye and the like: the ingredients and the coins are checked first, then she makes it. */
const makes = (player: Player, npc: Npc, dye: Dye): DialogueTree => {
    if (player.inventory.amount(gameId(dye.ingredient)) < dye.needed) {
        return [text => `You don't have enough ${dye.short} to make the ${dye.colour} dye!`];
    }
    if (coinsHeld(player) < DYE_PRICE) {
        return [text => `You don't have enough coins to pay for the dye!`];
    }
    return [
        // UNVERIFIED (CQ-101): other than the choice: gfWdQJH2Pmc (15 January 2008), 2:28, of the yellow; Lost City 377 has the choice's words
        player => [Mood.neutral, `Ok make me some ${dye.colour} dye please.`],
        execute(() => {
            payCoins(player, DYE_PRICE);
            takeItems(player, gameId(dye.ingredient), dye.needed);
            // Woad leaves stack, so what she takes may leave no room
            giveOrDrop(player, { itemId: gameId(dye.key), amount: 1 });
            void stirTheCauldron(npc);
        }),
        item => [
            dye.key,
            // On film: a video of 7 October 2006 (CZ0g7pr1-9g, 1:30); Lost City 377 has "takes a red bottle from nowhere"
            `You hand the ${dye.handed} and payment to Aggie. Aggie produces a ${dye.colour} bottle and hands it to you.`,
        ],
    ];
};

/** Asked for another colour, she lists them again. */
const otherColours: DialogueTree = [
    player => [Mood.quiz, OTHER_COLOURS],
    aggie => [Mood.quiz, `Red, yellow and blue. Which one would you like?`],
    goto('tag_DYE_MENU'),
];

/**
 * What each dye takes, and what to do about it.
 */
// UNVERIFIED (CQ-32): the last two answers to a recipe are in a video of 7 October 2006 (CZ0g7pr1-9g, 1:25), which chooses
// neither; what follows them is OSRS's transcript. Lost City 377 has only the first three.
const dyeMenu = (player: Player, npc: Npc): DialogueTree => [
    (options, tag_DYE_MENU) => [
        ...DYES.flatMap(dye => [
            `What do you need to make ${dye.colour} dye?`,
            [
                player => [Mood.quiz, `What do you need to make ${dye.colour} dye?`],
                aggie => [Mood.neutral, dye.recipe],
                options => [
                    `Okay, make me some ${dye.colour} dye please.`,
                    makes(player, npc, dye),
                    `I don't think I have all the ingredients yet.`,
                    [
                        player => [Mood.confused, `I don't think I have all the ingredients yet.`],
                        aggie => [Mood.neutral, `You know what you need to get now, come back when you have them. Goodbye for now.`],
                    ],
                    `I can do without dye at that price.`,
                    [
                        player => [Mood.angry, `I can do without dye at that price.`],
                        aggie => [
                            Mood.neutral,
                            `That's your choice, but I would think you have killed for less. I can see it in your eyes.`,
                        ],
                    ],
                    `Where do I get ${gathered(dye)}?`,
                    [
                        player => [Mood.quiz, `Where do I get ${gathered(dye)}?`],
                        aggie => [Mood.neutral, dye.found],
                        options => [
                            OTHER_COLOURS,
                            otherColours,
                            `Thanks`,
                            [player => [Mood.happy, `Thanks.`], aggie => [Mood.happy, `You're welcome!`]],
                        ],
                    ],
                    OTHER_COLOURS,
                    otherColours,
                ],
            ],
        ]),
        `No thanks, I am happy the colour I am.`,
        [
            player => [Mood.neutral, `No thanks, I am happy the colour I am.`],
            aggie => [Mood.neutral, `You are easily pleased with yourself then. When you need dyes, come to me.`],
        ],
    ],
];

/** 2004scape's @aggie_fine: coins from a player with more than 20, else a pot of flour, else a warning. */
const fine = (player: Player, npc: Npc): DialogueTree => {
    const coins = coinsHeld(player);
    const waves = execute(() => {
        npc.playAnimation(HUMAN_PICKPOCKET);
        player.playSound(PICK_SOUND);
    });
    if (coins >= 21) {
        const amount = coins >= 101 ? 20 : 5;
        return [
            aggie => [Mood.angry, `Oh, you like to call a witch names do you?`],
            execute(() => payCoins(player, amount)),
            waves,
            item => ['rs:coins', `Aggie waves her hands about, and you seem to be ${amount} coins poorer.`],
            aggie => [Mood.neutral, `That's a fine for insulting a witch. You should learn some respect.`],
        ];
    }
    if (player.inventory.has('rs:pot_of_flour')) {
        return [
            aggie => [Mood.angry, `Oh, you like to call a witch names do you?`],
            execute(() => player.removeFirstItem('rs:pot_of_flour')),
            waves,
            item => ['rs:pot_of_flour', `Aggie waves her hands near you, and you seem to have lost some flour.`],
            aggie => [Mood.neutral, `Thank you for your kind present of flour. I am sure you never meant to insult me.`],
        ];
    }
    return [aggie => [Mood.angry, `You should be careful about insulting a witch. You never know what shape you could wake up in.`]];
};

/** Her menu. Prince Ali Rescue's skin paste goes first, for a player part-way through it (see above). */
const topics = (player: Player, npc: Npc): DialogueTree => [
    options => [
        ...skinPasteOption(player),
        `What could you make for me?`,
        [
            player => [Mood.quiz, `What could you make for me?`],
            // On film: CZ0g7pr1-9g, 7 October 2006, 1:13
            aggie => [
                Mood.neutral,
                `I mostly just make what I find pretty. I sometimes make dye for the women's clothes to brighten the place up. I can make red, yellow and blue dyes. If you'd like some, just bring me the appropriate ingredients.`,
            ],
            ...dyeMenu(player, npc),
        ],
        `Cool, do you turn people into frogs?`,
        [
            player => [Mood.happy, `Cool, do you turn people into frogs?`],
            aggie => [
                Mood.neutral,
                `Oh, not for years, but if you meet a talking chicken, you have probably met the professor in the manor north of here. A few years ago it was flying fish. That machine is a menace.`,
            ],
        ],
        `You mad old witch, you can't help me.`,
        [player => [Mood.angry, `You mad old witch, you can't help me.`], ...fine(player, npc)],
        `Can you make dyes for me please?`,
        [
            player => [Mood.quiz, `Can you make dyes for me please?`],
            aggie => [Mood.quiz, `What sort of dye would you like? Red, yellow or blue?`],
            ...dyeMenu(player, npc),
        ],
    ],
];

export const talkToAggie: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'aggie' }], [aggie => [Mood.happy, `What can I help you with?`], ...topics(player, npc)]);
};

/** 2004scape's opnpcu: onions, redberries or woad leaves handed to her are made into that dye straight away. */
export const ingredientOnAggie: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const dye = DYES.find(each => gameId(each.ingredient) === item.itemId);
    if (dye) {
        await dialogue([player, { npc, key: 'aggie' }], makes(player, npc, dye));
    }
};

export const AGGIE_INGREDIENTS = DYES.map(dye => dye.ingredient);
