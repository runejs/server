import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { stateOf as golemStateOf } from '@plugins/quests/the-golem/stages';
import type { Room } from './room';
import type { Name } from './scenes';
import { MOULD, Stage, drawWords, isBetween, isDone, reach, sigilsOf, sigilsWanted, stageOf, taughtWords } from './stages';

/**
 * Denath and his disciples in the throne room, but for Matthew. Their talks are Old School's transcript, where the recordings have not got
 * them: 572 t862 to 905, 3333 t1842 to 1870.
 *
 * What is said to choices no recording took is in both later games' transcripts, but for four lines, so of August 2007 at the latest.
 */
const him = (player: Player): string => (player.appearance.gender === 0 ? 'him' : 'her');

const WHAT_TO_DO = `What do I have to do?`;

const askDenath = (last: [string, DialogueTree]): DialogueTree => [
    options => [
        `Isn't this, you know, wrong?`,
        [
            player => [Mood.quiz, `Isn't this, you know, wrong?`],
            denath => [
                Mood.angry,
                `Right and wrong are for the weak! This is your chance to choose to be on the side of the strong, and have all your desires granted, while the weak are crushed beneath Agrith-Naar's demonic feet!`,
            ],
            leadTo(() => askDenath(last)),
        ],
        `How do you know Agrith-Naar will do all this for us?`,
        [
            player => [Mood.quiz, `How do you know Agrith-Naar will do all this for us?`],
            denath => [
                Mood.angry,
                `My binding spells will make Agrith-Naar my slave! You would be wise not to question my powers again, lest I turn the same spells on you!`,
            ],
            leadTo(() => askDenath(last)),
        ],
        `Why did Josef run away?`,
        [
            player => [Mood.quiz, `Why did Josef run away?`],
            denath => [
                Mood.shifty,
                `Obviously he was a coward who did not have the strength to abandon his old-fashioned morality. I hope you will not be a similar disappointment.`,
            ],
            leadTo(() => askDenath(last)),
        ],
        ...last,
    ],
];

const teaches = (player: Player): DialogueTree => [
    player => [Mood.quiz, `What do I have to do?`],
    denath => [
        Mood.neutral,
        `When I have finished preparing the magic circle, we will all recite the incantation that will summon Agrith-Naar.`,
    ],
    execute(() => {
        drawWords(player);
        reach(player, Stage.knowsWords);
    }),
    leadTo(words),
    denath => [
        Mood.neutral,
        `You will also need to make yourself a demonic sigil to act as a focus of power. One of the group has the mould you need to make it.`,
    ],
    denath => [Mood.angry, `Now let me continue with my preparations!`],
];
const words = (player: Player, are = taughtWords(player)): DialogueTree => [
    denath => [Mood.neutral, `You must memorize the incantation carefully. It is ${are}.`],
];

const wishes: DialogueTree = [
    denath => [
        Mood.quiz,
        `So you wish to join us? You have made a wise choice. When we summon the demon Agrith-Naar, he will grant all our worldly desires.`,
    ],
    denath => [Mood.happy, `An abyssal whip, a dragon chain mail? To conjure these items is trivial for Agrith-Naar.`],
    denath => [
        Mood.shifty,
        `But you will not need such weapons or armour, for Agrith-Naar will grant you the power of life and death over all creatures!`,
    ],
    denath => [
        Mood.laugh,
        `You shall have every wish granted, and everyone who has ever wronged you will burn in a hell of your own devising!`,
    ],
    leadTo(() => askDenath([WHAT_TO_DO, [leadTo(teaches)]])),
];

/** What he says as the scene of the door ends, Dave beside him. */
export const vouches = (player: Player, whom = him(player), who = player.appearance.gender === 0 ? 'He' : 'She'): DialogueTree => [
    denath => [Mood.quiz, `Indeed? Well we are one wizard short since Josef ran away. Can you vouch for ${whom}?`],
    dave => [Mood.happy, `Yeah! ${who}'s totally evil!`],
    denath => [Mood.neutral, `Thank you, Dave.`],
];
export const asksWhatTheyWish = wishes;

const forgot = (player: Player, are = taughtWords(player)): DialogueTree => [
    player => [Mood.sad, `I forgot the incantation.`],
    denath => [Mood.angry, `Ignoramus! Are you incapable of even the simplest task? The incantation is ${are}.`],
];

