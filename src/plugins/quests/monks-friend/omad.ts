import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { party } from './party';
import { BLANKET, IN_BOX, LAW_RUNE, QUEST_ID, Stage, goesFrom, isDone, stageOf } from './stages';

/**
 * Brother Omad, who cannot sleep, and then wants his wine: brother_omad.rs2, and but for one line in a later game's transcript too. The faces are Lost
 * City's.
 */
const cannotSleep = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Hello there, What's wrong?`],
    omad => [Mood.sad, `*yawn*...oh, hello...*yawn* I'm sorry! I'm just so tired! I haven't slept in a week!`],
    options => [
        `Why can't you sleep, what's wrong?`,
        [
            player => [Mood.quiz, `Why can't you sleep, what's wrong?`],
            omad => [
                Mood.sad,
                `It's brother Androe's son! With his constant: Waaaaaah! Waaaaaaaaah! Androe said it's natural, but it's so annoying!`,
            ],
            player => [Mood.happy, `I suppose that's what kids do.`],
            omad => [Mood.sad, `He was fine, up until last week! Thieves broke in! They stole his favourite sleeping blanket!`],
            omad => [Mood.sad, `Now he won't rest until it's returned... ...and that means neither can I!`],
            options => [
                `Can I help at all?`,
                [
                    player => [Mood.quiz, `Can I help at all?`],
                    omad => [
                        Mood.neutral,
                        `Please do. We won't be able to help you as we are peaceful men but we would be grateful for your help!`,
                    ],
                    player => [Mood.neutral, `Where are they?`],
                    execute(() => goesFrom(player, Stage.notStarted, Stage.looksForBlanket)),
                    omad => [
                        Mood.neutral,
                        `They hide in a secret cave in the forest. It's hidden under a ring of stones. Please, bring back the blanket!`,
                    ],
                ],
                `I'm sorry to hear that! I hope you find his blanket.`,
                [player => [Mood.neutral, `I'm sorry to hear that! I hope you find his blanket.`]],
            ],
        ],
        `Sorry! I'm too busy to hear your problems!`,
        [player => [Mood.angry, `Sorry! I'm too busy to hear your problems!`]],
    ],
];

const asksForBlanket: DialogueTree = [
    player => [Mood.neutral, `Hello.`],
    omad => [Mood.sad, `*yawn*...oh, hello again...*yawn*`],
    omad => [Mood.sad, `Please tell me you have the blanket.`],
];
const hasNone: DialogueTree = [player => [Mood.sad, `I'm afraid not.`], omad => [Mood.sad, `I need some sleep!`]];
const isGivenBlanket: DialogueTree = [
    player => [Mood.happy, `Yes! I've recovered it from the clutches of the evil thieves!`],
    item => [BLANKET, `You hand the monk the childs blanket.`, IN_BOX.middle],
    omad => [Mood.happy, `Really, that's excellent, well done! Maybe now I will be able to get some rest.`],
    omad => [Mood.neutral, `*yawn*..I'm off to bed! Farewell brave traveller!`],
];

