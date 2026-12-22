import type { NpcInteractionAction, NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';
import { plainTalk } from './plain-talk';

/**
 * People about the members' lands with everyday talk, those of a quest as before it. The words are the OSRS wiki's (Transcript:
 * Roachey rev 14305705, Chadwell 15079912, Holgart 15329044, Digsite workman 15094713, Gunnjorn 15095249, Gerald 14349178,
 * Achietties 15006182, Caleb 15255715, Lord Daquarius 15023653, Anita 15079032, Femi 15096145); the moods are Lost City 377's for the
 * same lines. Hadley's words are Lost City's too: OSRS's name Gielinor, which nobody did in 2006.
 */

/** human_fishsize: how big the fish was. */
const FISH_SIZE = 802;
const HERO_QUEST_POINTS = 55;

type Question = 'king' | 'visit' | 'nature' | 'bye';

const HADLEY_ASKED: Record<Question, string> = {
    king: `What happened to the elf king?`,
    visit: `Where else is worth visiting around here?`,
    nature: `I don't like nature, it gives me a rash!`,
    bye: `Thanks then, goodbye.`,
};

const HADLEY_ANSWERS: Record<Question, DialogueTree> = {
    king: [
        player => [Mood.neutral, `What happened to the elf king?`],
        npc => [
            Mood.sad,
            `Baxtorian, I guess he died a long long time ago, it's quite sad really. After defending his kingdom against the invading dark forces from the west, Baxtorian returned to find his beautiful wife, Glarial, had been captured by the enemy.`,
        ],
        npc => [
            Mood.sad,
            `This destroyed Baxtorian, after years of searching he became a recluse. In the secret home he had made for Glarial under the waterfall, he never came out and to this day no one has managed to get in.`,
        ],
        player => [Mood.neutral, `What happened to him?`],
        npc => [Mood.neutral, `No one knows.`],
    ],
    visit: [
        player => [Mood.neutral, `What else is worth visiting around here?`],
        npc => [
            Mood.neutral,
            `Well, there's a wide variety of wildlife, although unfortunately most of it's quite dangerous. Please don't feed the goblins.`,
        ],
        player => [Mood.neutral, `OK.`],
        npc => [
            Mood.neutral,
            `There is a lovely spot for a picnic on the hill to the north east, there's a monument to the deceased elven queen Glarial. It really is quite pretty.`,
        ],
    ],
    nature: [player => [Mood.neutral, `I don't like nature, it gives me a rash!`], npc => [Mood.neutral, `That's just silly talk.`]],
    bye: [player => [Mood.neutral, `Thanks then, goodbye.`], npc => [Mood.neutral, `Enjoy your visit.`]],
};

/** Hadley answers, and offers what else there is to ask, until the player says goodbye or that nature gives them a rash. */
const hadley = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    let said: DialogueTree = [
        player => [Mood.neutral, `Hello there.`],
        npc => [
            Mood.neutral,
            `Well hello, come in, come in, my name's Hadley, I'm head of tourism here in Hemenster. There's some of the most unspoilt wildlife and scenery in RuneScape here.`,
        ],
        npc => [Mood.neutral, `People come from miles around to fish in the clear lakes or to wander the beautiful hill sides`],
        player => [Mood.neutral, `It is quite pretty.`],
        npc => [
            Mood.neutral,
            `Surely pretty is an understatement kind ${player.appearance.gender === 0 ? 'Sir' : 'Lady'}. Beautiful, amazing or possibly life-changing would be more suitable wording. Have you seen the Baxtorian Waterfall? Named after the elf king who was buried beneath.`,
        ],
    ];
    let offered: Question[] = ['king', 'visit', 'nature', 'bye'];
    while (offered.length > 0) {
        let asked: Question | null = null;
        const choices = offered.flatMap(question => [
            HADLEY_ASKED[question],
            [
                execute(() => {
                    asked = question;
                }),
            ],
        ]);
        await dialogue([player, { npc, key: 'npc' }], [...said, options => choices as [string, DialogueTree]]);
        if (!asked) {
            return;
        }
        said = HADLEY_ANSWERS[asked];
        const next: Question[] = asked === 'king' ? ['visit', 'nature', 'bye'] : asked === 'visit' ? ['king', 'nature', 'bye'] : [];
        if (next.length === 0) {
            await dialogue([player, { npc, key: 'npc' }], said);
        }
        offered = next;
    }
};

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
        shopkeeperTalk('rs:roachey', shop => [
            keeper => [Mood.neutral, `Would you like to buy some fishing equipment, or sell some fish?`],
            options => [
                `Yes please.`,
                [player => [Mood.neutral, `Yes please.`], ...shop],
                `No thank you.`,
                [player => [Mood.neutral, `No thank you.`]],
            ],
        ]),
        shopkeeperTalk('rs:chadwell', shop => [
            keeper => [Mood.neutral, `Good day. What can I get you?`],
            options => [
                `Let's see what you've got.`,
                [player => [Mood.happy, `Let's see what you've got.`], ...shop],
                `Nothing thanks.`,
                [player => [Mood.neutral, `Nothing thanks.`], keeper => [Mood.happy, `Okay then.`]],
            ],
        ]),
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
        talkTo('rs:gerald', async ({ player, npc }) => {
            await dialogue(
                [player, { npc, key: 'npc' }],
                [
                    player => [Mood.neutral, `Hello there.`],
                    npc => [
                        Mood.happy,
                        `Good day to you traveller, are you here to fish or just looking around? I've caught some beauties down here.`,
                    ],
                    player => [Mood.neutral, `Really?`],
                    execute(() => npc.playAnimation(FISH_SIZE)),
                    npc => [Mood.neutral, `The last one was this big!`],
                ],
            );
        }),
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
        plainTalk('rs:caleb', [
            npc => [Mood.quiz, `Who are you? What are you after?`],
            options => [
                `Nothing, I will be on my way.`,
                [player => [Mood.neutral, `Nothing, I will be on my way.`]],
                `I see you are a chef, will you cook me anything?`,
                [
                    player => [Mood.quiz, `I see you are a chef... Could you cook me something?`],
                    npc => [
                        Mood.neutral,
                        `I would, but I am very busy. I am trying to increase my reknown as one of the worlds' leading chefs by preparing a special and unique fish salad.`,
                    ],
                ],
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
        talkTo('rs:hadley', hadley),
    ],
};
