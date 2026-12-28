import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { fremennikName } from './stages';

/**
 * Jarvald by the longship: to one of the tribe, and what he says of the council to somebody who wants to be. Both games' transcripts of him,
 * which are the same but for a hyphen in "dagger-mouths" and a space in "long hall"; the words are Old School's.
 *
 * UNVERIFIED (FT-42): that he says so in 2006, as he is in no script of the time; that he speaks of every part one carries, one after
 * the other. A film of him after the quest would settle it. What he says to one of the
 * tribe, up to "Can I come?", is recorded with its faces (OSRS 1710 t8390 to t8412); the other faces are ours.
 */
export const NOT_OF_THE_COUNCIL: DialogueTree = [
    player => [Mood.quiz, `Hi, I don't suppose you are a member of the council of elders are you?`],
    jarvald => [Mood.sad, `No, outerlander, I have never had the honour to be asked.`],
    jarvald => [Mood.neutral, `I am but a lowly warrior, fighting for my people wherever threats may appear against us...`],
    jarvald => [Mood.quiz, `So what do you want from me, outerlander?`],
];

const NOTHING_MORE: DialogueTree = [player => [Mood.neutral, `Actually, I don't think I have anything to speak to you about...`]];

/** The parts of Waterbirth's creatures that armour is made of, how he is shown each, and what he says of it. */
const PARTS: [item: string, called: string, says: string][] = [
    ['rs:dagannoth_hide', 'Dagannoth hide', `Ah yes... The dagger-mouths' skin makes a good basis for many types of armour!`],
    ['rs:rock_shell_chunk', 'Rock Crab shell part', `Skulgrimen has made many sturdy helms from shells like that!`],
    ['rs:rock_shell_shard', 'Rock Crab shell part', `Skulgrimen once made a fine set of body armour from that kind of shell!`],
    ['rs:rock_shell_splinter', 'Rock Crab shell part', `Aha! That could be made into some fine leg armour by Skulgrimen, I'll wager!`],
    ['rs:skull_piece', 'Wallasalki skull', `Hmmmm... I believe Peer could make a fine seers helm with that...`],
    ['rs:ribcage_piece', 'Wallasalki bones', `Many moons past, Peer had some fine bodyarmour made from just such bones.`],
    ['rs:fibula_piece', 'Wallasalki bone', `Peer could use that to make some mighty robes, I'll wager.`],
    ['rs:circular_hide', 'hide', `Sigli might be able to make you some sturdy headgear with that!`],
    ['rs:flattened_hide', 'hide', `That could make a fine piece of hunting armour, if I know Sigli like I think I do.`],
    ['rs:stretched_hide', 'hide', `I'll wager Sigli can make that into some hunting legs for you.`],
];
const partsOf = (player: Player): typeof PARTS => PARTS.filter(([item]) => player.inventory.has(gameId(item)));

