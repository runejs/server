import { PASS } from '@engine/action/hook/action-hook';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { MOULD, NOTES, Stage, goesFrom, stageOf } from './stages';

/** Nulodion the cannon engineer, while the quest wants something of him. Before and after it he is the multicannon's (combat/multicannon). */
const explains = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hello there.`],
    nulodion => [Mood.quiz, `Can I help you?`],
    player => [Mood.neutral, `Captain Lawgof sent me. He's having trouble with his cannon.`],
    nulodion => [Mood.shock, `Of course, we forgot to send the ammo mould!`],
    player => [Mood.quiz, `It fires mould?`],
    nulodion => [
        Mood.neutral,
        `Don't be silly - the ammo's made by using a mould. Here, take these to him. The instructions explain everything.`,
    ],
    leadTo(player =>
        player.inventory.getOpenSlotCount() < [MOULD, NOTES].length
            ? [
                  nulodion => [
                      Mood.neutral,
                      `You can't take these things unless you free up some space in your inventory. I suggest you visit a bank and then come back to talk to me.`,
                  ],
              ]
            : [
                  execute(() => {
                      goesFrom(player, Stage.seeksNulodion, Stage.hasNotes);
                      player.giveItem(NOTES);
                      player.giveItem(MOULD);
                      player.sendMessage('The Cannon Engineer gives you some notes and a mould.');
                  }),
                  player => [Mood.happy, `That's great, thanks.`],
                  nulodion => [Mood.happy, `Thank you, adventurer. The Dwarf Black Guard will remember this.`],
              ],
    ),
];

const givesAnother = (player: Player, itemKey: string, line: string) =>
    execute(() => {
        giveOrDrop(player, { itemId: gameId(itemKey), amount: 1 });
        player.sendMessage(line);
    });

const awaitsCaptain = (player: Player): DialogueTree => {
    const greets: DialogueTree = [player => [Mood.neutral, `Hello again.`]];
    if (!player.inventory.has(NOTES)) {
        return [
            ...greets,
            player => [Mood.sad, `I've lost the notes.`],
            nulodion => [Mood.neutral, `Here, take these...`],
            givesAnother(player, NOTES, 'The Cannon Engineer gives you some more notes.'),
        ];
    }
    if (!player.inventory.has(MOULD)) {
        return [
            ...greets,
            player => [Mood.sad, `I've lost the cannonball mould.`],
            nulodion => [Mood.sad, `Deary me, you are trouble. Here, take this one.`],
            givesAnother(player, MOULD, 'The Cannon Engineer gives you another mould.'),
        ];
    }
    return [
        ...greets,
        nulodion => [Mood.quiz, `So has the Captain figured out how to work the cannon yet?`],
        player => [Mood.neutral, `Not yet, but I'm sure he will.`],
        nulodion => [Mood.neutral, `If you can get those items to him it'll be a great help.`],
    ];
};

export const talkToNulodion: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (stage !== Stage.seeksNulodion && stage !== Stage.hasNotes) {
        return PASS;
    }
    await dialogue([player, { npc, key: 'nulodion' }], stage === Stage.seeksNulodion ? explains(player) : awaitsCaptain(player));
};

export const NULODIONS_DOOR = 3;
const LEAF = 1532;
/** Locked until the Captain has sent them (Lost City 377, 2009scape); from within it opens to anybody, which is ours. */
export const opensNulodionsDoor = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const goesIn = onDoorAxis(player, object);
    if (goesIn && stageOf(player) < Stage.seeksNulodion) {
        player.sendMessage('The door is locked.');
        return;
    }
    await walkThroughDoor(player, object, LEAF, goesIn);
};
