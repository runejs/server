import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { IN_BOX, JUG_OF_WATER, LOGS, Stage, goesFrom, stageOf } from './stages';

/**
 * Brother Cedric, by his broken cart: brother_cedric.rs2. He takes logs, as in RuneScape ("some wood") and at tip.it in 2005: the plank is Old
 * School's alone. The faces are Lost City's.
 */
const DRINKS = 'rs:sound/liquid';

const isDrunk = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    cedric => [Mood.drunk, `Honey, money, woman and wine!`],
    player => [Mood.quiz, `Are you ok?`],
    cedric => [Mood.drunk, `Yesshh...hic up...beautiful!`],
    player => [Mood.neutral, `Take care old monk.`],
    cedric => [Mood.drunk, `La..di..da..hic..up!`],
    execute(() => player.sendMessage('The old monk has had too much to drink.')),
];

const isFound = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Brother Cedric are you okay?`],
    cedric => [Mood.drunk, `Yeesshhh, I'm very, very drunk..hic..up..`],
    player => [Mood.neutral, `Brother Omad needs the wine for the party.`],
    cedric => [Mood.sad, `Oh dear, oh dear, I knew I had to do something!`],
    cedric => [Mood.sad, `Pleashhh, find me a jug of water. Once I'm sober I'll 'elp you take the wine back.`],
    execute(() => goesFrom(player, Stage.looksForCedric, Stage.findsWater)),
];

const wantsWater: DialogueTree = [
    player => [Mood.quiz, `Are you okay?`],
    cedric => [Mood.drunk, `Hic up! Oh my head! I need a jug of water.`],
];
const hasNone: DialogueTree = [player => [Mood.neutral, `I'll see if I can get some.`], cedric => [Mood.drunk, `Thanks! *hic*`]];
const drinks = (player: Player, cedric: Npc): DialogueTree => [
    player => [Mood.neutral, `Cedric! Here, drink! I have some water.`],
    cedric => [Mood.drunk, `Good stuff, my head's spinning!`],
    execute(() => {
        player.playSound(DRINKS);
        cedric.say('Gulp...gulp!');
    }),
    item => [JUG_OF_WATER, `You hand the monk a jug of water.`, IN_BOX.low],
    cedric => [Mood.neutral, `Aah! That's better!`],
];

const asksForHelp = (player: Player): DialogueTree => [
    cedric => [Mood.neutral, `Now I just need to fix this cart and we can go party.`],
    cedric => [Mood.quiz, `Could you help?`],
    options => [
        `No, I've helped enough monks today!`,
        [
            player => [Mood.angry, `No, I've helped enough monks today!`],
            cedric => [Mood.sad, `In that case I'd better drink more wine! It helps me think.`],
        ],
        `Yes, I'd be happy to!`,
        [
            player => [Mood.happy, `Yes, I'd be happy to!`],
            execute(() => goesFrom(player, Stage.gaveWater, Stage.findsWood)),
            cedric => [Mood.happy, `Excellent, I just need some wood.`],
            player => [Mood.happy, `OK, I'll see what I can find.`],
        ],
    ],
];

const ASKS_FOR_WOOD: DialogueTree[number] = cedric => [Mood.quiz, `Did you manage to get some wood?`];
const mendsCart: DialogueTree = [
    ASKS_FOR_WOOD,
    item => [LOGS, `You hand Cedric some logs.`, IN_BOX.middle],
    player => [Mood.happy, `Here you go!`],
    cedric => [Mood.happy, `Well done! Now I'll fix this cart. You head back to Brother Omad and tell him I'll be there soon.`],
    player => [Mood.happy, `Ok! I'll see you later!`],
];

const isAlmostDone: DialogueTree = [
    player => [Mood.neutral, `Hello Cedric.`],
    cedric => [Mood.neutral, `Hi, I'm almost done here. Could you tell Omad that I'll be back soon?`],
];
const afterwards: DialogueTree = [
    cedric => [Mood.happy, `Brother Omad sends you his thanks! He won't be in a fit state to thank you in person.`],
];

export const talkToCedric = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const talks = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'cedric' }], tree);
    switch (stageOf(player)) {
        case Stage.notStarted:
        case Stage.looksForBlanket:
        case Stage.returnedBlanket:
            await talks(isDrunk(player));
            break;
        case Stage.looksForCedric:
            await talks(isFound(player));
            break;
        case Stage.findsWater:
            if (!player.inventory.has(JUG_OF_WATER)) {
                await talks([...wantsWater, ...hasNone]);
            } else if ((await talks([...wantsWater, ...drinks(player, npc)])) && player.removeFirstItem(JUG_OF_WATER) !== -1) {
                goesFrom(player, Stage.findsWater, Stage.gaveWater);
                await talks(asksForHelp(player));
            }
            break;
        case Stage.gaveWater:
            await talks(asksForHelp(player));
            break;
        case Stage.findsWood:
            if (!player.inventory.has(LOGS)) {
                await talks([ASKS_FOR_WOOD, player => [Mood.neutral, `Not yet, I'm afraid.`]]);
            } else if ((await talks(mendsCart)) && player.removeFirstItem(LOGS) !== -1) {
                goesFrom(player, Stage.findsWood, Stage.cartIsMended);
            }
            break;
        case Stage.cartIsMended:
            await talks(isAlmostDone);
            break;
        default:
            await talks(afterwards);
    }
};
