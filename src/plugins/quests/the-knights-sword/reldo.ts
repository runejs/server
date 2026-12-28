import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { carriesLetterTo } from '@plugins/npcs/draynor/wise-old-man/favours';
import { deliversLetter } from '@plugins/npcs/draynor/wise-old-man/letters';
import { Mood } from '@plugins/quests/mesanim';
import { arravReldoBranches } from '@plugins/quests/shield-of-arrav/reldo-branch';
import { Stage, setStage, stageOf } from './stages';

/**
 * Reldo, the palace librarian in Varrock: 2004scape's reldo.rs2. He is in more than one quest, so his menu is built
 * from the branches each quest offers the player now, after the two lines he always has. Shield of Arrav's read-book
 * conversation, which he opens with in place of the menu, is that quest's own hook ahead of these.
 */

/** A choice in Reldo's menu: its text, and what follows. */
type Branch = [string, DialogueTree];

const trade: Branch = [
    `Do you have anything to trade?`,
    [
        player => [Mood.quiz, `Do you have anything to trade?`],
        reldo => [Mood.neutral, `Only knowledge.`],
        player => [Mood.quiz, `How much do you want for that then?`],
        reldo => [Mood.laugh, `No, sorry, that was just my little joke. I'm not the trading type.`],
        player => [Mood.neutral, `Ah well.`],
    ],
];

const whatDoYouDo: Branch = [
    `What do you do?`,
    [
        player => [Mood.quiz, `What do you do?`],
        reldo => [Mood.neutral, `I am the palace librarian.`],
        player => [Mood.neutral, `Ah. That's why you're in the library then.`],
        reldo => [Mood.neutral, `Yes.`],
        reldo => [
            Mood.neutral,
            `Although I would probably be in here even if I didn't work here. I like reading. Someday I hope to catalogue all of the information stored in these books so all may read it.`,
        ],
    ],
];

/** The Knight's Sword: what he knows of the Imcando, asked while the squire's errand has just begun. */
const imcando = (player: Player): Branch => [
    `What do you know about the Imcando dwarves?`,
    [
        player => [Mood.quiz, `What do you know about the Imcando dwarves?`],
        reldo => [Mood.neutral, `The Imcando dwarves, you say?`],
        reldo => [
            Mood.neutral,
            `Ah yes... for many hundreds of years they were the world's most skilled smiths. They used secret smithing knowledge passed down from generation to generation.`,
        ],
        reldo => [
            Mood.neutral,
            `Unfortunately, about a century ago, the once thriving race was wiped out during the barbarian invasions of that time.`,
        ],
        player => [Mood.quiz, `So are there any Imcando left at all?`],
        reldo => [
            Mood.neutral,
            `I believe a few of them survived, but with the bulk of their population destroyed their numbers have dwindled even further.`,
        ],
        reldo => [
            Mood.neutral,
            `I believe I remember a couple living in Asgarnia near the cliffs on the Asgarnian southern peninsula, but they DO tend to keep to themselves.`,
        ],
        reldo => [
            Mood.neutral,
            `They tend not to tell people that they're the descendants of the Imcando, which is why people think that the tribe has died out totally, but you may well have more luck talking to them if you bring them some`,
        ],
        reldo => [Mood.neutral, `redberry pie. They REALLY like redberry pie.`],
        execute(() => setStage(player, Stage.spokenReldo)),
    ],
];

/** The quests' own choices after his two standing ones: Shield of Arrav's, then The Knight's Sword's. */
const questBranches = (player: Player): Branch[] => [
    ...arravReldoBranches(player),
    ...(stageOf(player) === Stage.started ? [imcando(player)] : []),
];

export const talkToReldo: npcInteractionActionHandler = async ({ player, npc }) => {
    const letter = `The Wise Old Man of Draynor Village sent you this message.`;
    let givesLetter = false;
    const branches = [
        ...(carriesLetterTo(player, 'reldo') ? [[letter, [execute(() => (givesLetter = true))]] as Branch] : []),
        trade,
        whatDoYouDo,
        ...questBranches(player),
    ];
    await dialogue([player, { npc, key: 'reldo' }], [reldo => [Mood.neutral, `Hello stranger.`], options => branches.flat()]);
    if (givesLetter) {
        await deliversLetter(player, npc, 'reldo');
    }
};
