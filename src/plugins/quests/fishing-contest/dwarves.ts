import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { PASS, QUEST_ID, Stage, TROPHY, isDone, setStage, stageOf } from './stages';

/** Austri and Vestri, who keep the dwarves' way under White Wolf Mountain, one at each end of it: OSRS's transcripts, which have them alike. */
export const DWARVES = ['rs:austri', 'rs:vestri'];
const LEVEL = 10;

const grumpy: DialogueTree = [
    player => [Mood.angry, `You're a grumpy little man aren't you?`],
    dwarf => [Mood.angry, `Don't you know it.`],
];

const givesPass = (player: Player): void => giveOrDrop(player, { itemId: gameId(PASS), amount: 1 });

const entrusts = (player: Player): DialogueTree => [
    dwarf => [Mood.neutral, `I don't make friends easily. People need to earn my trust first.`],
    options => [
        `And how am I meant to do that?`,
        [
            player => [Mood.confused, `And how am I meant to do that?`],
            dwarf => [Mood.neutral, `My, we are the persistent one aren't we?`],
            dwarf => [
                Mood.neutral,
                `Well, there's a certain gold artefact we're after. We dwarves are big fans of gold! This artefact is the first prize at the Hemenster fishing competition.`,
            ],
            dwarf => [Mood.happy, `Fortunately we have acquired a pass to enter that competition...`],
            dwarf => [Mood.sad, `Unfortunately Dwarves don't make good fishermen.`],
            player => [Mood.happy, `Fortunately I'm alright at fishing!`],
            dwarf => [
                Mood.happy,
                `Okay. I entrust you with our competition pass. Don't forget to take some gold with you for the entrance fee.`,
            ],
            execute(() => {
                if (stageOf(player) === Stage.notStarted) {
                    givesPass(player);
                    setStage(player, Stage.hasPass);
                }
            }),
            item => [PASS, `You got the Fishing Contest Pass!`],
            dwarf => [Mood.happy, `Go to Hemenster and do us proud!`],
        ],
        `You're a grumpy little man aren't you?`,
        grumpy,
    ],
];
const wantsNoFriend: DialogueTree = [
    dwarf => [Mood.neutral, `I'd rather not, thank you.`],
    text => `You do not meet all of the requirements to start the Fishing Contest quest.`,
];

const shortcut: DialogueTree = [
    options => [
        `Ooh... is this a shortcut to somewhere?`,
        [
            player => [Mood.happy, `Ooh... is this a shortcut to somewhere?`],
            dwarf => [
                Mood.neutral,
                `Well, it is a lot easier to go this way to get past White Wolf Mountain than through those wolf filled passes.`,
            ],
        ],
        `Oh, sorry, I hadn't realised it was private.`,
        [player => [Mood.neutral, `Oh, sorry, I hadn't realised it was private.`], dwarf => [Mood.neutral, `Well, it is.`]],
        `If you were my friend I wouldn't mind it.`,
        [
            player => [Mood.happy, `If you were my friend I wouldn't mind.`],
            dwarf => [Mood.neutral, `Yes, but I don't even know you.`],
            options => [
                `Well, let's be friends!`,
                [
                    player => [Mood.happy, `Well, let's be friends!`],
                    leadTo(player => (player.skills.fishing.levelForExp < LEVEL ? wantsNoFriend : entrusts(player))),
                ],
                `You're a grumpy little man aren't you?`,
                grumpy,
            ],
        ],
    ],
];
const why: DialogueTree = [
    player => [Mood.neutral, `Why not?`],
    dwarf => [
        Mood.neutral,
        `This is the home of the Mountain Dwarves. How would you like it if I wanted to take a shortcut through your home?`,
    ],
    leadTo(() => shortcut),
];
const isBigger: DialogueTree = [
    player => [Mood.angry, `I'm bigger than you. Let me by!`],
    player => [Mood.angry, `...stumpy.`],
    dwarf => [Mood.angry, `Go away! You're not going to bully your way in HERE!`],
];

