import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import type { DropRule } from '@plugins/items/item-rules';
import { takeOne } from '@plugins/items/take-one';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { Mood } from '@plugins/quests/mesanim';
import { Item, PARROT, Stage, comesTo, hasOne, notes, notesOf, stageOf } from './stages';

/** Parroty Pete's birds: got drunk, caught, taught under the trolls' rack, and fetched back. eadgar_zoo_keeper_aviary.rs2, quest_eadgar.rs2. */
export const PETE = 'rs:parroty_pete';
export const PINEAPPLE = 'rs:pineapple_chunks';
/** Vodka works: "definitely", the RuneScape wiki, 7 September 2007; and tip.it, 29 July 2006. */
export const VODKA = 'rs:vodka';

/** What he tells of the vodka and of the pineapple is remembered, whoever asks: only so do they think of putting the one on the other. */
export const talkToPete: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'pete' }],
        [
            pete => [Mood.happy, `Good day, good day. Come to admire the new parrot aviary have we?`],
            options => [
                `It's very nice.`,
                [player => [Mood.happy, `It's very nice.`], pete => [Mood.happy, `Isn't it just?`]],
                `When did you add it?`,
                [
                    player => [Mood.quiz, `When did you add it?`],
                    execute(() => notes(player, { heardOfVodka: true })),
                    pete => [
                        Mood.sad,
                        `Just recently. It would have been sooner, but some wretch thought it would be amusing to replace their drinking water with vodka. The vet had to nurse them back to health for weeks!`,
                    ],
                ],
                `What do you feed them?`,
                [
                    player => [Mood.quiz, `What do you feed them?`],
                    execute(() => notes(player, { heardOfPineapple: true })),
                    pete => [
                        Mood.happy,
                        `Well, fruit and grain mostly. I try to give them a balanced diet, but their favourite treat is pineapple chunks.`,
                    ],
                ],
            ],
        ],
    );
};

const WHY = 'Why would you want to do that?';
const ENOUGH = "You don't need to make any more.";
/**
 * UNVERIFIED (CB-115): the sound 1497, `dunk` by Jagex's name and made for this quest, is likely this; no script plays it and none of 681
 * recordings has it, so it is not heard here. Neither are `parrot1` and `parrot2` (1496, 1498) with the birds. A film with sound settles it.
 */
export const soaksPineapple: itemOnItemActionHandler = ({ player }) => {
    const { heardOfVodka, heardOfPineapple } = notesOf(player);
    if (stageOf(player) > Stage.needsParrot || hasOne(player, Item.parrot)) {
        player.sendMessage(ENOUGH);
        return;
    }
    if (!heardOfVodka || !heardOfPineapple) {
        // Lost City says nothing to who has heard of the vodka alone: they would not know what is wanting
        player.sendMessage(WHY);
        return;
    }
    if (player.inventory.has(PINEAPPLE) && takeOne(player, VODKA)) {
        takeOne(player, PINEAPPLE);
        giveOrDrop(player, { itemId: gameId(Item.alcoChunks), amount: 1 });
    }
};

const PETE_IS_NEAR = 14;
const PETE_ASKS: DialogueTree = [
    pete => [Mood.angry, `Hey! What are you doing with that parrot?`],
    player => [Mood.shifty, `Nothing.`],
    pete => [Mood.scared, `It looks drunk! You should NEVER feed alcohol to a parrot!`],
    player => [Mood.happy, `Well, good thing I found it! I'll just take it to the vet for you, shall I?`],
    pete => [Mood.happy, `Oh, thank you! We're ever so busy here at the Zoo.`],
];

