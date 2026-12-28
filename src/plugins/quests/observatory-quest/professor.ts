import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { carriesCoordinates, trailTalk } from '@plugins/minigames/treasure-trails/tools.plugin';
import { Mood } from '@plugins/quests/mesanim';
import { takeExactly } from '@plugins/travel/fare';
import { BRONZE, GLASS, LENS, MOULD, PLANK, PLANKS_NEEDED, Stage, goesFrom, stageOf } from './stages';

/** The professor in the Observatory's reception: observatory_professor.rs2. */
export const PROFESSOR = 'rs:observatory_professor';

const TRAILS = 'Talk about Treasure Trails.';

/** Takes what he asked for and goes on to the next, in one step. */
const gives = (player: Player, from: number, to: number, ...wanted: [itemKey: string, amount: number][]) =>
    execute(() => {
        if (stageOf(player) === from) {
            takeExactly(player, ...wanted);
            goesFrom(player, from, to);
        }
    });

const asksForHelp = (player: Player): DialogueTree => [
    options => [
        `Sounds interesting, what can I do for you?`,
        [
            player => [Mood.happy, `Sounds interesting, what can I do for you?`],
            professor => [Mood.happy, `Oh, thanks so much.`],
            professor => [Mood.happy, `I need three new parts for the telescope so it can be used again.`],
            professor => [Mood.neutral, `I need wood to make a new tripod,\nbronze to make a new tube\nand glass for a replacement lens.`],
            professor => [Mood.happy, `My assistant will help you obtaining these.`],
            professor => [Mood.happy, `Go talk to him if you need some advice.`],
            player => [Mood.quiz, `Okay what do I need to do?`],
            professor => [Mood.neutral, `First I need three planks of wood for the tripod.`],
            execute(() => goesFrom(player, Stage.notStarted, Stage.needsPlanks)),
        ],
        `Oh, sorry, I don't have time for that.`,
        [
            player => [Mood.neutral, `Oh, sorry, I don't have time for that.`],
            professor => [Mood.sad, `Oh dear. I really do need some help.`],
            professor => [Mood.neutral, `If you see anyone who can help then please send them my way.`],
            text => `The professor carries on with his duties.`,
        ],
    ],
];

const meets = (player: Player): DialogueTree => [
    professor => [Mood.neutral, `Hello adventurer.\nWhat brings you to these parts?`],
    options => [
        `I am lost!!!`,
        [
            player => [Mood.sad, `I am lost!!!`],
            professor => [Mood.neutral, `Lost? It must have been those gnomes that led you astray.`],
            professor => [Mood.neutral, `Head north-east to find the city of Ardougne.`],
            player => [Mood.neutral, `I'm sure I'll find the way.`],
            player => [Mood.happy, `Thanks for all your help.`],
            professor => [Mood.neutral, `No problem at all. Come and visit again!`],
            text => `The professor carries on with his studies.`,
        ],
        `I'd like to have a look through that telescope.`,
        [
            player => [Mood.neutral, `I'd like to have a look through that telescope.`],
            professor => [Mood.neutral, `So would I!`],
            professor => [Mood.sad, `The trouble is, its not working.`],
            player => [Mood.quiz, `What do you mean?`],
            professor => [Mood.neutral, `Did you see those houses outside?`],
            player => [Mood.neutral, `Up on the hill? Yes, I've seen them.`],
            professor => [Mood.neutral, `It's a family of goblins.`],
            professor => [Mood.sad, `Since they moved here they have caused nothing but trouble.`],
            professor => [Mood.neutral, `Last week, my telescope was tampered with.`],
            professor => [Mood.angry, `Now, parts need replacing before it can be used again.`],
            professor => [Mood.quiz, `Err, I don't suppose you would be willing to help?`],
            ...asksForHelp(player),
        ],
        `What's the ladder over there for?`,
        [
            player => [Mood.quiz, `What's the ladder over there for?`],
            professor => [Mood.neutral, `The ladder leads to the entrance of the cavern\nthat leads from here to the observatory.`],
        ],
        ...(carriesCoordinates(player) ? [TRAILS, trailTalk(player)] : []),
        `It is of no concern of yours...`,
        [
            player => [Mood.neutral, `It is of no concern of yours...`],
            professor => [Mood.angry, `Okay okay, there's no need to be insulting!`],
        ],
    ],
];

const awaitsPlanks = (player: Player): DialogueTree => [
    professor => [Mood.happy, `It's my helping hand, back again!`],
    professor => [Mood.quiz, `Do you have the planks yet?`],
    ...(player.inventory.amount(gameId(PLANK)) < PLANKS_NEEDED
        ? ([player => [Mood.happy, `Sorry, not yet. Three planks was it?`], professor => [Mood.happy, `It was indeed.`]] as DialogueTree)
        : ([
              player => [Mood.happy, `Yes, I've got them. Here they are.`],
              gives(player, Stage.needsPlanks, Stage.needsBronze, [PLANK, PLANKS_NEEDED]),
              professor => [Mood.happy, `Well done, I can start the tripod construction now.`],
              professor => [Mood.happy, `Now, the bronze for the tube.`],
          ] as DialogueTree)),
];

const awaitsBronze = (player: Player): DialogueTree => [
    professor => [Mood.happy, `Hello again, do you have the bronze yet?`],
    ...(player.inventory.has(BRONZE)
        ? ([
              player => [Mood.happy, `Yes, I have it.`],
              gives(player, Stage.needsBronze, Stage.needsGlass, [BRONZE, 1]),
              professor => [Mood.happy, `Great. Now all I need is the lens made.`],
              professor => [Mood.happy, `Please get me some molten glass.`],
          ] as DialogueTree)
        : ([player => [Mood.sad, `Not yet.`], professor => [Mood.neutral, `Please bring me one, then.`]] as DialogueTree)),
];

