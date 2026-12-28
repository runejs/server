import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, isDone, stageOf, stateOf, update } from './stages';

/** The professor's assistant: observatory_assistant.rs2. */
export const ASSISTANT = 'rs:observatory_assistant';
const WINE = 'rs:wine';

const MEETS: DialogueTree = [
    assistant => [Mood.neutral, `Hello wanderer.\nDo you require any assistance?`],
    options => [
        `Yes, what do you two do here?`,
        [
            player => [Mood.quiz, `Yes, what do you two do here?`],
            assistant => [Mood.happy, `Glad you ask. This is the Observatory reception.`],
            assistant => [Mood.happy, `Up on the cliff is the Observatory dome,\nfrom which you can view the heavens.`],
            assistant => [Mood.sad, `That is, before the telescope was damaged by those monsters outside...`],
        ],
        `No, just looking around thanks.`,
        [
            player => [Mood.happy, `No, just looking around thanks.`],
            assistant => [Mood.happy, `Okay, just don't break anything.\nIf you need any help, let me know.`],
            text => `The assistant continues with his work.`,
        ],
        `Can I have a look through that telescope?`,
        [
            player => [Mood.quiz, `Can I have a look through that telescope?`],
            assistant => [Mood.neutral, `You can. You won't see much though.`],
            player => [Mood.quiz, `And that's because?`],
            assistant => [Mood.neutral, `Just talk to the professor. He'll fill you in.`],
        ],
    ],
];

const helps = (trouble: string, answer: DialogueTree): DialogueTree => [
    assistant => [Mood.quiz, `How can I help you?`],
    options => [
        trouble,
        answer,
        `I don't need any help, thanks.`,
        [
            player => [Mood.happy, `I don't need any help, thanks.`],
            assistant => [Mood.happy, `Oh, okay then if you are sure.`],
            text => `The assistant continues with his work.`,
        ],
    ],
];

const TALKS: Record<number, DialogueTree> = {
    [Stage.notStarted]: MEETS,
    [Stage.needsPlanks]: helps(`I can't find any planks!`, [
        player => [Mood.quiz, `I can't find any planks!`],
        assistant => [
            Mood.neutral,
            `I understand planks can be found at the barbarian outpost, to the north east of Ardougne. You will probably have to trek over there to find some...`,
        ],
    ]),
    [Stage.needsBronze]: helps(`I can't see any bronze around.`, [
        player => [Mood.quiz, `I can't see any bronze around.`],
        assistant => [Mood.neutral, `You'll need to use tin and copper ore on a furnace\nto produce this metal.`],
    ]),
    [Stage.needsGlass]: helps(`I'm having problems getting glass.`, [
        player => [Mood.quiz, `I'm having problems getting glass.`],
        assistant => [Mood.quiz, `Don't you know how to make glass?`],
        assistant => [Mood.neutral, `Unfortunately we dont have those skills.\nI remember reading about that somewhere...`],
    ]),
    [Stage.needsMould]: helps(`I can't find the lens mould.`, [
        player => [Mood.quiz, `I can't find the lens mould.`],
        assistant => [Mood.quiz, `Can't you find the mould?`],
        assistant => [Mood.neutral, `I'm sure I heard one of those goblins talking about it...\nI bet they have hidden it somewhere.`],
    ]),
    [Stage.needsLens]: helps(`I can't make the lens!`, [
        player => [Mood.sad, `I can't make the lens!`],
        assistant => [Mood.neutral, `Crafting objects like this requires skill.\nYou may need to practice more first...`],
    ]),
    // Old School's words for it, less the way there, which that game's rework changed: by Lost City's author no more than likely
    [Stage.mayLook]: [
        player => [Mood.neutral, `Hello again.`],
        assistant => [Mood.happy, `Ah, it's the telescope repairman! The professor is waiting for you in the Observatory.`],
    ],
};

const thanks = (player: Player): DialogueTree =>
    stateOf(player).hadWine
        ? [assistant => [Mood.happy, `Thanks again.`]]
        : [
              assistant => [Mood.happy, `Well, hello again.\nThanks for helping out the professor.`],
              assistant => [Mood.happy, `You've made my life much easier!\nHave a drink on me!`],
              execute(() => {
                  update(player, { hadWine: true });
                  giveOrDrop(player, { itemId: gameId(WINE), amount: 1 });
              }),
              item => [WINE, `The assistant gives you some wine.`, { scale: 250, y: 32 }],
              player => [Mood.happy, `Thanks very much.`],
          ];

export const talkToAssistant = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue([player, { npc, key: 'assistant' }], isDone(player) ? thanks(player) : TALKS[stageOf(player)]);
};
