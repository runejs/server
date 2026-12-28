import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { rollDrops } from '@plugins/combat/npc-death.plugin';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';
import { Mood } from '@plugins/quests/mesanim';
import { isDone as hasFreedGodric } from '@plugins/quests/troll-stronghold/stages';
import { HERBLORE, Item, QUEST_ID, Stage, begins, hasOne, isDone, isUnderWay, notesOf, stageOf } from './stages';

/** What Sanfew says of goutweed (sanfew.rs2). He is Druidic Ritual's, whose file asks here. */

const JOURNEY = `Journey to the north into the land of the trolls, and find the secret of the herb the trolls call`;
const HIS_FRIEND = `My friend Eadgar lives in the area, and he may be able to help you. Bring some goutweed back and I will teach you something useful.`;

const LL_DO_IT = `I'll do it.`;
const NO_THANKS = `No thanks.`;
const ASKS_FOR_GOUTWEED = (player: Player): DialogueTree => [
    // The box breaks as on a picture of 2004 (runeweb.net, by Lost City's own note)
    sanfew => [Mood.happy, `Ah, you've come just in time. I need a certain herb\nfor the next part of the purification ritual...`],
    sanfew => [
        Mood.neutral,
        `It used to be quite common, but nowadays only the trolls know where to find it. They use it in their cooking, you see. It's a very prized ingredient.`,
    ],
    player => [Mood.neutral, `And what exactly do you want me to do?`],
    sanfew => [Mood.neutral, `${JOURNEY} 'goutweed'.`],
    sanfew => [Mood.neutral, HIS_FRIEND],
    options => [
        LL_DO_IT,
        [execute(() => begins(player)), player => [Mood.happy, LL_DO_IT], sanfew => [Mood.happy, `Thank you, adventurer!`]],
        NO_THANKS,
        [
            player => [Mood.neutral, NO_THANKS],
            sanfew => [Mood.sad, `Oh well. No doubt some other adventurer will eventually come who can help me.`],
        ],
    ],
];

/**
 * What he has for whoever asks for more work, or nothing where he has none for them yet (his own file has that line).
 *
 * Jagex's manual, 2 November 2006 (article 1846): Druidic Ritual, Troll Stronghold and 31 Herblore.
 */
export const workFor = (player: Player, ritualDone: boolean): DialogueTree | undefined => {
    if (stageOf(player) !== Stage.notStarted || !ritualDone || !hasFreedGodric(player)) {
        return undefined;
    }
    return player.skills.herblore.levelForExp < HERBLORE
        ? [sanfew => [Mood.sad, `I'm afraid you are not yet learned enough in the art of Herblore to be able to help me, adventurer...`]]
        : ASKS_FOR_GOUTWEED(player);
};

export const isAfterGoutweed = isUnderWay;
export const hasBroughtGoutweed = isDone;

/** Eadgar wants somebody's dirty clothes, and they have none yet. */
export const wantsClothes = (player: Player): boolean =>
    stageOf(player) === Stage.bringsThings && !notesOf(player).gaveRobe && !hasOne(player, Item.robe);
export const ASKS_FOR_CLOTHES: DialogueTree = [
    player => [Mood.neutral, `Eadgar says he needs some dirty clothes for his plan, and he said you might be able to help.`],
    sanfew => [Mood.confused, `Now why would he need that?`],
    player => [Mood.neutral, `It's a long story.`],
    // As on a picture of 2004 (runeweb.net, by Lost City's own note)
    sanfew => [
        Mood.neutral,
        `Never mind then... I think Tegid is doing his laundry\noutside. You could ask him if you can borrow one of\nhis dirty robes.`,
    ],
];

export const WHAT_WAS_IT = `What was I meant to be doing again?`;
export const TELLS_AGAIN: DialogueTree = [
    player => [Mood.neutral, WHAT_WAS_IT],
    sanfew => [Mood.angry, `I've told you already.`],
    sanfew => [Mood.neutral, `${JOURNEY} goutweed.`],
    sanfew => [Mood.neutral, HIS_FRIEND],
    player => [Mood.neutral, `I'll get on with it.`],
];

export const hasGoutweedForHim = (player: Player): boolean =>
    stageOf(player) === Stage.unlockedStoreroom && player.inventory.has(Item.goutweed);
/** On film word for word (kovUX7iTHIw, 31 March 2007 by its title, 2:53 to 2:58). */
export const THANKS_FOR_GOUTWEED: DialogueTree = [
    player => [Mood.happy, `I have some goutweed!`],
    sanfew => [
        Mood.happy,
        `Excellent! I will be able to complete the next part of the\nritual now. I will teach you a new spell and give you\nsome of my knowledge in Herblore as a token of thanks.`,
    ],
    sanfew => [
        Mood.neutral,
        `If you ever come across more goutweed, bring it to me; I don't need any more for the ritual, but it's still quite difficult for me to get. I'll exchange it for some other herbs.`,
    ],
];
/** He has his herb as the talk is over, however it is: whoever leaves the world in the middle of it has theirs still, and nothing is lost. */
export const takesGoutweed = (player: Player): void => {
    if (player.inWorld && hasGoutweedForHim(player) && takeOne(player, Item.goutweed)) {
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};

export const exchangeOption = (player: Player): string =>
    player.inventory.has(Item.goutweed) ? `I have some more goutweed for you.` : `Did you say you needed more goutweed?`;
/**
 * "Sanfew will swap any more goutweed for random unidentified herbs" (Jagex's manual, 1846): all that is carried, one for one.
 *
 * UNVERIFIED (CB-115): how often which herb. Lost City has the table monsters drop herbs by; a few films or a recording of exchanges would show it.
 */
const HERBS = [{ table: 'rs:herb_drop_table', frequency: 'always' }];
export const exchanges = (player: Player): DialogueTree => {
    if (!player.inventory.has(Item.goutweed)) {
        // Recorded (OSRS 3249 t2946)
        return [
            player => [Mood.quiz, `Did you say you needed more goutweed?`],
            sanfew => [
                Mood.neutral,
                `I don't need any more goutweed for the ritual, but it's still quite difficult for me to get. If you ever come across some, bring it to me; I'll exchange it for some other herbs.`,
            ],
        ];
    }
    return [
        execute(() => {
            while (takeOne(player, Item.goutweed)) {
                for (const { itemKey } of rollDrops(HERBS, player)) {
                    giveOrDrop(player, { itemId: gameId(itemKey!), amount: 1 });
                }
            }
        }),
        player => [Mood.happy, `I have some more goutweed for you.`],
        sanfew => [Mood.happy, `Ah, good. Here are some herbs in exchange.`],
    ];
};
