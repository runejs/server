import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { makesRoomAt } from '@plugins/quests/makes-room';
import { Mood } from '@plugins/quests/mesanim';
import { COMPLETE, ORB, Stage, stageOf } from './stages';

/**
 * Elkoy, by the maze's mouth and by the railing in its middle, who leads from the one to the other whoever has spoken to the King: elkoy.rs2. At
 * once, and with his next words: so the script has it, and "teleported" say the guides of the time (salmoneus.net, 24 November 2005 and 7 November
 * 2006; tip.it 50, 10 May 2006). Old School has a line and three ticks of dark before it (312, t2723 to t2727), and RuneScape of 2009 one in other
 * words. UNVERIFIED (CQ-120): his words and faces.
 */
export const Elkoy = { outside: 'rs:elkoy', inside: 'rs:elkoy:474' } as const;
/** As recorded, a tile from where he himself stands. */
const BY_THE_MOUTH = new Position(2504, 3192, 0);
const BY_THE_RAILING = new Position(2515, 3159, 0);

type Leads = 'in' | 'out';

/** Leads the player through the maze, and says so much as they are there. */
const leads = async (player: Player, way: Leads, then: DialogueTree): Promise<void> => {
    const to = way === 'in' ? BY_THE_RAILING : BY_THE_MOUTH;
    await makesRoomAt(to, player);
    if (!activeWorld.playerOnline(player)) {
        return;
    }
    player.teleport(to.copy());
    await dialogue([player, { npc: way === 'in' ? Elkoy.inside : Elkoy.outside, key: 'elkoy' }], then);
};
/** As the King's assistant, who sees them off. */
export const leadsOutFor = (player: Player, then: DialogueTree): Promise<void> => leads(player, 'out', then);

const intro = (way: Leads): DialogueTree => [
    player => [Mood.neutral, `Hello there.`],
    elkoy => [Mood.happy, `Hello, welcome to our ${way === 'in' ? 'maze' : 'village'}. I'm Elkoy the tree gnome.`],
    player => [Mood.quiz, way === 'in' ? `I haven't heard of your sort.` : `I haven't heard of your sort before.`],
    elkoy => [
        Mood.sad,
        `There's not many of us left.\nOnce you could find tree gnomes\nanywhere in the world, now we hide\nin small groups to avoid capture.`,
    ],
    player => [Mood.quiz, `Capture by whom?`],
    elkoy => [Mood.angry, `Tree gnomes have been hunted\nfor so called 'fun' since as\nlong as I can remember.`],
    elkoy => [
        Mood.sad,
        `Our main threat nowadays\nare General Khazard's troops.\nThey know no mercy, but are also very dense.\nThey'll never find their way through our maze.`,
    ],
    elkoy => [Mood.neutral, `Have fun.`],
];

