import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { speaksOfPass } from '@plugins/quests/underground-pass/king';
import { QUEST_ID, Stage, isDone, stageOf } from './stages';

/** King Lathas, who owns up. Whoever does not hear him out has not done the quest, and may ask him again (Lost City 377). */

const DONT_UNDERSTAND = `I don't understand...`;
const WASTED = `Well I've wasted enough of my time here.`;
const isAccused = (hearsHimOut: () => void): DialogueTree => [
    player => [Mood.quiz, `I assume that you are the King of East Ardougne?`],
    king => [Mood.angry, `You assume correctly, but where do you get such impertinence.`],
    player => [Mood.neutral, `I get it from finding out that the plague is a hoax.`],
    king => [Mood.confused, `A hoax? I've never heard such a ridiculous thing...`],
    player => [Mood.neutral, `I have evidence, from Guidor of Varrock.`],
    king => [Mood.neutral, `Ah... I see. Well then you are right about the plague. But I did it for the good of my people.`],
    player => [Mood.quiz, `When is it ever good to lie to people like that?`],
    king => [Mood.sad, `When it protects them from a far greater danger, a fear too big to fathom.`],
    options => [
        DONT_UNDERSTAND,
        [
            player => [Mood.confused, DONT_UNDERSTAND],
            king => [
                Mood.sad,
                `Their King, Tyras, journeyed out to the West on a voyage of discovery. But he was captured by the Dark Lord.`,
            ],
            king => [
                Mood.sad,
                `The Dark Lord agreed to spare his life, but only on one condition... That he would drink from the Chalice of Eternity.`,
            ],
            player => [Mood.quiz, `So what happened?`],
            king => [
                Mood.sad,
                `The chalice corrupted him. He joined forces with the Dark Lord, the embodiment of pure evil, banished all those years ago...`,
            ],
            king => [Mood.sad, `And so I erected this wall, not just to protect my people, but to protect all the people of RuneScape.`],
            king => [Mood.sad, `Now, with the King of West Ardougne, the Dark Lord has an ally on the inside.`],
            king => [Mood.sad, `So I'm sorry that I lied about the plague. I just hope that you can understand my reasons.`],
            player => [Mood.quiz, `Well at least I know now, but what can we do about it?`],
            king => [
                Mood.neutral,
                `Nothing at the moment, I'm waiting for my scouts to come back. They will tell us how we can get through the mountains.`,
            ],
            king => [Mood.quiz, `When this happens, can I count on your support?`],
            player => [Mood.neutral, `Absolutely!`],
            king => [Mood.happy, `Thank the gods! I give you permission to use my training area.`],
            king => [Mood.happy, `It's located just to the north west of Ardougne, there you can prepare for the challenge ahead.`],
            player => [Mood.quiz, `Ok. There's just one thing I don't understand, how do you know so much about King Tyras?`],
            king => [Mood.sad, `How could I not do? He was my brother.`],
            execute(hearsHimOut),
        ],
        WASTED,
        [player => [Mood.angry, WASTED], king => [Mood.neutral, `No time is ever wasted, thanks for all you've done.`]],
    ],
];

/** Once he has owned up he speaks of what his scouts have found, which is Underground Pass. */
export const talkToLathas: npcInteractionActionHandler = async action => {
    const { player, npc } = action;
    if (isDone(player)) {
        await speaksOfPass(action);
        return;
    }
    if (stageOf(player) !== Stage.toldElena) {
        player.sendMessage('The king is too busy to talk.');
        return;
    }
    let isHeardOut = false;
    await dialogue(
        [player, { npc, key: 'king' }],
        isAccused(() => {
            isHeardOut = true;
        }),
    );
    if (isHeardOut && player.inWorld && !isDone(player)) {
        player.setQuestProgress(QUEST_ID, 'complete');
    }
};
