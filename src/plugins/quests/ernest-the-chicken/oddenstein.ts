import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { playCutscene } from '@engine/world/actor/player/cutscene/runner';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { machineCutscene } from './cutscenes';
import { COINS, OIL_CAN, PARTS, PRESSURE_GAUGE, QUEST_ID, RUBBER_TUBE, Stage, stageOf } from './stages';

/**
 * Professor Oddenstein on the manor's top floor: 2009scape's ProfessorOddensteinPlugin for his lines (his grammar
 * before the OSRS wiki's 2016 tidy; "It as also" and "guage" mended), 2004scape's professor_oddenstein.rs2 for the
 * moods, the two answers after "pouletmorph" (2009scape runs the first straight on) and "dramatic lightning
 * generator" (2009scape's "light"). For the parts, 2009scape has one answer whatever the player carries; the OSRS
 * transcript's answer for each set of parts is used, with its "Have you found anything yet?" (2004scape's too, for
 * 2009scape's "everything").
 */

const whatDoesItDo: DialogueTree = [
    player => [Mood.quiz, `What does this machine do?`],
    oddenstein => [Mood.neutral, `Nothing at the moment... It's broken. It's meant to be a transmutation machine.`],
    oddenstein => [
        Mood.neutral,
        `It has also spent time as a time travel machine, and a dramatic lightning generator, and a thing for generating monsters.`,
    ],
];

const isThisYourHouse: DialogueTree = [
    player => [Mood.quiz, `Is this your house?`],
    oddenstein => [Mood.neutral, `No, I'm just one of the tenants. It belongs to the count who lives in the basement.`],
];

const greeting: DialogueTree = [oddenstein => [Mood.neutral, `Be careful in here, there's lots of dangerous equipment.`]];

const machineOrHouse: DialogueTree = [options => [`What does this machine do?`, whatDoesItDo, `Is this your house?`, isThisYourHouse]];

/**
 * After the quest his machine has a rift in it, and he answers for that: the OSRS wiki's Transcript:Professor Oddenstein,
 * which like 2009scape has him wait for the question, without the greeting.
 */
// UNVERIFIED (CQ-35): the words, OSRS's alone; that they were there in 2006 follows from the rift, which the 435 cache has
// and the killerwatts of 20 February 2006 came with. The faces have no source. A film of 2006 would settle both.
const portalOrHouse: DialogueTree = [
    options => [
        `What does the portal machine do?`,
        [
            player => [Mood.quiz, `What does the portal machine do?`],
            oddenstein => [
                Mood.happy,
                `Ah, an interesting question! I believe it should create a rift in the very fabric of space! Opening a portal to some, hitherto undiscovered plane that exists parallel to our own.`,
            ],
            player => [Mood.confused, `Huh?`],
            oddenstein => [Mood.neutral, `It's a teleport machine.`],
        ],
        `Is this your house?`,
        isThisYourHouse,
    ],
];

const notSoEasy = (player: Player): DialogueTree => [
    oddenstein => [Mood.confused, `Umm... It's not so easy...`],
    oddenstein => [Mood.sad, `My machine is broken, and the house gremlins have run off with some vital bits.`],
    player => [Mood.neutral, `Well I can look for them.`],
    oddenstein => [
        Mood.neutral,
        `That would be a help. They'll be somewhere in the manor house or its grounds, the gremlins never get further than the entrance gate.`,
    ],
    execute(() => player.setQuestProgress(QUEST_ID, Stage.spokenToOddenstein)),
    oddenstein => [
        Mood.neutral,
        `I'm missing the pressure gauge and a rubber tube. They've also taken my oil can, which I'm going to need to get this thing started again.`,
    ],
];

const lookingForErnest = (player: Player): DialogueTree => [
    player => [Mood.quiz, `I'm looking for a guy called Ernest.`],
    oddenstein => [Mood.happy, `Ah Ernest, top notch bloke. He's helping me with my experiments.`],
    player => [Mood.quiz, `So you know where he is then?`],
    oddenstein => [Mood.happy, `He's that chicken over there.`],
    player => [Mood.confused, `Ernest is a chicken..? Are you sure..?`],
    oddenstein => [Mood.happy, `Oh, he isn't normally a chicken, or at least he wasn't until he helped me test my pouletmorph machine.`],
    oddenstein => [
        Mood.happy,
        `It was originally going to be called a transmutation machine. But after testing pouletmorph seems more appropriate.`,
    ],
    options => [
        `I'm glad Veronica didn't actually get engaged to a chicken.`,
        [
            player => [Mood.neutral, `I'm glad Veronica didn't actually get engaged to a chicken.`],
            oddenstein => [Mood.quiz, `Who's Veronica?`],
            player => [Mood.neutral, `Ernest's fiancee. She probably doesn't want to marry a chicken.`],
            oddenstein => [Mood.quiz, `Ooh I dunno. She could have free eggs for breakfast.`],
            player => [Mood.neutral, `I think you'd better change him back.`],
            ...notSoEasy(player),
        ],
        `Change him back this instant!`,
        [player => [Mood.angry, `Change him back this instant!`], ...notSoEasy(player)],
    ],
];

