import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';
import { Mood } from '@plugins/quests/mesanim';
import { FAKE_MAN, Item, Stage, comesTo, isDone, stageOf } from './stages';

/** Burntmeat, the trolls' chief cook: eadgar_troll_chief_cook.rs2. */
export const BURNTMEAT = 'rs:burntmeat';

const CHEERS_HIM_UP: DialogueTree = [
    burntmeat => [Mood.happy, `Slurp, mmm... Human stew cheer Burntmeat up!`],
    options => [
        `So, where can I get some goutweed?`,
        [
            player => [Mood.neutral, `So, where can I get some goutweed?`],
            burntmeat => [Mood.happy, `Hah! Trolls pick it all until none left, many years ago. Only remaining stock in storeroom.`],
            burntmeat => [Mood.happy, `It well guarded, and Burntmeat hide key in fake bottom of kitchen drawer. Nobody find it there.`],
            player => [Mood.happy, `That's some well-guarded secret alright. I'll just be off on my way now.`],
        ],
        `I'll be going now.`,
        [player => [Mood.neutral, `I'll be going now.`], burntmeat => [Mood.neutral, `Bye, bye.`]],
    ],
];

/** The man goes and the meat comes in one: he has him, and they have his thanks. */
const getsHisHuman = (player: Player): void => {
    if (stageOf(player) === Stage.hasFakeMan && takeOne(player, Item.fakeMan)) {
        comesTo(player, Stage.gaveFakeMan);
        giveOrDrop(player, { itemId: gameId('rs:burnt_meat'), amount: 1 });
    }
};
const IS_GIVEN_A_HUMAN = (player: Player): DialogueTree => [
    burntmeat => [Mood.happy, `Did you find tasty human? Burntmeat smell something good.`],
    player => [Mood.happy, `Yes! Look!`],
    fakeMan => [Mood.neutral, `Heeeeeeelp!`],
    burntmeat => [Mood.happy, `Ah, dat look like nice tasty human.`],
    fakeMan => [Mood.neutral, `Aaaargh! Somebody save me!`],
    execute(() => getsHisHuman(player)),
    // As on a picture of 2004 (runeweb.net, by Lost City's own note)
    burntmeat => [Mood.happy, `Yep, sound like human too. Burntmeat put it in stew.\nGood work, human. Burntmeat give precious reward.`],
    player => [Mood.neutral, `This is burnt meat.`],
    burntmeat => [Mood.happy, `It first thing I ever try to cook! Very precious to Burntmeat.`],
    player => [Mood.neutral, `Thank you... and how's the stew?`],
    ...CHEERS_HIM_UP,
];

const FOUND_YET: DialogueTree = [
    burntmeat => [Mood.neutral, `Did you find tasty human?`],
    player => [Mood.neutral, `Erm, not yet, but I'm working on it...`],
];

/** By the quest or without it, whoever comes into his kitchen is looked at so. */
const meets = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Er, hi.`],
    burntmeat => [Mood.happy, `Hmm? What human do in troll kitchen? Burntmeat tired of cooking goats. Human look tasty.`],
    player => [Mood.scared, `Oh, you don't want to eat me! I'm a tough, hardened adventurer, not tender or tasty at all!`],
    burntmeat => [Mood.neutral, `Hmm. Burntmeat think you probably right. What human doing here?`],
    ...(stageOf(player) === Stage.started || stageOf(player) === Stage.metEadgar
        ? [
              player => [Mood.neutral, `I'm on a quest to find some goutweed.`],
              burntmeat => [Mood.laugh, `Bwahahaha! Burntmeat not give his greatest cooking secret away so easily!`],
              burntmeat => [Mood.happy, `But Burntmeat also has quest for human!`],
              player => [Mood.quiz, `Really? What is it?`],
              execute(() => comesTo(player, stageOf(player) === Stage.started ? Stage.metBurntmeat : Stage.metBoth)),
              burntmeat => [
                  Mood.happy,
                  `Bring back a tasty human for Burntmeat's stew. If you find tasty human, Burntmeat will give you good reward.`,
              ],
              player => [Mood.scared, `Right. I'll just...go fetch that for you then. Bye!`],
          ]
        : [player => [Mood.neutral, `Nothing. I was just leaving.`]]),
];

const says = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage === Stage.hasFakeMan) {
        // Whoever has lost him meanwhile, or has him banked, has not found one yet
        return player.inventory.has(Item.fakeMan) ? IS_GIVEN_A_HUMAN(player) : FOUND_YET;
    }
    // Until the drawers' key is used he tells again where it is
    if (stage === Stage.gaveFakeMan) {
        return [player => [Mood.neutral, `How's the stew?`], ...CHEERS_HIM_UP];
    }
    return stage > Stage.metEadgar && stage < Stage.hasFakeMan && !isDone(player) ? FOUND_YET : meets(player);
};

export const talkToBurntmeat: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'burntmeat' }, { npc, ...FAKE_MAN }], says(player));
};