const awaitsGlass = (player: Player): DialogueTree => [
    professor => [Mood.neutral, `How are you getting on finding me some glass?`],
    ...(player.inventory.has(GLASS)
        ? ([
              player => [Mood.happy, `Here it is!`],
              gives(player, Stage.needsGlass, Stage.needsMould, [GLASS, 1]),
              professor => [Mood.happy, `Excellent! Now all I need is to make the lens...`],
              professor => [Mood.sad, `Oh no, I can't use this glass!\nUntil I find the lens mould used to cast it.`],
              player => [Mood.quiz, `What do you mean, lens mould?`],
              professor => [Mood.neutral, `I need my lens mould.\nWithout it I'll never get the correct shape.`],
              professor => [Mood.neutral, `I'll have to ask you to try and find it.`],
          ] as DialogueTree)
        : ([
              player => [Mood.neutral, `Still working on it.`],
              professor => [Mood.neutral, `I really need it. Please hurry.`],
          ] as DialogueTree)),
];

const awaitsMould = (player: Player): DialogueTree => [
    professor => [Mood.quiz, `Did you bring me the mould?`],
    ...(player.inventory.has(MOULD)
        ? ([
              player => [Mood.happy, `Yes, I've managed to find it.`],
              professor => [Mood.happy, `At last, you've brought all the items I need\nto repair the telescope.`],
              professor => [Mood.sad, `Oh no! I can't do this.`],
              player => [Mood.quiz, `What do you mean?`],
              professor => [Mood.shifty, `My crafting skill is not good enough\nto finish this off.`],
              professor => [Mood.happy, `You can use the mould with molten glass to make a new lens.`],
              professor => [Mood.happy, `As long as you have practiced your crafting skills.`],
              leadTo(player =>
                  player.inventory.hasSpace()
                      ? [
                            execute(() => {
                                if (stageOf(player) === Stage.needsMould) {
                                    goesFrom(player, Stage.needsMould, Stage.needsLens);
                                    giveOrDrop(player, { itemId: gameId(GLASS), amount: 1 });
                                }
                            }),
                            item => [GLASS, `The professor gives you back the molten glass.`, { scale: 250 }],
                        ]
                      : [
                            player => [Mood.neutral, `Hold on a second. I don't have space to carry it all.`],
                            professor => [Mood.neutral, `Hurry and free up some space, then.`],
                        ],
              ),
          ] as DialogueTree)
        : ([
              player => [Mood.neutral, `I haven't found it yet.`],
              professor => [Mood.neutral, `Perhaps the goblins have stolen it?`],
          ] as DialogueTree)),
];

const awaitsLens = (player: Player): DialogueTree => [
    professor => [Mood.quiz, `Is the lens finished?`],
    ...(player.inventory.has(LENS)
        ? ([
              player => [Mood.happy, `Yes, here it is.`],
              gives(player, Stage.needsLens, Stage.mayLook, [LENS, 1]),
              professor => [Mood.happy, `Wonderful, at last I can fix the telescope.`],
              leadTo(player =>
                  player.inventory.has(MOULD)
                      ? [
                            professor => [Mood.happy, `I'll take back that mould for use again.`],
                            execute(() => player.removeFirstItem(MOULD)),
                        ]
                      : [],
              ),
              professor => [Mood.neutral, `Meet me at the Observatory later...`],
          ] as DialogueTree)
        : ([
              player => [Mood.neutral, `I haven't finished it yet.`],
              professor => [Mood.neutral, `Oh, okay please hurry.`],
          ] as DialogueTree)),
];

const returns = (player: Player): DialogueTree => [
    professor => [Mood.happy, `Aha, my friend returns.`],
    professor => [Mood.happy, `Thanks for all your help with the telescope.\nWhat can I do for you?`],
    options => [
        `Do you need any more help with the telescope?`,
        [
            player => [Mood.happy, `Do you need any more help with the telescope?`],
            professor => [Mood.happy, `Not right now,`],
            professor => [Mood.happy, `but the stars may hold a secret for you.`],
        ],
        ...(carriesCoordinates(player) ? [TRAILS, trailTalk(player)] : []),
        `Nothing, thanks.`,
        [player => [Mood.happy, `Nothing, thanks.`], professor => [Mood.happy, `Okay, no problem. See you again.`]],
    ],
];

const TALKS: Record<number, (player: Player) => DialogueTree> = {
    [Stage.notStarted]: meets,
    [Stage.needsPlanks]: awaitsPlanks,
    [Stage.needsBronze]: awaitsBronze,
    [Stage.needsGlass]: awaitsGlass,
    [Stage.needsMould]: awaitsMould,
    [Stage.needsLens]: awaitsLens,
    [Stage.mayLook]: () => [professor => [Mood.happy, `The telescope is now repaired!\nLet's go to the Observatory.`]],
};

/**
 * Of treasure trails he is asked before the quest and after it, and not in the middle of it: whoever begins it without a chart has the chart when it is
 * done, which anybody can come to.
 *
 * UNVERIFIED (MF-198): Lost City's, whose author names a talk of players of 2004 and tip.it's page of December 2005 for it, neither of which is here.
 * Jagex's own page of the trails (1989, 5 November 2006) sends everybody to him and says nothing of the quest.
 */
export const talkToProfessor = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue([player, { npc, key: 'professor' }], (TALKS[stageOf(player)] ?? returns)(player));
};