const catchesParrot = async (player: Player): Promise<void> => {
    if (hasOne(player, Item.parrot)) {
        player.sendMessage("You've already caught one.");
        return;
    }
    // From the plan on a lost one has flown to Eadgar, and it is he who gives it back
    if (stageOf(player) >= Stage.knowsThePlan) {
        await dialogue(
            [player],
            [player => [Mood.confused, `The parrott flew off, I wonder where it went? Silly thing prefered Eadgar to me!`]],
        );
        player.sendMessage('The parrott flew off, you need to find it again.');
        return;
    }
    if (!takeOne(player, Item.alcoChunks)) {
        return;
    }
    // In the chunks' place, before a word is said: whoever walks off has it
    giveOrDrop(player, { itemId: gameId(Item.parrot), amount: 1 });
    const pete = npcNear(player, PETE, PETE_IS_NEAR);
    // Beside whom it is heard: whoever stands about, as its head is its own
    await dialogue(
        [player, { npc: pete ?? PETE, key: 'pete' }, { npc: PETE, ...PARROT }],
        [
            text => `You manage to attract a parrot and catch it.`,
            player => [Mood.happy, `Hah! Got you now!`],
            parrot => [Mood.parrot, `Sqwaawk...*hic*`],
            ...(pete ? PETE_ASKS : []),
        ],
    );
};

export const usesOnHatch: itemOnObjectActionHandler = async ({ player, item }) => {
    switch (findItem(item.itemId)?.key) {
        case Item.alcoChunks:
            await catchesParrot(player);
            return;
        case PINEAPPLE:
            if (takeOne(player, PINEAPPLE)) {
                await dialogue(
                    [player],
                    [
                        text => `You manage to attract a parrot, but it flies away when you try to catch it.`,
                        player => [Mood.neutral, `I need some way to slow it down...`],
                    ],
                );
            }
            return;
        default:
            await dialogue([player], [player => [Mood.neutral, `They won't drink it straight from the bottle...`]]);
    }
};

const SAYS_STILL = [`Polly wanna cracker!`, `Pieces of eight! Pieces of eight!`, `Who's a pretty boy then?`];
const NOTHING_THERE: DialogueTree = [text => `You look under the rack but find nothing.`];

export const searchesRack: objectInteractionActionHandler = async ({ player }) => {
    const stage = stageOf(player);
    if (stage >= Stage.hidParrot && stage <= Stage.needsPotion) {
        const still = SAYS_STILL[randomBetween(0, SAYS_STILL.length - 1)];
        await dialogue(
            [player, { npc: PETE, ...PARROT }],
            [parrot => [Mood.parrot, still], player => [Mood.neutral, `I don't think it's done yet.`]],
        );
        return;
    }
    if (stage !== Stage.needsParrotBack) {
        await dialogue([player], NOTHING_THERE);
        return;
    }
    // Taken as it is found: what is said after is the bird's
    comesTo(player, Stage.hasParrotBack);
    giveOrDrop(player, { itemId: gameId(Item.parrot), amount: 1 });
    await dialogue(
        [player, { npc: PETE, ...PARROT }],
        [
            text => `You look under the rack and find the drunk parrot.`,
            // As on a picture of 2004 (runeweb.net, by Lost City's own note)
            parrot => [
                Mood.parrot,
                `Ah, hello Sir. Could you please free me?\nI seem to have ... OW! What are you doing?\nThat's my spleen!`,
            ],
            player => [Mood.happy, `I think it's probably heard enough.`],
        ],
    );
};

export const hidesParrot: itemOnObjectActionHandler = ({ player }) => {
    if (stageOf(player) !== Stage.knowsThePlan) {
        player.sendMessage(WHY);
        return;
    }
    if (takeOne(player, Item.parrot)) {
        comesTo(player, Stage.hidParrot);
        player.sendMessage('You hide the parrot under the torture rack.');
    }
};

/** Let go of, it is gone: Eadgar has it, or there are more where it came from. */
export const parrotFlies: DropRule = (player, item, slot) => {
    if (item.itemId !== gameId(Item.parrot)) {
        return false;
    }
    player.inventory.remove(slot);
    player.sendMessage('You release the parrot, and it flies away.');
    return true;
};