export const talkToElkoy =
    (way: Leads) =>
    async ({ player, npc }: NpcInteractionAction): Promise<void> => {
        const stage = stageOf(player);
        let then: DialogueTree | undefined;
        const goes = (words: DialogueTree): DialogueTree => [
            elkoy => [Mood.happy, `Ok then, follow me.`],
            execute(() => {
                then = words;
            }),
        ];
        /** "Yes please.", or not. */
        const offers = (words: DialogueTree, not: string, otherwise: DialogueTree): DialogueTree => [
            options => [`Yes please.`, [player => [Mood.happy, `Yes please.`], ...goes(words)], not, otherwise],
        ];
        const noThanks: DialogueTree = [player => [Mood.neutral, `No thanks Elkoy.`], elkoy => [Mood.neutral, `Ok then, take care.`]];
        const showsOut = (words: DialogueTree, not: string, otherwise: DialogueTree): DialogueTree => [
            options => [
                `Can you show me out of the village?`,
                [player => [Mood.quiz, `Can you show me out of the village?`], ...goes(words)],
                not,
                otherwise,
            ],
        ];
        const withoutOrb = (): DialogueTree =>
            offers([elkoy => [Mood.sad, `Please help us get our orb back.`]], `Not now, thanks.`, [
                player => [Mood.neutral, `Not now, thanks.`],
            ]);
        const beforeOrb = (): DialogueTree => [
            ...(stage === Stage.started
                ? [
                      player => [Mood.happy, `Hello Elkoy.`],
                      elkoy => [Mood.sad, `Oh my! Oh my!`],
                      player => [Mood.quiz, `What's wrong?`],
                      elkoy => [
                          Mood.sad,
                          `The orb, they have the orb. We're doomed.\nDo you need me to show you ${way === 'in' ? 'back to the village' : 'through the maze'}?`,
                      ],
                  ]
                : [
                      player => [Mood.neutral, `Hello.`],
                      elkoy => [
                          Mood.sad,
                          `You must retrieve the orb, or the gnome village is doomed. Do you need me to show you through the maze?`,
                      ],
                  ]),
            ...withoutOrb(),
        ];
        const withOrb = (): DialogueTree => {
            if (!player.inventory.has(ORB)) {
                return [
                    player => [Mood.happy, `Hello Elkoy.`],
                    elkoy => [Mood.shock, `You're back! And the orb?`],
                    player => [Mood.sad, `No, I'm afraid not.`],
                    elkoy => [Mood.sad, `Please, we must have the orb if we are to survive.\nDo you need me to show you through the maze?`],
                    ...withoutOrb(),
                ];
            }
            return way === 'in'
                ? [
                      player => [Mood.happy, `Hello Elkoy.`],
                      elkoy => [Mood.shock, `You're back! And the orb?`],
                      player => [Mood.happy, `I have it here.`],
                      elkoy => [
                          Mood.happy,
                          `You're our saviour. Please return it to the village and we are all saved. Would you like me to show you the way to the village?`,
                      ],
                      ...offers(
                          [elkoy => [Mood.happy, `Here we are. Take the orb to King Bolren, I'm sure he'll be pleased to see you.`]],
                          `No thanks Elkoy.`,
                          [
                              player => [Mood.sad, `No thanks Elkoy.`],
                              elkoy => [Mood.sad, `Please, we must have the orb if we are to survive.`],
                          ],
                      ),
                  ]
                : [
                      player => [Mood.happy, `Hello Elkoy. I have the orb.`],
                      elkoy => [Mood.happy, `Take it to King Bolren, I'm sure he'll be pleased to see you.`],
                      ...showsOut([elkoy => [Mood.sad, `Please return with our orb soon.`]], `Okay.`, [player => [Mood.happy, `Okay.`]]),
                  ];
        };
        const pillaged = (): DialogueTree => [
            player => [Mood.neutral, `Hello Elkoy.`],
            elkoy => [Mood.sad, `Did you hear?`],
            elkoy => [
                Mood.sad,
                `Khazard's men have pillaged the village! They slaughtered many, and took the other orbs in an attempt to lead us out of the maze. When will the misery end?`,
            ],
            ...(way === 'in'
                ? [
                      elkoy => [Mood.sad, `Would you like me to show you the way to the village?`],
                      ...offers(
                          [elkoy => [Mood.sad, `Here we are. Despite what has happened here, I hope you feel welcome.`]],
                          `No thanks Elkoy.`,
                          noThanks,
                      ),
                  ]
                : showsOut([elkoy => [Mood.sad, `Please help us find the orbs.`]], `I'm very sorry.`, [
                      player => [Mood.sad, `I'm very sorry.`],
                  ])),
        ];
        const hereWeAre: DialogueTree = [
            // The way out is recorded, face and words. UNVERIFIED (CQ-121): "have a look" is both games', so of August 2007; Lost City 377 has "look around"
            elkoy => [Mood.happy, way === 'in' ? `Here we are. Feel free to have a look around.` : `Here we are. Have a safe journey.`],
        ];
        const hero = (): DialogueTree => [
            ...(way === 'in'
                ? [
                      player => [Mood.happy, `Hello Elkoy.`],
                      elkoy => [Mood.happy, `You truly are a hero.`],
                      player => [Mood.neutral, `Thanks.`],
                      elkoy => [Mood.happy, `You saved us by returning the orbs of protection. I'm humbled and wish you well.`],
                      elkoy => [Mood.happy, `Would you like me to show you the way to the village?`],
                  ]
                : [
                      player => [Mood.happy, `Hello Elkoy.`],
                      elkoy => [Mood.happy, `You truly are a hero.`],
                      player => [Mood.neutral, `Thanks.`],
                      elkoy => [
                          Mood.happy,
                          `You saved us by returning the orbs of protection. I'm humbled and wish you well. Would you like me to show you through the maze?`,
                      ],
                  ]),
            ...offers(hereWeAre, `No thanks Elkoy.`, noThanks),
        ];
        const friend = (): DialogueTree => [
            ...(way === 'in'
                ? [
                      player => [Mood.happy, `Hello Elkoy.`],
                      elkoy => [
                          Mood.happy,
                          `Hi there, I hope life is treating you well. Would you like me to show you the way to the village?`,
                      ],
                  ]
                : [
                      player => [Mood.happy, `Hello Elkoy.`],
                      elkoy => [
                          Mood.happy,
                          `Hi there, I hope life is treating you well. Would you like me to show you the way out of the village?`,
                      ],
                  ]),
            ...offers(hereWeAre, `No thanks Elkoy.`, noThanks),
        ];

        const says = (): DialogueTree => {
            switch (stage) {
                case Stage.notStarted:
                    return intro(way);
                case Stage.foundOrb:
                    return withOrb();
                case Stage.returnedOrb:
                    return pillaged();
                case Stage.beatWarlord:
                    return hero();
                case COMPLETE:
                    return friend();
                default:
                    return beforeOrb();
            }
        };
        if ((await dialogue([player, { npc, key: 'elkoy' }], says())) && then) {
            await leads(player, way, then);
        }
    };
