import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Doctor Orbon of East Ardougne, as he talks before Sheep Herder. The words are the OSRS wiki's Transcript:Doctor Orbon (rev
 * 15030261), the moods Lost City 377's doctor_orbon.rs2, which differs by a word here and there.
 */
const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'orbon' }],
        [
            player => [Mood.neutral, `Hello.`],
            orbon => [Mood.quiz, `How do you feel? No heavy flu, shivers, nausea or loss of appetite?`],
            player => [Mood.quiz, `Uh... no... I feel fine...`],
            orbon => [Mood.quiz, `How about nightmares then? Are you experiencing any problems with especially scary nightmares?`],
            player => [Mood.neutral, `No... not since I was young.`],
            orbon => [
                Mood.happy,
                `Good, good, I had to make sure. This plague really has an incredibly fast contagion rate. It spreads faster than the common cold!`,
            ],
            options => [
                `The plague? Tell me more.`,
                [
                    player => [Mood.neutral, `The plague? Tell me more.`],
                    orbon => [Mood.angry, `It came from the west somewhere. It is extremely quick spreading, and utterly deadly.`],
                    player => [Mood.neutral, `What are the symptoms?`],
                    orbon => [
                        Mood.confused,
                        `It varies slightly from case to case, but usually abnormal nightmares and flu-like symptoms, progressing as you succumb more.`,
                    ],
                    orbon => [
                        Mood.confused,
                        `Eventually it results in the presence of a thick black tar-like substance secreted from the nose and eyes.`,
                    ],
                    orbon => [Mood.sad, `Unfortunately if you reach this stage of infection then no one can save you.`],
                ],
                `Okay, I'll be careful.`,
                [
                    player => [Mood.neutral, `Okay, I'll be careful.`],
                    orbon => [Mood.happy, `You do that adventurer. You do not want to become infected by the plague.`],
                ],
            ],
        ],
    );
};

export default {
    pluginId: 'rs:doctor_orbon',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:doctor_orbon', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