const ofDenath = (player: Player): DialogueTree => {
    if (stageOf(player) < Stage.knowsWords) {
        return wishes;
    }
    if (stageOf(player) >= Stage.firstRitual) {
        // UNVERIFIED (CW-133): RuneScape's transcript alone, on a page without a date; Old School's has nobody speak to him now. Nobody else tells the
        // words again: a kiln can be looked into before this alone. A film of him spoken to before the first ritual would settle it
        return [
            denath => [Mood.angry, `Get to your place in the circle, fool! I want you to lead these dunderheads in the summoning ritual!`],
            options => [`Okay.`, [player => [Mood.neutral, `Okay.`]], `I forgot the incantation.`, [leadTo(forgot)]],
        ];
    }
    return [
        denath => [
            Mood.angry,
            `Leave me alone! I am preparing for the summoning ritual. You should make yourself a demonic sigil and practice the incantation with the other wizards.`,
        ],
        leadTo(() => askDenath([`I forgot the incantation.`, [leadTo(forgot)]])),
    ];
};

const ofJosef = (answer: DialogueTree): [string, DialogueTree] => [
    `Do you know what happened to Josef?`,
    [player => [Mood.quiz, `Do you know what happened to Josef?`], ...answer],
];
const ofMould = (answer: DialogueTree): [string, DialogueTree] => [
    `Do you have the demonic sigil mould?`,
    [player => [Mood.quiz, `Do you have the demonic sigil mould?`], ...answer],
];

const givesMould = (player: Player): DialogueTree => {
    if (player.inventory.has(MOULD)) {
        return [jennifer => [Mood.angry, `I already gave that to you! Go away!`]];
    }
    if (!player.inventory.hasSpace()) {
        return [jennifer => [Mood.sad, `Come back when you've got free space.`]];
    }
    return [
        execute(() => player.giveItem({ itemId: gameId(MOULD), amount: 1 })),
        jennifer => [Mood.sad, `Huh. So that's all you want. Here it is.`],
        player => [Mood.happy, `Thanks!`],
        jennifer => [Mood.sad, `Huh.`],
    ];
};

const ofJennifer = (player: Player): DialogueTree => {
    const asked: [string, DialogueTree][] = [
        ofMould([leadTo(givesMould)]),
        ofJosef([jennifer => [Mood.angry, `He didn't understand!`], player => [Mood.neutral, `No, I don't suppose he did.`]]),
    ];
    const others = asked.flat();
    return [
        jennifer => [Mood.sad, `Huh.`],
        options => [
            `What?`,
            [
                player => [Mood.quiz, `What?`],
                jennifer => [Mood.sad, `You don't understand.`],
                options => [
                    `Understand what?`,
                    [
                        player => [Mood.quiz, `Understand what?`],
                        jennifer => [Mood.sad, `Nobody understands.`],
                        options => [
                            `What don't we understand?`,
                            [
                                player => [Mood.quiz, `What don't we understand?`],
                                jennifer => [Mood.sad, `Oh, it doesn't matter. You don't understand. Go away.`],
                            ],
                            ...others,
                        ],
                    ],
                    ...others,
                ],
            ],
            ...others,
        ],
    ];
};

const ofPatrick = (player: Player): DialogueTree => [
    patrick => [Mood.happy, `Agrith-Naar is going to make us all sooo rich!`],
    options => [
        `Yeah! We'll all be rich!`,
        [
            player => [Mood.happy, `Yeah! We'll all be rich!`],
            patrick => [
                Mood.happy,
                `Yeah! I'm going to get myself a dragon longsword! And a million rune ores! And a small piece of coloured paper to put on my head!`,
            ],
            player => [Mood.confused, `Um... if you like.`],
            ...(golemStateOf(player).gems
                ? []
                : ([
                      patrick => [Mood.happy, `Those gems on the demon's throne look valuable. I just wish I had some way to remove them.`],
                  ] as DialogueTree)),
        ],
        `Isn't it more satisfying to earn riches yourself?`,
        [
            player => [Mood.quiz, `Isn't it more satisfying to earn riches yourself?`],
            patrick => [Mood.angry, `I don't want to be satisfied, I want to be rich!`],
        ],
        ...ofMould([patrick => [Mood.neutral, `Right now I don't have anything. But soon, I will have everything!`]]),
        ...ofJosef([
            patrick => [
                Mood.confused,
                `Denath says he ran away. I don't know why. Who would want to run away from what Agrith-Naar is going to do for us?`,
            ],
        ]),
    ],
];

const ofEric: DialogueTree = [
    eric => [Mood.angry, `They won't ignore me for much longer!`],
    options => [
        `Who?`,
        [
            player => [Mood.quiz, `Who?`],
            eric => [Mood.angry, `Everyone!`],
            eric => [Mood.angry, `When I have demonic powers, they'll all have to pay attention to me!`],
            eric => [Mood.sad, `And SHE won't ignore me then. I'll be able to show her how I feel.`],
            eric => [Mood.happy, `I will make everyone like me!`],
        ],
        ...ofMould([eric => [Mood.neutral, `No. I gave it to Matthew.`]]),
        ...ofJosef([eric => [Mood.sad, `He went away and left us. He probably didn't like me.`]]),
    ],
];