/** How each part is named in the player's answer, and in what the professor still needs. */
const NAMES: { [part: string]: string } = {
    [RUBBER_TUBE]: 'rubber tube',
    [PRESSURE_GAUGE]: 'pressure gauge',
    [OIL_CAN]: 'oil can',
};

/**
 * The OSRS transcript's answers for one or two of the parts, its wording and order: a pair carried is named oil can
 * first, then the rubber tube before the gauge; what is still missing, the pressure gauge first, then the oil can.
 */
const someParts = (carried: string[]): DialogueTree => {
    const missing = PARTS.filter(part => !carried.includes(part));
    if (carried.length === 1) {
        const [first, second] = missing.includes(PRESSURE_GAUGE)
            ? [PRESSURE_GAUGE, missing.find(part => part !== PRESSURE_GAUGE)!]
            : [OIL_CAN, RUBBER_TUBE];
        return [
            player => [Mood.neutral, `I've only got the ${NAMES[carried[0]]} so far.`],
            oddenstein => [Mood.neutral, `It's a good start, but I'll need my ${NAMES[first]} and ${NAMES[second]} too.`],
            player => [Mood.neutral, `Ok, I'll go and look for them.`],
        ];
    }
    const pair = carried.includes(OIL_CAN)
        ? `the oil can and the ${NAMES[carried.find(part => part !== OIL_CAN)!]}`
        : `the rubber tube and the pressure gauge`;
    return [
        player => [Mood.neutral, `I've got ${pair}.`],
        oddenstein => [Mood.neutral, `That's good, but I still need my ${NAMES[missing[0]]}.`],
        player => [Mood.neutral, `Ok, I'll go and look for it.`],
    ];
};

/**
 * The parts handed over and the machine started (2009scape's lines; the OSRS transcript's "the rubber tube" is its
 * own). Only once the cutscene has played to its end are the parts gone and the quest complete; cut short, the player
 * keeps them and can hand them over again.
 */
const handOver = async (player: Player): Promise<void> => {
    player.sendMessage('You give a rubber tube, a pressure gauge,');
    player.sendMessage('and a can of oil to the professor.');
    const male = player.appearance.gender === 0;
    if ((await playCutscene(player, machineCutscene(male))) !== 'finished') {
        return;
    }
    if (stageOf(player) !== Stage.spokenToOddenstein || !PARTS.every(part => player.inventory.has(part))) {
        return;
    }
    PARTS.forEach(part => player.removeFirstItem(part));
    player.setQuestProgress(QUEST_ID, 'complete');
};

/** 2004scape's haunted_quest_complete and 2009scape's finish: 300 coins, and its line. */
export const ernestRewards = (player: Player): void => {
    player.sendMessage('Ernest hands you 300 coins.');
    giveOrDrop(player, { itemId: gameId(COINS), amount: 300 });
};

const askAboutParts = async (player: Player, talk: (tree: DialogueTree) => Promise<boolean>): Promise<void> => {
    const carried = PARTS.filter(part => player.inventory.has(part));
    const asked: DialogueTree = [oddenstein => [Mood.quiz, `Have you found anything yet?`]];
    if (carried.length === PARTS.length) {
        const finished = await talk([
            ...asked,
            player => [Mood.happy, `I have everything!`],
            oddenstein => [Mood.happy, `Give 'em here then.`],
        ]);
        if (finished && PARTS.every(part => player.inventory.has(part))) {
            await handOver(player);
        }
        return;
    }
    if (carried.length === 0) {
        await talk([
            ...asked,
            player => [Mood.sad, `I'm afraid I don't have any of them yet!`],
            oddenstein => [
                Mood.neutral,
                `I need a rubber tube, a pressure gauge and a can of oil. Then your friend can stop being a chicken.`,
            ],
        ]);
        return;
    }
    await talk([...asked, ...someParts(carried)]);
};

export const talkToOddenstein: npcInteractionActionHandler = async ({ player, npc }) => {
    const talk = (tree: DialogueTree) => dialogue([player, { npc, key: 'oddenstein' }], tree);
    const stage = stageOf(player);
    if (stage === 'complete') {
        await talk(portalOrHouse);
    } else if (stage === Stage.notStarted) {
        await talk([...greeting, ...machineOrHouse]);
    } else if (stage === Stage.started) {
        await talk([
            ...greeting,
            options => [
                `I'm looking for a guy called Ernest.`,
                lookingForErnest(player),
                `What does this machine do?`,
                whatDoesItDo,
                `Is this your house?`,
                isThisYourHouse,
            ],
        ]);
    } else {
        await askAboutParts(player, talk);
    }
};