const ofTheIsland = (player: Player, goesAlong: () => void): DialogueTree => {
    const name = fremennikName(player);
    /** What is still to be asked, without what he has told of. */
    const asks = (told: string[]): DialogueTree => {
        const answers: [option: string, talk: DialogueTree][] = [
            [
                `Waterbirth Island?`,
                [
                    jarvald => [
                        Mood.neutral,
                        `You have not ever travelled to Waterbirth Island, ${name}? I am surprised, it is a place of outstanding natural beauty.`,
                    ],
                    jarvald => [Mood.angry, `Or at least it used to be! But things have now changed...`],
                    player => [Mood.quiz, `Changed? How do you mean, changed?`],
                    jarvald => [
                        Mood.neutral,
                        `It seems as though the sea-beasts known to us as the dagger-mouths have begun their hatching once again... And there may be others of their ilk there too.`,
                    ],
                    player => [Mood.quiz, `Dagger-mouths?`],
                    jarvald => [
                        Mood.angry,
                        `Aye, the dagger-mouths! The vile creatures lived near here once, but we had thought them all driven back to the ocean depths many moons past.`,
                    ],
                    jarvald => [
                        Mood.angry,
                        `I can only imagine a dagger-mouth queen has nested somewhere nearby, and spawned her foul brood under the sea once more, and some of them have migrated to fair Waterbirth Island.`,
                    ],
                    player => [Mood.quiz, `So you're scared they might attack Rellekka?`],
                    jarvald => [Mood.laugh, `Scared? Ha ha ha!`],
                    jarvald => [Mood.sad, `You wound us with your questioning, ${name}!`],
                    jarvald => [
                        Mood.neutral,
                        `We are glad the dagger-mouths have returned to these shores, for it means we will get the chance to hunt them once again as our ancestors did!`,
                    ],
                    jarvald => [
                        Mood.happy,
                        `When treated in the correct manner, the creatures' remains can be used to make fine battleworthy armour!`,
                    ],
                    leadTo(() => asks([...told, `Waterbirth Island?`])),
                ],
            ],
            [`Can I come?`, [player => [Mood.quiz, `Can I come?`], execute(goesAlong)]],
            [
                `Nice hat!`,
                [
                    player => [Mood.happy, `Hey, I have to say, that's a fine looking hat you are wearing there.`],
                    jarvald => [
                        Mood.happy,
                        `Aye, that it is ${name}! Skulgrimen fashioned it for me from the carcass of one of the monsters on Waterbirth Island after our last hunt!`,
                    ],
                    jarvald => [Mood.happy, `I hope to kill enough creatures to fashion some fine armour as well when next we leave!`],
                    leadTo(() => asks([...told, `Nice hat!`])),
                ],
            ],
            [`Ok, 'bye.`, [player => [Mood.neutral, `Wow, you Fremenniks sure know how to party. Well, see ya around.`]]],
        ];
        return [options => answers.filter(([option]) => !told.includes(option)).flat()];
    };
    return [
        player => [Mood.quiz, `So what are you doing here?`],
        jarvald => [Mood.neutral, `You have not heard, ${name}? I am leading an expedition to Waterbirth Island!`],
        ...asks([]),
    ];
};

/** To one of the tribe. True once they would sail with him. */
export const greetsTribe = async (player: Player, npc: Npc): Promise<boolean> => {
    const name = fremennikName(player);
    let isComing = false;
    const parts = partsOf(player);
    await dialogue(
        [player, { npc, key: 'jarvald' }],
        [
            jarvald => [Mood.happy, `Greetings, ${name}!`],
            ...(name === 'Jarvald'
                ? [
                      jarvald => [Mood.happy, `Ah, and what a glorious name that is! Worthy of only the finest warriors!`],
                      player => [Mood.laugh, `Heh. Yup, you're right there.`],
                  ]
                : []),
            jarvald => [
                Mood.neutral,
                `So what brings you back to fair Rellekka? It has been too long since you have drunk in the longhall with us and sang of your battles!`,
            ],
            options =>
                titled('What would you like to ask about?', [
                    `What Jarvald is doing.`,
                    ofTheIsland(player, () => (isComing = true)),
                    ...(parts.length
                        ? [
                              `The animal parts you have collected`,
                              [
                                  player => [Mood.neutral, `I picked up this, I was wondering if you could tell me about it...`],
                                  ...parts.flatMap(
                                      ([part, called, says]): DialogueTree => [
                                          item => [gameId(part), `You show Jarvald the ${called}...`],
                                          jarvald => [Mood.neutral, says],
                                      ],
                                  ),
                                  jarvald => [Mood.happy, `Ah, it is always a pleasure ${name}! Now did you want something more from me?`],
                                  ...NOTHING_MORE,
                              ] as DialogueTree,
                          ]
                        : []),
                    `Nothing`,
                    NOTHING_MORE,
                ]),
        ],
    );
    return isComing;
};

/** On the island. */
export const greetsHunter = (player: Player): string[] => [
    `Ah, ${fremennikName(player)}! Such glorious battle makes you feel glad of life, does it not?`,
];
export const ASKS_HUNTER = `So what say you, stay here for the hunt, or return home to sweet Rellekka to feast and drink with your tribe?`;