const ofTanya: DialogueTree = [
    tanya => [Mood.happy, `Soon, all will bow down before me!`],
    options => [
        `Oh?`,
        [
            player => [Mood.quiz, `Oh?`],
            tanya => [
                Mood.happy,
                `Agrith-Naar will make us the rulers of the world! I shall be a dark queen over all Gielinor! All shall love me and despair!`,
            ],
            tanya => [Mood.laugh, `Ha ha ha ha!`],
            tanya => [Mood.laugh, `Ah ha ha ha ha ha!!`],
            tanya => [Mood.laugh, `AAH HA HA HA HA HA HAAAAA!!!!`],
            patrick => [Mood.sad, `Look, we've told you not to do that. It makes everyone uncomfortable.`],
            tanya => [Mood.sad, `Sorry.`],
        ],
        ...ofMould([tanya => [Mood.angry, `Hah! Carrying such humble implements is beneath me!`]]),
        ...ofJosef([
            tanya => [
                Mood.angry,
                `He was a fool who could not cope with power! When Agrith-Naar makes us rulers of continents, I will find him and crush him!`,
            ],
        ]),
    ],
];

const LEAD_IT = `Get to your place in the circle and lead the ritual! I'm so excited!`;

/** One line each: while the first ritual waits, after it, while the second waits, in the fight, and when the demon is dead. */
const LINES: Partial<Record<Name, Partial<Record<'called' | 'gone' | 'withoutTanya' | 'again' | 'fight' | 'after', DialogueTree>>>> = {
    dave: {
        called: [dave => [Mood.happy, `Our evil moment is at hand! You should get to your place in the circle so the ritual can start!`]],
        gone: [dave => [Mood.quiz, `That demon killed Eric! When are you going to start the ritual and slay him?`]],
        again: [dave => [Mood.scared, `Hurry up with the ritual! That demon killed Eric!`]],
        after: [
            dave => [Mood.happy, `Thank goodness that's over!`],
            player => [Mood.quiz, `Goodness?`],
            dave => [Mood.happy, `I'm not going to try to be evil any more. From now on I'm going to be good!`],
        ],
    },
    eric: { called: [eric => [Mood.scared, `We'd better do the ritual!`]] },
    jennifer: {
        called: [jennifer => [Mood.neutral, `You ought to get to your place in the circle. Denath wants YOU to lead the ritual.`]],
        gone: [
            jennifer => [Mood.sad, `We should have known it was too good to be true.`],
            // "want", as the transcript has it
            jennifer => [Mood.sad, `It's always the same, everyone want to use you. Even demons.`],
        ],
        again: [
            jennifer => [Mood.neutral, `You ought to get to the head of the circle and lead the incantation. Let's get this over with.`],
        ],
        fight: [jennifer => [Mood.scared, `Help!`]],
        after: [jennifer => [Mood.sad, `At least that's all over.`]],
    },
    patrick: {
        called: [patrick => [Mood.happy, LEAD_IT]],
        gone: [
            patrick => [Mood.scared, `Oh no!`],
            patrick => [Mood.scared, `What are we going to do?`],
            patrick => [Mood.scared, `What are we going to do?!!!`],
        ],
        // UNVERIFIED (CQ-121): both games, so of August 2007; Old School's page has it from the player's coming back in, past Tanya's end
        withoutTanya: [patrick => [Mood.sad, `I guess none of us are going to get rich now. Let's do what needs to be done!`]],
        fight: [patrick => [Mood.scared, `Help! Save me from the demon!`]],
        after: [
            patrick => [
                Mood.sad,
                `So Agrith-Naar was never going to do anything for us. I suppose I'll have to make my fortune the hard way!`,
            ],
        ],
    },
    tanya: { called: [tanya => [Mood.happy, LEAD_IT]] },
    badden: {
        gone: [
            badden => [Mood.angry, `Let's get this ritual over with! I don't want to spend any more time with that golem than I have to!`],
            player => [Mood.quiz, `What's your problem with the golem? It doesn't mind you!`],
            badden => [Mood.angry, `Bah!`],
        ],
        fight: [badden => [Mood.scared, `So that's Agrith-Naar's true form! Quickly, slay him with Silverlight!`]],
        after: [
            badden => [
                Mood.happy,
                `I thought golems were servants of evil, but that one helped us to slay a demon. Perhaps golems aren't so bad after all!`,
            ],
        ],
    },
    reen: {
        gone: [
            reen => [
                Mood.confused,
                `So Agrith-Naar was trapped in our dimension all along, and didn't have any influence until the wizards un-summoned him?`,
            ],
            reen => [
                Mood.confused,
                `I thought slaying him would make the world better, but now we're fighting to return it to how it was before!`,
            ],
            player => [
                Mood.neutral,
                `Perhaps we can't blame demons for everything that's wrong with the world. Sometimes it's just not that simple.`,
            ],
        ],
        again: [reen => [Mood.scared, `We'd better get on with the ritual. Let's get this over with!`]],
        fight: [reen => [Mood.scared, `Help! Quickly, use Silverlight!`]],
        after: [
            reen => [
                Mood.confused,
                `So Agrith-Naar was trapped in our dimension all along, and didn't have any influence until the wizards un-summoned him?`,
            ],
            reen => [Mood.confused, `I thought slaying him would make the world better, but we've just returned it to how it was before!`],
            player => [
                Mood.neutral,
                `Perhaps we can't blame demons for everything that's wrong with the world. Sometimes it's just not that simple.`,
            ],
        ],
    },
    golem: {
        gone: [
            golem => [Mood.sad, `Strength low...`],
            golem => [Mood.sad, `This realm... sapping strength... combat capability impaired...`],
            golem => [Mood.sad, `This must be... reason... portal forbidden...`],
            player => [Mood.quiz, `I just need your help with the ritual. Do you think you can do that?`],
            golem => [Mood.neutral, `Speech functions not impaired.`],
        ],
        again: [
            golem => [Mood.sad, `Strength low...`],
            golem => [Mood.sad, `This realm... sapping strength... combat capability impaired...`],
        ],
        fight: [
            golem => [Mood.sad, `Strength low...`],
            golem => [Mood.sad, `This realm... sapping strength... combat capability impaired...`],
            golem => [Mood.sad, `This must be... reason... portal forbidden...`],
        ],
        after: [
            golem => [Mood.sad, `Demon is dead... regret... could not assist.`],
            player => [Mood.happy, `Don't worry, Golem, you've done enough demon-slaying!`],
        ],
    },
};

