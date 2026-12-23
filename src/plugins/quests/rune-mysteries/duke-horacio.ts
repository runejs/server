import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { QUEST_ID, Stage, ownsAnywhere, stageOf } from './stages';

/**
 * Duke Horacio, from 2004scape's duke_horacio.rs2: the start of Rune Mysteries and a word about money. His Dragon Slayer
 * option (the anti-dragon shield) comes with that quest. Recording 1718 has his greeting and three options as here.
 */
const TALISMAN = 'rs:air_talisman';

const money: DialogueTree = [
    player => [Mood.quiz, `Where can I find money?`],
    duke => [Mood.neutral, `I've heard that the blacksmiths are prosperous amongst the peasantry. Maybe you could try your hand at that?`],
];

const start = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Have you any quests for me?`],
    duke => [Mood.neutral, `Well, it's not really a quest but I recently discovered this strange talisman.`],
    duke => [
        Mood.neutral,
        `It seems to be mystical and I have never seen anything like it before. Would you take it to the head wizard at`,
    ],
    duke => [
        Mood.neutral,
        `the Wizards' Tower for me? It's just south-west of here and should not take you very long at all. I would be awfully grateful.`,
    ],
    options => [
        `Sure, no problem.`,
        [
            player => [Mood.happy, `Sure, no problem.`],
            execute(() => player.setQuestProgress(QUEST_ID, Stage.started)),
            duke => [Mood.happy, `Thank you very much, stranger. I am sure the head wizard will reward you for such an interesting find.`],
            execute(() => giveOrDrop(player, { itemId: gameId(TALISMAN), amount: 1 })),
            text => `The Duke hands you an @blu@air talisman.`,
        ],
        `Not right now.`,
        [
            player => [Mood.neutral, `Not right now.`],
            duke => [
                Mood.sad,
                `As you wish, stranger, although I have this strange feeling that it is important. Unfortunately, I cannot leave my castle unattended.`,
            ],
        ],
    ],
];

const onlyTask: DialogueTree = [
    duke => [
        Mood.neutral,
        `The only task remotely approaching a quest is the delivery of that talisman I gave you to the head wizard of the Wizards' Tower,`,
    ],
    duke => [
        Mood.neutral,
        `south-west of here. I suggest you deliver it to him as soon as possible. I have the oddest feeling that it is important...`,
    ],
];

const lostTalisman = (player: Player): DialogueTree => [
    duke => [Mood.neutral, `Did you speak to the head wizard for me yet, adventurer?`],
    player => [Mood.neutral, `No, I lost that talisman that you gave me.`],
    duke => [
        Mood.neutral,
        `Ah, that would explain it. One of my servants found this outside, and it seemed too much of a coincidence that more than one strange`,
    ],
    duke => [
        Mood.neutral,
        `object would appear on my land in such a short period of time. Please take this to the head wizard at the Wizards' Tower, south-west of here, and don't lose it this time.`,
    ],
    execute(() => giveOrDrop(player, { itemId: gameId(TALISMAN), amount: 1 })),
    text => `The Duke hands you an @blu@air talisman.`,
];

/**
 * 2004scape's duke_rune_mysteries_in_progress (no question from the player). It gives a new talisman to anyone
 * without one at any stage; here only before Sedridor has had it, so the Duke is not a free source of air talismans
 * once it is delivered.
 */
const underWay = (player: Player): DialogueTree =>
    stageOf(player) === Stage.started && !ownsAnywhere(player, TALISMAN) ? lostTalisman(player) : onlyTask;

const quests = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage === Stage.notStarted) {
        return start(player);
    }
    if (stage === 'complete') {
        return [player => [Mood.neutral, `Have you any quests for me?`], duke => [Mood.neutral, `No, all is well for me.`]];
    }
    return underWay(player);
};

/**
 * Other quests' choices in his menu, ahead of his own (Dragon Slayer's shield, which 2004scape's duke_horacio.rs2 puts
 * first): each quest gives its choice for the player, or none.
 */
/** A menu choice for the player, its text then what follows, or nothing. */
export type DukeChoice = [] | [string, DialogueTree];

const otherChoices = new Map<string, (player: Player) => DukeChoice>();

/** Adds a quest's choice to the Duke's menu (once per quest). */
export const offerAtDuke = (questId: string, choice: (player: Player) => DukeChoice): void => {
    otherChoices.set(questId, choice);
};

export const talkToDuke: npcInteractionActionHandler = ({ player, npc }) => {
    dialogue(
        [player, { npc, key: 'duke' }],
        [
            duke => [Mood.neutral, `Greetings. Welcome to my castle.`],
            options => [
                ...[...otherChoices.values()].flatMap(choice => choice(player)),
                `Have you any quests for me?`,
                quests(player),
                `Where can I find money?`,
                money,
            ],
        ],
    );
};
