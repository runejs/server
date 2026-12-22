import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Four of the Knights of the Round Table, as before Merlin's Crystal: the OSRS wiki's Transcript:Sir Lucan (rev 15255908), Sir
 * Palomedes (15255909), Sir Pelleas (15078957) and Sir Tristram (15255907), which Lost City 377's scripts match; the moods are the
 * scripts'.
 */
export default {
    pluginId: 'rs:camelot_knights',
    hooks: [
        plainTalk('rs:sir_lucan', [
            npc => [Mood.happy, `Hello there adventurer.`],
            player => [Mood.neutral, `I'm looking for a quest...`],
            npc => [Mood.happy, `Talk to the King then adventurer. He is always looking for men of bravery to aid him in his actions.`],
        ]),
        plainTalk('rs:sir_palomedes', [
            npc => [Mood.happy, `Hello there adventurer, what do you want of me?`],
            player => [Mood.neutral, `I'd like some advice on finding a quest.`],
            npc => [
                Mood.happy,
                `I do not know of any myself... but it would perhaps be worth your while asking the King if he has any tasks for you.`,
            ],
        ]),
        plainTalk('rs:sir_pelleas', [
            npc => [Mood.happy, `Greetings to the court of King Arthur!`],
            player => [Mood.neutral, `Hello. I'm looking for a quest. Who should I talk to?`],
            npc => [Mood.neutral, `King Arthur will let you know. I believe he has a quest at the moment.`],
        ]),
        plainTalk('rs:sir_tristram', [
            npc => [Mood.happy, `Hail Arthur, King of the Britons!`],
            player => [Mood.quiz, `Um... Hello.`],
            player => [Mood.neutral, `I'm looking for adventure! More specifically, some sort of quest.`],
            npc => [Mood.confused, `...Then hail Arthur, King of Britons, like I just said.`],
            player => [Mood.neutral, `Oh. Ok.`],
            player => [Mood.neutral, `I thought you just had a weird way of saying hello is all.`],
        ]),
    ],
};