const asks: DialogueTree = [
    options => [
        `I was wondering what was down those stairs?`,
        [
            player => [Mood.neutral, `I was just wondering what was down those stairs?`],
            dwarf => [Mood.angry, `You can't go down there!`],
            options => [
                `I didn't want to anyway.`,
                [
                    player => [Mood.neutral, `I didn't want to anyway.`],
                    dwarf => [Mood.neutral, `Good. Because you can't.`],
                    player => [Mood.neutral, `Because I don't want to.`],
                    dwarf => [Mood.neutral, `Because you can't. So that's fine.`],
                    player => [Mood.neutral, `Yes, it is.`],
                    dwarf => [Mood.neutral, `Yes. Fine.`],
                    player => [Mood.neutral, `Absolutely.`],
                    dwarf => [Mood.neutral, `Well then.`],
                    leadTo(() => asks),
                ],
                `Why not?`,
                why,
                `I'm bigger than you. Let me by.`,
                [...isBigger, leadTo(() => asks)],
            ],
        ],
        `I was just stopping to say hello!`,
        [player => [Mood.neutral, `I was just stopping to say hello!`], dwarf => [Mood.neutral, `Hello then.`], leadTo(() => asks)],
        `Do you have a brother?`,
        [
            player => [Mood.neutral, `Do you have a brother?`],
            dwarf => [Mood.angry, `What if I do! It's no business of yours.`],
            leadTo(() => asks),
        ],
    ],
];

const HAVE_YOU_WON: DialogueTree = [dwarf => [Mood.confused, `Have you won yet?`]];
const notYet: DialogueTree = [
    ...HAVE_YOU_WON,
    player => [Mood.sad, `No, not yet.`],
    dwarf => [Mood.happy, `Well don't give up! Maybe old Jack can give you a few tips.`],
];
/** Neither in the pack nor in the bank. */
const hasNoPass = (player: Player): boolean => !player.inventory.has(PASS) && !player.bank.has(PASS);
const ASKS_FOR_PASS = 'I need another competition pass.';
const givesAnother = (player: Player): DialogueTree => [
    player => [Mood.sad, ASKS_FOR_PASS],
    dwarf => [Mood.confused, `Hmmm. It's a good job they sent us spares.`],
    execute(() => givesPass(player)),
    dwarf => [Mood.confused, `There you go. Try not to lose that one.`],
];

const lostPass = (player: Player): DialogueTree => [
    ...HAVE_YOU_WON,
    options => [
        ASKS_FOR_PASS,
        givesAnother(player),
        `No, it takes preparation to win fishing competitions.`,
        [
            player => [Mood.neutral, `No, it takes preparation to win fishing competitions.`],
            dwarf => [Mood.confused, `Maybe that's where we are going wrong when we try fishing?`],
            player => [Mood.neutral, `Probably.`],
            dwarf => [
                Mood.neutral,
                `Maybe we should talk to that old Jack fella near the competition, everyone seemed to be ranting about him.`,
            ],
        ],
    ],
];

const HAS_WON: DialogueTree = [
    ...HAVE_YOU_WON,
    player => [Mood.happy, `Yes I have!`],
    dwarf => [Mood.happy, `Well done! That's brilliant! Do you have the trophy with you?`],
];
const WITHOUT_IT: DialogueTree = [
    player => [Mood.confused, `Uh... I don't have it with me.`],
    dwarf => [Mood.confused, `You'd better go get it then hadn't you?`],
];
/** Whoever has lost the pass too is given another: Bonzo has a trophy to spare, but Morris lets nobody in to him without one (mountain_dwarf.rs2). */
const leftTrophy = (player: Player): DialogueTree => [
    ...HAS_WON,
    ...(hasNoPass(player)
        ? ([options => [ASKS_FOR_PASS, givesAnother(player), `I don't have it with me.`, WITHOUT_IT]] as DialogueTree)
        : WITHOUT_IT),
];
const bringsTrophy: DialogueTree = [
    ...HAS_WON,
    player => [Mood.happy, `Yep, I have it right here!`],
    dwarf => [Mood.happy, `Oh! It's even more shiny and gold than I thought possible...`],
];
const letsIn: DialogueTree = [
    dwarf => [Mood.happy, `You've done us proud. Thank you. I think we can now trust you enough to let you in...`],
    player => [Mood.quiz, `In where?`],
    dwarf => [
        Mood.happy,
        `Why the tunnel of course! You may now come and go freely, avoiding the wolves and dangers of the cold, high mountain. You could even stop in for a beer or two!`,
    ],
    player => [Mood.happy, `Excellent. That will come in most handy.`],
];
/** Recorded, faces and all, of both of them (OSRS 3250 t4671, 3251 t1252). */
const welcomes: DialogueTree = [
    dwarf => [Mood.happy, `Welcome, oh great Fishing Champion! Feel free to pop by and use our tunnel any time.`],
    player => [Mood.happy, `Thank you, I think I'll stop by for a beer one day.`],
];

