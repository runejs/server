import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { turnOn } from '@plugins/combat/core/turn-on';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The Observatory's professor and his assistant, and the dead by the grave of Scorpius, to somebody who has not begun the Observatory Quest: Lost City
 * 377's scripts of quest_itgronigen. Whether to help the professor is the quest's to ask, and his lessons in finding a treasure are the trails'.
 *
 * UNVERIFIED (MF-186): the professor's and the assistant's words. 377's writers had the professor's from RuneScape Classic; OSRS has others, with things of
 * its own among them. A film of 2006 of either would settle it.
 */
export default {
    pluginId: 'rs:before_the_observatory_quest',
    hooks: [
        plainTalk('rs:observatory_professor', [
            npc => [Mood.neutral, `Hello adventurer. What brings you to these parts?`],
            options => [
                `I am lost!!!`,
                [
                    player => [Mood.sad, `I am lost!!!`],
                    npc => [Mood.neutral, `Lost? It must have been those gnomes that led you astray.`],
                    npc => [Mood.neutral, `Head north-east to find the city of Ardougne.`],
                    player => [Mood.neutral, `I'm sure I'll find the way.`],
                    player => [Mood.happy, `Thanks for all your help.`],
                    npc => [Mood.neutral, `No problem at all. Come and visit again!`],
                    text => `The professor carries on with his studies.`,
                ],
                `I'd like to have a look through that telescope.`,
                [
                    player => [Mood.neutral, `I'd like to have a look through that telescope.`],
                    npc => [Mood.neutral, `So would I!`],
                    npc => [Mood.sad, `The trouble is, its not working.`],
                    player => [Mood.quiz, `What do you mean?`],
                    npc => [Mood.neutral, `Did you see those houses outside?`],
                    player => [Mood.neutral, `Up on the hill? Yes, I've seen them.`],
                    npc => [Mood.neutral, `It's a family of goblins.`],
                    npc => [Mood.sad, `Since they moved here they have caused nothing but trouble.`],
                    npc => [Mood.neutral, `Last week, my telescope was tampered with.`],
                    npc => [Mood.angry, `Now, parts need replacing before it can be used again.`],
                    npc => [Mood.quiz, `Err, I don't suppose you would be willing to help?`],
                ],
                `What's the ladder over there for?`,
                [
                    player => [Mood.quiz, `What's the ladder over there for?`],
                    npc => [Mood.neutral, `The ladder leads to the entrance of the cavern that leads from here to the observatory.`],
                ],
                `It is of no concern of yours...`,
                [
                    player => [Mood.neutral, `It is of no concern of yours...`],
                    npc => [Mood.angry, `Okay okay, there's no need to be insulting!`],
                ],
            ],
        ]),
        plainTalk('rs:observatory_professor:490', [
            npc => [Mood.sad, `Hello friend. This is my poor telescope. It's been tampered with and is not working.`],
            npc => [Mood.neutral, `If you're good at crafting, I would appreciate your help! Come to the reception if you can.`],
        ]),
        plainTalk('rs:observatory_assistant', [
            npc => [Mood.neutral, `Hello wanderer. Do you require any assistance?`],
            options => [
                `Yes, what do you two do here?`,
                [
                    player => [Mood.quiz, `Yes, what do you two do here?`],
                    npc => [Mood.happy, `Glad you ask. This is the Observatory reception.`],
                    npc => [Mood.happy, `Up on the cliff is the Observatory dome, from which you can view the heavens.`],
                    npc => [Mood.sad, `That is, before the telescope was damaged by those monsters outside...`],
                ],
                `No, just looking around thanks.`,
                [
                    player => [Mood.happy, `No, just looking around thanks.`],
                    npc => [Mood.happy, `Okay, just don't break anything. If you need any help, let me know.`],
                    text => `The assistant continues with his work.`,
                ],
                `Can I have a look through that telescope?`,
                [
                    player => [Mood.quiz, `Can I have a look through that telescope?`],
                    npc => [Mood.neutral, `You can. You won't see much though.`],
                    player => [Mood.quiz, `And that's because?`],
                    npc => [Mood.neutral, `Just talk to the professor. He'll fill you in.`],
                ],
            ],
        ]),
        plainTalk('rs:spirit_of_scorpius', [
            npc => [Mood.angry, `Who treads upon my grave?`],
            npc => [Mood.angry, `How dare you disturb me!`],
        ]),
        plainTalk(
            'rs:ghost:491',
            [npc => [Mood.angry, `We are waiting for you to join us.`]],
            ({ player, npc }) => npc.exists && turnOn(npc, player),
        ),
    ],
} satisfies ContentPlugin;
