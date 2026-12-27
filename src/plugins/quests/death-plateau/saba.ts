import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, WayUp, comesFrom, isDone, stageOf, wayUpOf } from './stages';

/** Saba, the hermit in his cave: death_saba.rs2. */
const LAST_NIGHT = `I'm looking for the guard that was on last night.`;
const ANOTHER_WAY = `Do you know of another way up Death Plateau?`;

const ofTheTrolls = (...rest: DialogueTree): DialogueTree => [
    player => [Mood.neutral, `Hello.`],
    saba => [Mood.neutral, `Have you got rid of those pesky trolls yet?`],
    ...rest,
];

const says = (player: Player): DialogueTree => {
    if (isDone(player)) {
        return ofTheTrolls(
            player => [
                Mood.neutral,
                `They will be gone soon! The Imperial Guard will use a secret way that starts from the back of the Sherpa's hut to destroy the troll camp!`,
            ],
            saba => [Mood.happy, `I shall have peace again at last!`],
            saba => [Mood.angry, `If those pesky humans don't start trampling all over Death Plateau again that is!`],
        );
    }
    if (stageOf(player) === Stage.notStarted) {
        return [player => [Mood.happy, `Hello!`], saba => [Mood.angry, `Why won't people leave me alone?!`]];
    }
    if (wayUpOf(player) >= WayUp.metTenzing) {
        return ofTheTrolls(
            player => [Mood.confused, `I'm working on it!`],
            saba => [Mood.angry, `Grr!`],
        );
    }
    if (wayUpOf(player) === WayUp.heardOfSherpa) {
        return ofTheTrolls(
            player => [Mood.confused, `Where did you say this Sherpa was?`],
            saba => [Mood.angry, `I dunno but he must live around here somewhere!`],
        );
    }
    return [
        player => [Mood.happy, `Hello!`],
        saba => [Mood.angry, `What?!`],
        options => [
            LAST_NIGHT,
            [player => [Mood.neutral, LAST_NIGHT], saba => [Mood.angry, `Who?!`], saba => [Mood.angry, `Buzz off!`]],
            ANOTHER_WAY,
            [
                player => [Mood.neutral, ANOTHER_WAY],
                saba => [Mood.angry, `Why would I want to go up there? I just want to be left in peace!`],
                saba => [
                    Mood.angry,
                    `It used to be just humans trampling past my cave and making a racket. Now there's those blasted trolls too! Not only do they stink and argue with each other loudly but they are always fighting the humans.`,
                ],
                saba => [Mood.angry, `I just want to be left in peace!`],
                player => [Mood.shifty, `Ah... I might be able to help you.`],
                saba => [Mood.angry, `How?!`],
                player => [
                    Mood.neutral,
                    `I'm trying to help the...er...humans to reclaim back Death Plateau. If you help me then at least you'd be rid of the trolls.`,
                ],
                saba => [Mood.angry, `Hmph.`],
                saba => [Mood.confused, `Let me see...`],
                saba => [
                    Mood.neutral,
                    `I've only been up Death Plateau once to complain about the noise but those pesky trolls started throwing rocks at me!`,
                ],
                execute(() => comesFrom(player, WayUp.unknown, WayUp.heardOfSherpa)),
                saba => [
                    Mood.neutral,
                    `Before the trolls came there used to be a nettlesome Sherpa that took humans exploring or something equally stupid. Perhaps he'd know another way.`,
                ],
                player => [Mood.neutral, `Where does this Sherpa live?`],
                saba => [Mood.angry, `I don't know but it can't be far as he used to be around all the time!`],
            ],
            `Nothing, sorry!`,
            [player => [Mood.confused, `Nothing, sorry!`]],
        ],
    ];
};

export const talkToSaba: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'saba' }], says(player));
};