const REACH_OF_A_WORD = 5;
/** What is left to say once the scroll is shut, if both are still there. */
const goesOnAfterScroll = (player: Player, npc: Npc): void => {
    void player.showWhenFree(
        () => {
            if (npc.exists && npc.position.withinInteractionDistance(player.position, REACH_OF_A_WORD)) {
                void dialogue([player, { npc, key: 'dwarf' }], letsIn);
            }
        },
        { wait: 0 },
    );
};

export const talkToDwarf = async ({ player, npc }: Pick<NpcInteractionAction, 'player' | 'npc'>): Promise<void> => {
    const talks = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'dwarf' }], tree);
    switch (stageOf(player)) {
        case Stage.notStarted:
            await talks([dwarf => [Mood.angry, `Hmmph. What do you want?`], leadTo(() => asks)]);
            break;
        case Stage.hasPass:
        case Stage.fishesByWillow:
        case Stage.fishesByPipes:
            await talks(hasNoPass(player) ? lostPass(player) : notYet);
            break;
        case Stage.hasWon:
            if (!player.inventory.has(TROPHY)) {
                await talks(leftTrophy(player));
            } else if ((await talks(bringsTrophy)) && stageOf(player) === Stage.hasWon && player.removeFirstItem(TROPHY) !== -1) {
                player.setQuestProgress(QUEST_ID, 'complete');
                goesOnAfterScroll(player, npc);
            }
            break;
        default:
            await talks(welcomes);
    }
};

/** One more trophy, once they have theirs. */
export const givesAnotherTrophy = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    if (!isDone(player)) {
        await talkToDwarf({ player, npc });
        return;
    }
    const heard = await dialogue(
        [player, { npc, key: 'dwarf' }],
        [dwarf => [Mood.happy, `Well you already gave me one, but I won't say no to another, thank you kindly!`]],
    );
    if (heard) {
        player.removeFirstItem(TROPHY);
    }
};

/**
 * The stairs at either end, and where they lead. Down to 2876,9878 as recorded, the tick after one gets there, without a word (OSRS 3250 t8809); the
 * others are Lost City 377's, which has that tile too.
 */
export const STAIRS: Record<number, Position> = {
    55: new Position(2820, 9882, 0),
    57: new Position(2876, 9878, 0),
    54: new Position(2820, 3486, 0),
    56: new Position(2877, 3482, 0),
};
const goesBy = async (player: Player, object: ObjectInteractionAction['object']): Promise<void> => {
    if (await waitsThere(player, 0)) {
        player.teleport(STAIRS[object.objectId].copy());
    }
};
export const goesUpStairs = ({ player, object }: ObjectInteractionAction): Promise<void> => goesBy(player, object);

/** UNVERIFIED (MF-195): what the dwarf says of the stairs is Lost City's alone. A film of somebody trying them would settle it. */
const halt: DialogueTree = [
    dwarf => [Mood.angry, `Hoi there! Halt!`],
    dwarf => [Mood.angry, `You can't come in here!`],
    options => [
        `Why not?`,
        why,
        `Oh, sorry, I hadn't realised it was private.`,
        [player => [Mood.neutral, `Oh, sorry, I hadn't realised it was private.`]],
        `I'm bigger than you. Let me by!`,
        isBigger,
    ],
];
export const goesDownStairs = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (isDone(player)) {
        await goesBy(player, object);
        return;
    }
    // The one of these stairs, wherever he has strolled to: the other is on the far side of the mountain
    const awayFrom = ({ position }: Npc): number => Math.hypot(position.x - object.x, position.y - object.y);
    const [npc] = DWARVES.flatMap(key => activeWorld.findNpcsByKey(key, player.instance.instanceId))
        .filter(each => each.exists)
        .sort((one, other) => awayFrom(one) - awayFrom(other));
    if (!npc) {
        return;
    }
    if (stageOf(player) === Stage.notStarted) {
        await dialogue([player, { npc, key: 'dwarf' }], halt);
    } else {
        await talkToDwarf({ player, npc });
    }
};
