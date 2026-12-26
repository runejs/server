import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { EMPTY_CAGE, FULL_CAGE, QUEST_ID, Stage, carries, hasACage, isDone, reach, stageOf } from './stages';
import { showStaves } from './staves';

/** Thormac the sorcerer, at the top of his tower south of Seers' Village: thormac.rs2. He asks whoever comes, the Bar Crawl done or not. */
const CAGE_TICKS = 4;

const giveCage = (player: Player): void => {
    giveOrDrop(player, { itemId: gameId(EMPTY_CAGE), amount: 1 });
    player.sendMessage('Thormac gives you a cage.');
};

const assistance: DialogueTree = [
    thormac => [Mood.neutral, `Hello I am Thormac the sorcerer.\nI don't suppose you could be of assistance to me?`],
    options => [
        `What do you need assistance with?`,
        [
            player => [Mood.quiz, `What do you need assistance with?`],
            thormac => [Mood.sad, `I've lost my pet scorpions.\nThey're lesser Kharid scorpions, a very rare breed.`],
            thormac => [Mood.sad, `I left their cage door open,\nnow I don't know where they've gone.`],
            thormac => [Mood.neutral, `There's three of them, and they're quick little beasties. They're all over RuneScape.`],
            options => [
                `So how would I go about catching them then?`,
                [leadTo(howToCatch)],
                `What's in it for me?`,
                [leadTo(whatsInIt)],
                `I'm not interested then.`,
                [
                    player => [Mood.neutral, `I'm not interested.`],
                    thormac => [Mood.sad, `Blast! I suppose I'll have to find someone else then.`],
                ],
            ],
        ],
        `I'm a little busy.`,
        [player => [Mood.neutral, `I'm a little busy.`]],
    ],
];

const whereToAsk = (): DialogueTree => [
    thormac => [
        Mood.neutral,
        `If you go up to the village of Seers, to the North of here, one of them will be able to tell you where the scorpions are now.`,
    ],
    options => [`What's in it for me?`, [leadTo(whatsInIt)], `Ok, I will do it then`, [leadTo(begins)]],
];

/** Players whose cage is on its way over the table: the box is shut for it, and he goes on when they have it. */
const handedACage = new WeakSet<Player>();

const howToCatch = (player: Player): DialogueTree => [
    player => [Mood.quiz, `So how would I go about catching them then?`],
    ...(carries(player, EMPTY_CAGE)
        ? [thormac => [Mood.neutral, `Well you have the scorpion cage I gave you,\nyou can catch them using that.`], leadTo(whereToAsk)]
        : [
              thormac => [Mood.neutral, `Well I have a scorpion cage here\nwhich you can use to catch them in.`],
              execute(() => handedACage.add(player)),
          ]),
];

const whatsInIt = (): DialogueTree => [
    player => [Mood.quiz, `What's in it for me?`],
    thormac => [
        Mood.neutral,
        `Well I suppose I can aid you with my skills as a staff sorcerer. Most battlestaffs around here are pretty puny. I can beef them up for you a bit.`,
    ],
    options => [`So how would I go about catching them then?`, [leadTo(howToCatch)], `Ok, I will do it then.`, [leadTo(begins)]],
];

const begins = (player: Player): DialogueTree => [
    player => [Mood.happy, `Ok, I will do it then.`],
    execute(() => {
        if (!carries(player, EMPTY_CAGE)) {
            giveCage(player);
        }
        reach(player, Stage.started);
    }),
];

const notYet = (): DialogueTree => [
    player => [Mood.sad, `I've not caught all the scorpions yet.`],
    thormac => [Mood.neutral, `Well remember to go speak to the Seers, North of here, if you need any help.`],
];

const lostCage = (player: Player): DialogueTree => [
    player => [Mood.sad, `I've lost my cage.`],
    thormac => [Mood.neutral, `Ok, here's another cage.`],
    ...(player.inventory.hasSpace()
        ? [execute(() => player.giveItem(EMPTY_CAGE)), thormac => [Mood.laugh, `You're almost as bad at losing things as me.`]]
        : [
              player => [Mood.sad, `Oh, wait, I don't have space to carry one.`],
              thormac => [Mood.neutral, `Then you had better free some space and come back!`],
          ]),
];

const howGoes = (player: Player): DialogueTree => {
    const asked: DialogueTree = [thormac => [Mood.quiz, `How goes your quest?`]];
    if (carries(player, FULL_CAGE)) {
        return [
            ...asked,
            player => [Mood.happy, `I have retrieved all your scorpions.`],
            thormac => [Mood.happy, `Aha, my little scorpions home at last!`],
            execute(() => {
                if (!isDone(player) && player.removeFirstItem(FULL_CAGE) !== -1) {
                    player.setQuestProgress(QUEST_ID, 'complete');
                }
            }),
        ];
    }
    if (player.bank.has(FULL_CAGE)) {
        return [
            ...asked,
            player => [Mood.sad, `I've not brought all the scorpions with me.`],
            thormac => [Mood.neutral, `Well go and fetch them then.`],
        ];
    }
    return hasACage(player)
        ? [...asked, ...notYet()]
        : [...asked, options => [`I've lost my cage.`, [leadTo(lostCage)], `I've not caught all the scorpions yet.`, [leadTo(notYet)]]];
};

/** Players his window is to be opened to: once the talk is over, whose end shuts whatever is open. */
const asksForStaves = new WeakSet<Player>();

const thankful = (player: Player): DialogueTree => [
    thormac => [Mood.happy, `Thank you for rescuing my scorpions.`],
    options => [
        `That's ok.`,
        [player => [Mood.happy, `That's ok.`]],
        `You said you'd enchant my battlestaff for me.`,
        [
            player => [Mood.quiz, `You said you'd enchant my battlestaff for me.`],
            thormac => [
                Mood.neutral,
                `Yes, it'll cost you 40,000 coins for the materials needed though. Which sort of staff did you want enchanting?`,
            ],
            execute(() => asksForStaves.add(player)),
        ],
    ],
];

const talkOf = (player: Player): DialogueTree => {
    if (isDone(player)) {
        return thankful(player);
    }
    return stageOf(player) === Stage.notStarted ? assistance : howGoes(player);
};

export const talkToThormac: npcInteractionActionHandler = async ({ player, npc }) => {
    const both = [player, { npc, key: 'thormac' }];
    asksForStaves.delete(player);
    let isHeardOut = await dialogue(both, talkOf(player));
    // Asked for the cage as often as it is found missing, he goes on with it in the player's hand
    while (isHeardOut && handedACage.delete(player)) {
        giveCage(player);
        if (!(await waitsThere(player, CAGE_TICKS))) {
            return;
        }
        isHeardOut = await dialogue(both, whereToAsk());
    }
    handedACage.delete(player);
    if (isHeardOut && asksForStaves.delete(player)) {
        showStaves(player);
    }
};