const organisesParty = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello, how are you?`],
    omad => [Mood.happy, `Much better now I'm sleeping well! Now I can organise the party.`],
    player => [Mood.happy, `Ooh! What party?`],
    omad => [Mood.happy, `The son of Brother Androe's birthday party. He's going to be one year old!`],
    player => [Mood.happy, `That's sweet!`],
    omad => [Mood.happy, `It's also a great excuse for a drink!`],
    omad => [Mood.neutral, `We just need Brother Cedric to return with the wine.`],
    options => [
        `Who's Brother Cedric?`,
        [
            player => [Mood.quiz, `Who's Brother Cedric?`],
            omad => [
                Mood.neutral,
                `Cedric is a member of the order too. We sent him out three days ago to collect wine. But he didn't return!`,
            ],
            omad => [Mood.angry, `He most probably got drunk and lost in the forest!`],
            omad => [Mood.quiz, `I don't suppose you could look for him?`],
            options => [
                `I've no time for that, sorry.`,
                [player => [Mood.neutral, `I've no time for that, sorry.`], omad => [Mood.sad, `Okay traveller, take care.`]],
                `Where should I look?`,
                [
                    player => [Mood.quiz, `Where should I look?`],
                    omad => [Mood.happy, `Oh, he won't be far. Probably out in the forest.`],
                    player => [Mood.neutral, `Ok, I'll go and find him.`],
                    execute(() => goesFrom(player, Stage.returnedBlanket, Stage.looksForCedric)),
                ],
                `Can I come to the party?`,
                [player => [Mood.happy, `Can I come to the party?`], omad => [Mood.neutral, `Of course, but we need the wine first.`]],
            ],
        ],
        `Enjoy it! I'll see you soon!`,
        [player => [Mood.happy, `Enjoy it! I'll see you soon!`], omad => [Mood.neutral, `Take care traveller.`]],
    ],
];

const HELLO: DialogueTree[number] = player => [Mood.neutral, `Hello brother Omad.`];
const notFoundYet: DialogueTree = [
    HELLO,
    omad => [Mood.neutral, `Hello adventurer, have you found Brother Cedric?`],
    player => [Mood.neutral, `Not yet.`],
    omad => [Mood.sad, `Well, keep looking, we need that wine!`],
];
const isDrunk: DialogueTree = [
    HELLO,
    omad => [Mood.sad, `Hello adventurer, have you found Brother Cedric?`],
    player => [Mood.happy, `Yes I've seen him, he's a bit drunk!`],
    omad => [Mood.happy, `Well, try your best to get him back here!`],
];
const hasTroubleWithCart: DialogueTree = [
    player => [Mood.neutral, `Hello again brother Omad.`],
    omad => [Mood.quiz, `Hello adventurer, where's Brother Cedric?`],
    player => [Mood.neutral, `He's having a bit of trouble with his cart.`],
    omad => [Mood.sad, `Hmmm! Maybe you could help?`],
];
const partyBegins: DialogueTree = [
    player => [Mood.happy, `Hi Omad, Brother Cedric is on his way!`],
    omad => [Mood.happy, `Good! Good! Now we can party!`],
    omad => [Mood.happy, `I have little to repay you with but please! Take these Rune Stones.`],
    item => [LAW_RUNE, `Brother Omad gives you 8 Law Runes.`, IN_BOX.high],
    player => [Mood.happy, `Thanks Brother Omad!`],
    omad => [Mood.happy, `OK, let's party!`],
];
const afterwards: DialogueTree = [omad => [Mood.drunk, `Dum dee do la la! *hiccup* That was some party!`]];

export const talkToOmad = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const talks = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'omad' }], tree);
    switch (stageOf(player)) {
        case Stage.notStarted:
            await talks(cannotSleep(player));
            break;
        case Stage.looksForBlanket:
            if (!player.inventory.has(BLANKET)) {
                await talks([...asksForBlanket, ...hasNone]);
            } else if ((await talks([...asksForBlanket, ...isGivenBlanket])) && player.removeFirstItem(BLANKET) !== -1) {
                goesFrom(player, Stage.looksForBlanket, Stage.returnedBlanket);
            }
            break;
        case Stage.returnedBlanket:
            await talks(organisesParty(player));
            break;
        case Stage.looksForCedric:
            await talks(notFoundYet);
            break;
        case Stage.findsWater:
            await talks(isDrunk);
            break;
        case Stage.gaveWater:
        case Stage.findsWood:
            await talks(hasTroubleWithCart);
            break;
        case Stage.cartIsMended:
            // The runes come with the scroll: whoever leaves the party in the middle has it again
            if ((await talks(partyBegins)) && (await party(player, npc)) && !isDone(player)) {
                player.setQuestProgress(QUEST_ID, 'complete');
            }
            break;
        default:
            await talks(afterwards);
    }
};