const daveInTheFight = (player: Player, name = player.displayName): DialogueTree => [dave => [Mood.scared, `Kill him, ${name}!`]];

const lineOf = (player: Player, name: Name): DialogueTree | undefined => {
    const lines = LINES[name] ?? {};
    if (isBetween(player, Stage.firstRitual, Stage.firstRitual)) {
        return lines.called;
    }
    if (isBetween(player, Stage.denathGone, Stage.denathGone)) {
        return lines.gone;
    }
    if (isBetween(player, Stage.tanyaDead, Stage.tanyaDead)) {
        return lines.withoutTanya ?? lines.gone;
    }
    if (isBetween(player, Stage.eightAgain, Stage.eightAgain)) {
        return lines.again ?? lines.withoutTanya ?? lines.gone;
    }
    if (isBetween(player, Stage.demonHere, Stage.demonHere)) {
        return name === 'dave' ? daveInTheFight(player) : lines.fight;
    }
    return stageOf(player) >= Stage.demonDead || isDone(player) ? lines.after : undefined;
};

/**
 * UNVERIFIED (CQ-110 g): that she is asked for the mould from the first ritual on, by whoever has it no more, or never asked for it, and has not
 * sigils enough: without it the quest could not go on. No source has anybody without one. The first ritual asks for the player's own alone.
 */
const lacksSigils = (player: Player): boolean => {
    const wanted = stageOf(player) === Stage.firstRitual ? 1 : sigilsWanted(player);
    return isBetween(player, Stage.firstRitual, Stage.eightAgain) && !player.inventory.has(MOULD) && sigilsOf(player) < wanted;
};

const treeOf = (player: Player, name: Name): DialogueTree | undefined => {
    if (name === 'denath') {
        return ofDenath(player);
    }
    const before = { jennifer: ofJennifer(player), patrick: ofPatrick(player), eric: ofEric, tanya: ofTanya } as Partial<
        Record<Name, DialogueTree>
    >;
    if (name === 'jennifer' && lacksSigils(player)) {
        return [...(lineOf(player, name) ?? []), leadTo(() => [options => [...ofMould([leadTo(givesMould)]), `Never mind.`, []]])];
    }
    return lineOf(player, name) ?? before[name];
};

/** Any of them, Matthew apart; Eric does not like it if one walks off while he speaks. */
export const talkInRoom = async (room: Room, name: Name, npc: Npc): Promise<void> => {
    const { player } = room;
    const tree = treeOf(player, name);
    if (!tree) {
        return;
    }
    const patrick = room.get('patrick');
    const others = name === 'tanya' && patrick ? [{ npc: patrick, key: 'patrick' }] : [];
    const isHeardOut = await dialogue([player, { npc, key: name }, ...others], tree);
    if (!isHeardOut && name === 'eric' && room.isOpen && npc.exists && stageOf(player) < Stage.firstRitual) {
        npc.say(`Don't ignore me!`);
    }
};
