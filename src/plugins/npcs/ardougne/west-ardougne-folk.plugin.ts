import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * West Ardougne's townsfolk who talk the same to everyone, by the plan's order, the moods from Lost City 377's scripts:
 *
 * - The children (355, 356): Transcript:Child (rev 15031484) = child.rs2. The transcript's other line, to a player in
 *   full mourner gear, is not in Lost City's script and the gear it means is not spelled out: needs-source.
 * - The priest (358): no transcript, so priest.rs2.
 * - Carla: Transcript:Carla (rev 15031553), before Song of the Elves, = carla.rs2.
 * - The mourners in brown (347, 348): no transcript, so mourner.rs2's "Stand back citizen, do not approach me."
 * - The training camp guard (344): no transcript (Transcript:Guard is Falador's), so Lost City 377's
 *   combat_training_camp.rs2, which differs from 289's.
 */
const say =
    (tree: DialogueTree, key: string): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        await dialogue([player, { npc, key }], tree);
    };

const CHILD: DialogueTree = [player => [Mood.neutral, `Hello there.`], child => [Mood.neutral, `I'm not allowed to speak with strangers.`]];

const PRIEST: DialogueTree = [
    player => [Mood.neutral, `Hello there.`],
    priest => [Mood.sad, `I wish there was more I could do for these people.`],
];

const CARLA: DialogueTree = [
    player => [Mood.happy, `Hello.`],
    carla => [Mood.sad, `Oh, hello.`],
    player => [Mood.quiz, `You seem upset... What's wrong?`],
    carla => [Mood.sad, `My son fell ill with the plague...`],
    player => [Mood.sad, `That's awful, I'm sorry.`],
    carla => [Mood.sad, `It would be easier to cope with if I could have spent his last few days with him.`],
    player => [Mood.quiz, `Why didn't you?`],
    carla => [
        Mood.sad,
        `Those mourners came and whisked him away. He didn't even seem that ill, I thought it was a common cold... But the mourners said that he was infected and had to be taken away.`,
    ],
    carla => [Mood.sad, `Two days later the mourners returned and told me he had died.`],
    player => [Mood.sad, `Again, I'm sorry. Life can be harsh.`],
    options => [
        `Where did the plague come from?`,
        [
            player => [Mood.quiz, `Where did the plague come from?`],
            carla => [
                Mood.angry,
                `It's down to King Tyras. He and his men brought the plague here from the west, and then left us to suffer. One day he'll pay for what he's done!`,
            ],
        ],
        `Have there been many victims of the plague?`,
        [
            player => [Mood.quiz, `Have there been many victims of the plague?`],
            carla => [
                Mood.sad,
                `You could say that... I've heard reports that half of West Ardougne is infected! Many have lost friends and family...`,
            ],
            player => [Mood.quiz, `It sounds an awful way to live.`],
            carla => [
                Mood.sad,
                `People are very depressed and scared. I've never met anyone fully infected though. I suppose we should be grateful to the mourners for that.`,
            ],
        ],
        `I hope things get easier for you.`,
        [player => [Mood.sad, `I hope things get easier for you.`], carla => [Mood.sad, `Me too...`]],
    ],
];

const MOURNER: DialogueTree = [mourner => [Mood.neutral, `Stand back citizen, do not approach me.`]];

const CAMP_GUARD: DialogueTree = [player => [Mood.happy, `Hello there.`], guard => [Mood.angry, `What do you want - leave us be!`]];

const hook = (npcs: string | string[], tree: DialogueTree, key: string) => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    handler: say(tree, key),
});

export default {
    pluginId: 'rs:west_ardougne_folk',
    hooks: [
        hook(['rs:child', 'rs:child:356'], CHILD, 'child'),
        hook('rs:priest:358', PRIEST, 'priest'),
        hook('rs:carla', CARLA, 'carla'),
        hook(['rs:mourner', 'rs:mourner:348'], MOURNER, 'mourner'),
        hook('rs:guard:4', CAMP_GUARD, 'guard'),
    ],
};
