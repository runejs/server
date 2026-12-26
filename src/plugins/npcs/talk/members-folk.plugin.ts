import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from './plain-talk';

/**
 * People about the members' lands with everyday talk, those of a quest as before it. The words are the OSRS wiki's (Transcript:
 * Holgart rev 15329044, Digsite workman 15094713, Gunnjorn 15095249, Achietties 15006182, Lord
 * Daquarius 15023653, Anita 15079032, Femi 15096145); the moods are Lost City 377's for the same lines.
 */

const HERO_QUEST_POINTS = 55;

const talkTo = (npcs: string, handler: NpcInteractionActionHook['handler']): NpcInteractionActionHook => ({
    type: 'npc_interaction',
    npcs,
    options: 'talk-to',
    walkTo: true,
    priority: -20,
    mayPass: true,
    handler,
});

export default {
    pluginId: 'rs:members_folk',
    hooks: [
        plainTalk('rs:holgart:700', [
            player => [Mood.happy, `Hello there.`],
            npc => [Mood.happy, `Well hello. Beautiful day isn't it.`],
            player => [Mood.neutral, `Not bad I suppose.`],
            npc => [Mood.happy, `Just smell that sea air... beautiful.`],
            player => [Mood.confused, `Hmm... lovely...`],
        ]),
        plainTalk('rs:digsite_workman', [
            player => [Mood.neutral, `Hello there.`],
            npc => [Mood.happy, `Good day; what can I do for you?`],
            options => [
                `What do you do here?`,
                [
                    player => [Mood.neutral, `What do you do here?`],
                    npc => [
                        Mood.neutral,
                        `I am involved in various stages of the dig, from the initial investigation to the installation of the mine shafts.`,
                    ],
                    player => [Mood.neutral, `Oh, okay, thanks.`],
                ],
                `I'm not sure...`,
                [player => [Mood.quiz, `I'm not sure...`], npc => [Mood.bored, `Well, let me know when you are.`]],
                `Can I dig around here?`,
                [
                    player => [Mood.neutral, `Can I dig around here?`],
                    npc => [Mood.neutral, `You can only use a site you have the appropriate exam level for.`],
                    options => [
                        `Appropriate exam level?`,
                        [
                            player => [Mood.quiz, `Appropriate exam level?`],
                            npc => [
                                Mood.bored,
                                `Yes, only persons with the correct Earth Sciences certificate can dig here. A level 1 certificate will let you dig in a level 1 site and so on.`,
                            ],
                            player => [Mood.neutral, `Ah, yes; I understand.`],
                        ],
                        `I am already skilled in digging.`,
                        [
                            player => [Mood.happy, `I am already skilled in digging.`],
                            npc => [Mood.neutral, `Well that's nice for you. You can't dig around here without a certificate though.`],
                        ],
                    ],
                ],
            ],
        ]),
        plainTalk('rs:gunnjorn', [
            npc => [
                Mood.happy,
                `Haha welcome to my obstacle course. Have fun, but remember this isn't a child's playground. People have died here.`,
            ],
            npc => [Mood.happy, `The best way to train, is to go round the course in a clockwise direction.`],
        ]),
        plainTalk('rs:achietties', player => [
            npc => [Mood.neutral, `Greetings. Welcome to the Heroes' Guild.`],
            npc => [Mood.neutral, `Only the greatest heroes of this land may gain entrance to this guild.`],
            options => [
                `I'm a hero, may I apply to join?`,
                [
                    player => [Mood.quiz, `I'm a hero - may I apply to join?`],
                    // Lost City's line for a player with the points and without the quests
                    ...((player.getQuestPoints() < HERO_QUEST_POINTS
                        ? [
                              npc => [
                                  Mood.confused,
                                  `You're a hero? I've never heard of YOU. You are required to possess at least 55 quest points to file an application.`,
                              ],
                              npc => [
                                  Mood.neutral,
                                  `Additionally you must have completed the Shield of Arrav, Lost City, Merlin's Crystal and Dragon Slayer quests.`,
                              ],
                          ]
                        : [
                              npc => [
                                  Mood.neutral,
                                  `Well, you have a lot of quest points, but to be deemed worthy, you must have completed the Shield of Arrav, Lost City, Merlin's Crystal and Dragon Slayer quests.`,
                              ],
                          ]) as DialogueTree),
                ],
                `Good for the foremost heroes of the land.`,
                [player => [Mood.neutral, `Good for the foremost heroes of the land.`], npc => [Mood.neutral, `Yes. Yes it is.`]],
            ],
        ]),
        plainTalk('rs:lord_daquarius', [
            player => [Mood.neutral, `Hello.`],
            npc => [Mood.quiz, `What want you, with the Lord of the Kinshra? Speak!`],
            player => [Mood.neutral, `Erm, nothing actually.`],
            npc => [Mood.angry, `Then begone knave, before I have my Knights put you to the sword!`],
        ]),
        plainTalk('rs:anita', [text => `Anita is busy cleaning.`]),
        talkTo('rs:femi', ({ player }) => player.sendMessage('The little gnome is too busy to talk.')),
    ],
};
