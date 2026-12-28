import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { KEY, Stage, does, hasDone, owns, stageOf } from './stages';

/** Gunnjorn of the Barbarian Outpost's course, Larrissa's cousin, who has her spare key: gunnjorn.rs2. */
export const GUNNJORN = 'rs:gunnjorn';

const OF_HIS_COURSE: DialogueTree = [
    gunnjorn => [Mood.happy, `The best way to train, is to go round the course in a clockwise direction.`],
];

const handsOver = (player: Player): DialogueTree => {
    const isLost = hasDone(player, 'hasHadKey');
    if (!player.inventory.hasSpace()) {
        return isLost
            ? [gunnjorn => [Mood.neutral, `Well, I would give you another, but apparently you don't have any room.`]]
            : [gunnjorn => [Mood.neutral, `Well, I would give you the key, but apparently you don't have any room.`]];
    }
    return [
        execute(() => {
            does(player, 'hasHadKey');
            player.giveItem(KEY);
        }),
        leadTo(() =>
            isLost ? [gunnjorn => [Mood.neutral, `No problem. Here you go.`]] : [gunnjorn => [Mood.neutral, `Sure. Here you go.`]],
        ),
    ];
};

export const talkToGunnjorn: npcInteractionActionHandler = async ({ player, npc }) => {
    const isShutOut = stageOf(player) >= Stage.started && !hasDone(player, 'doorUnlocked');
    const had = hasDone(player, 'hasHadKey');
    const wants: DialogueTree = !had
        ? [
              player => [Mood.quiz, `Hi, are you called Gunnjorn?`],
              gunnjorn => [Mood.neutral, `Why, indeed I am. I own this agility course, it can be very dangerous!`],
              player => [Mood.neutral, `Yeah, that's great. Anyway, I understand you have a cousin named Larrissa who gave you a key...?`],
              gunnjorn => [
                  Mood.neutral,
                  `Yes, she did! How do you know of this? She said she probably wouldn't need it, but gave it to me for safe keeping just in case.`,
              ],
              player => [
                  Mood.neutral,
                  `Well, something has happened at the lighthouse, and she has been locked out. I need you to give me her key.`,
              ],
              leadTo(handsOver),
          ]
        : [player => [Mood.sad, `Hello again, Gunnjorn. I'm afraid I've lost that key you gave me.`], leadTo(handsOver)];
    await dialogue(
        [player, { npc, key: 'gunnjorn' }],
        [
            gunnjorn => [
                Mood.happy,
                `Haha welcome to my obstacle course. Have fun, but remember this isn't a child's playground. People have died here.`,
            ],
            leadTo(() => (isShutOut && !(had && owns(player, KEY)) ? wants : OF_HIS_COURSE)),
        ],
    );
};
