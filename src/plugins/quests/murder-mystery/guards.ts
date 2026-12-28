import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import {
    Poison,
    QUEST_ID,
    SUSPECTS,
    begins,
    closesCase,
    hasFoundThread,
    hasMatchedPrints,
    isDone,
    isUnderWay,
    murdererOf,
    poisonOf,
} from './case';
import { handsOverEvidence } from './evidence';

/** The guards about the mansion, who are out of their depth: murder_guard.rs2. UNVERIFIED (MT-89). */
const WHAT_TO_DO: DialogueTree = [
    player => [Mood.neutral, `What should I be doing to help?`],
    guard => [
        Mood.neutral,
        `Look around and investigate who might be responsible. The Sarge said every murder leaves clues to who done it, but frankly we're out of our depth here.`,
    ],
];
const HOW_HE_DIED: DialogueTree = [
    player => [Mood.neutral, `How did Lord Sinclair die?`],
    guard => [
        Mood.confused,
        `Well, it's all very mysterious. Mary, the maid, found the body in the study next to his bedroom on the east wing of the ground floor.`,
    ],
    guard => [
        Mood.neutral,
        `The door was found locked from the inside, and he seemed to have been stabbed, but there was an odd smell in the room. Frankly, I'm stumped.`,
    ],
];

const asksForHelp = (player: Player): DialogueTree => [
    player => [Mood.neutral, `What's going on here?`],
    guard => [
        Mood.sad,
        `Oh, it's terrible! Lord Sinclair has been murdered and we don't have any clues as to who or why. We're totally baffled!`,
    ],
    guard => [Mood.sad, `If you can help us we will be very grateful.`],
    options => [
        `Sure, I'll help.`,
        [player => [Mood.happy, `Sure, I'll help!`], execute(() => begins(player)), guard => [Mood.happy, `Thanks a lot!`], ...WHAT_TO_DO],
        `You should do your own dirty work.`,
        [
            player => [Mood.neutral, `You should do your own dirty work.`],
            guard => [
                Mood.neutral,
                `Get lost then, this is private property! ...Unless you'd like to be taken in for questioning yourself?`,
            ],
        ],
    ],
];

// --- Accused without proof ---

const NO_EVIDENCE: DialogueTree = [
    text => `You tell the guard who you suspect of the crime.`,
    guard => [Mood.happy, `Great work. Show me the evidence, and we'll take them to the dungeons.`],
    guard => [Mood.confused, `You DO have evidence of their crime, right?`],
    player => [Mood.confused, `Uh....`],
    guard => [
        Mood.neutral,
        `Tch. You wouldn't last a day in the guards with sloppy thinking like that. Come see me when you have some proof of your accusations.`,
    ],
];
const anyOf = (...names: string[]): unknown[] => names.flatMap(name => [name, NO_EVIDENCE]);
const WHICH_ONE: DialogueTree[number] = guard => [Mood.confused, `Oh really? Which one?`];

const accusesSomebody = (accusesButler: DialogueTree): DialogueTree => [
    guard => [Mood.happy, `Really? That was quick work! Who?`],
    options => [
        'It was an intruder!',
        [
            player => [Mood.neutral, `It was an intruder!`],
            guard => [
                Mood.neutral,
                `That's what we were thinking too. That someone broke in to steal something, was discovered by Lord Sinclair, stabbed him and ran.`,
            ],
            guard => [Mood.confused, `It's odd that apparently nothing was stolen though... Find out something has been stolen,`],
            guard => [
                Mood.neutral,
                `and the case is closed, but the murdered man was a friend of the King, and it's more than my job's worth not to investigate fully.`,
            ],
        ],
        'The butler did it!',
        accusesButler,
        'It was one of the servants!',
        [
            player => [Mood.neutral, `It was one of the servants!`],
            guard => [Mood.neutral, `Oh really? Which one?`],
            options => [
                'It was one of the women...',
                [
                    // The game's own: here without the dots
                    player => [Mood.neutral, `It was one of the women`],
                    WHICH_ONE,
                    options => anyOf('It was SO obviously Louisa the cook.', 'It MUST have been Mary the maid.'),
                ],
                'It was one of the men...',
                [
                    player => [Mood.neutral, `It was one of the men...`],
                    WHICH_ONE,
                    options => [
                        ...anyOf('It can ONLY Be Donovan the handyman.', 'Pierre the dog handler. No question.'),
                        'Hobbes the butler. The butler ALWAYS did it.',
                        accusesButler,
                        ...anyOf('You MUST know it was Stanford the gardener...'),
                    ],
                ],
            ],
        ],
        'It was one of his family!',
        [
            player => [Mood.neutral, `It was one of his family!`],
            guard => [Mood.neutral, `Oh really? Which one?`],
            options => [
                'It was one of the women...',
                [
                    player => [Mood.neutral, `It was one of the women...`],
                    WHICH_ONE,
                    options => anyOf('I KNOW it was Anna.', 'I am SO sure it was Carol.', `I'll bet you ANYTHING it was Elizabeth.`),
                ],
                'It was one of the men...',
                [
                    player => [Mood.neutral, `It was one of the men...`],
                    WHICH_ONE,
                    options =>
                        anyOf(`I'm certain it was Bob.`, 'It was David. No doubt about it.', `If it wasn't Frank I'll eat my shoes!`),
                ],
            ],
        ],
    ],
];

// --- With proof ---

const threadProof: DialogueTree = [
    player => [Mood.happy, `I have proof that it wasn't any of the servants!`],
    text => `You show the guard the thread you found on the window.`,
    player => [Mood.neutral, `All the servants dress in black so it couldn't have been one of them.`],
    guard => [Mood.neutral, `That's some good work there. I guess it wasn't a servant. You still haven't proved who did do it though.`],
];
const printProof = (name: string): DialogueTree => [
    player => [Mood.happy, `I have the finger prints of the culprit!`],
    player => [
        Mood.neutral,
        `I have ${name}'s finger prints here. You can see for yourself they match the finger prints on the murder weapon exactly.`,
    ],
    text => `You show the guard the finger prints evidence.`,
    guard => [
        Mood.neutral,
        `... I'm impressed. How on earth did you think of something like that? I've never heard of such a technique for finding criminals before!`,
    ],
    guard => [
        Mood.neutral,
        `This will come in very handy in the future but we can't arrest someone on just this. I'm afraid you'll still need to find more evidence before we can close this case completely.`,
    ],
];
const poisonProof = (player: Player): DialogueTree => {
    const murderer = murdererOf(player);
    const { name, lie } = SUSPECTS[murderer];
    const of = { elizabeth: 'mosquitos at the ', frank: 'tarnished ' }[murderer as string] ?? '';
    return [
        player => [Mood.confused, `I have proof that ${name} is lying about the poison.`],
        guard => [Mood.neutral, `Oh really? How did you get that?`],
        text => `You tell the guard about the ${of}${lie}.`,
        guard => [
            Mood.neutral,
            `Hmm. That's some good detective work there. We need more evidence before we can close the case though. Keep up the good work!`,
        ],
    ];
};

/** All three together. `handsOver` is done as the box that says so has been read. */
const conclusiveProof = (player: Player, handsOver: () => void): DialogueTree => {
    const { name, lie, their, them } = SUSPECTS[murdererOf(player)];
    return [
        player => [Mood.happy, `I have conclusive proof who the killer was.`],
        guard => [Mood.happy, `You do? That's excellent work. Let's hear it then.`],
        player => [Mood.neutral, `I don't think it was an intruder, and I don't think Lord Sinclair was killed by being stabbed.`],
        guard => [Mood.neutral, `Hmmm? Really? Why not?`],
        player => [Mood.happy, `Nobody heard the guard dog barking, which it would have if it had been an intruder who was responsible.`],
        player => [
            Mood.neutral,
            `Nobody heard any signs of a struggle either. I think the knife was there to throw suspicion away from the real culprit.`,
        ],
        guard => [Mood.neutral, `Yes, that makes sense. But who did do it then?`],
        text => `You prove to the guard the thread matches ${name}'s clothes.`,
        guard => [Mood.neutral, `Yes, I'd have to agree with that... but we need more evidence!`],
        text => `You prove to the guard ${name} did not use poison on the ${lie}.`,
        guard => [
            Mood.neutral,
            `Excellent work - have you considered a career as a detective? But I'm afraid it's still not quite enough...`,
        ],
        text => `You match ${name}'s finger prints with those on the dagger found in the body of Lord Sinclair.`,
        guard => [
            Mood.happy,
            `Yes. There's no doubt about it. It must have been ${name} who killed ${their} father. All of the guards must congratulate you on your excellent work in helping us to solve this case.`,
        ],
        guard => [
            Mood.neutral,
            `We don't have many murders here in RuneScape and I'm afraid we wouldn't have been able to solve it by ourselves. We will hold ${them} here under house arrest until such time as we bring ${them} to trial.`,
        ],
        guard => [
            Mood.neutral,
            `You have our gratitude, and I'm sure the rest of the family's as well, in helping to apprehend the murderer. I'll just take the evidence from you now.`,
        ],
        text => `You hand over all the evidence.`,
        execute(handsOver),
        guard => [Mood.happy, `Please accept this reward from the family!`],
    ];
};

const SHOWS = {
    thread: `I have proof that it wasn't any of the servants.`,
    poison: 'I have proof one of the family lied about the poison.',
    prints: 'I have the finger prints of the culprit.',
} as const;

/** What one can say who did it by: nothing, each piece by itself, a choice between two, or all three at once. */
const knowsWho = (player: Player, accusesButler: DialogueTree, handsOver: () => void): DialogueTree => {
    const pieces = [
        ...(hasFoundThread(player) ? [[SHOWS.thread, threadProof] as const] : []),
        ...(poisonOf(player) === Poison.disproved ? [[SHOWS.poison, poisonProof(player)] as const] : []),
        ...(hasMatchedPrints(player) ? [[SHOWS.prints, printProof(SUSPECTS[murdererOf(player)].name)] as const] : []),
    ];
    const [one, two, three] = pieces;
    if (three) {
        return conclusiveProof(player, handsOver);
    }
    if (two) {
        return [options => pieces.flat()];
    }
    return one ? one[1] : accusesSomebody(accusesButler);
};

const asked = (player: Player, accusesButler: DialogueTree, handsOver: () => void): DialogueTree => [
    options => [
        'What should I be doing to help again?',
        WHAT_TO_DO,
        'How did Lord Sinclair die?',
        HOW_HE_DIED,
        'I know who did it!',
        [player => [Mood.happy, `I know who did it!`], leadTo(() => knowsWho(player, accusesButler, handsOver))],
    ],
];

const AFTERWARDS: DialogueTree = [
    guard => [
        Mood.happy,
        `Excellent work on solving the murder! All of the guards I know are very impressed, and don't worry, we have the murderer under guard until they can be taken to trial.`,
    ],
    player => [Mood.confused, `Is there anything else I can do?`],
    guard => [Mood.happy, `No, your work here is done.`],
];

/** p_delay(3). UNVERIFIED (MT-89). */
const THINKS_FOR = 3;

const investigates = async (player: Player, guard: Npc): Promise<void> => {
    let isButler = false;
    let solves = (): void => {};
    const accusesButler: DialogueTree = [
        player => [Mood.happy, `The butler did it!`],
        guard => [
            Mood.confused,
            `I hope you have proof to that effect. We have to arrest someone for this and it seems to me that only the actual murderer would gain by falsely accusing someone.`,
        ],
        execute(() => {
            isButler = true;
        }),
    ];
    const handsOver = (): void => {
        handsOverEvidence(player);
        // Whoever has handed it over has solved it, whatever becomes of the last box
        solves = evenIfTheyLeave(player, () => {
            closesCase(player);
            player.setQuestProgress(QUEST_ID, 'complete');
        });
    };
    const talks = (tree: DialogueTree): Promise<boolean> => dialogue([player, { npc: guard, key: 'guard' }], tree);
    try {
        await talks(asked(player, accusesButler, handsOver));
    } finally {
        solves();
    }
    if (isButler && (await waitsThere(player, THINKS_FOR)) && guard.exists) {
        await talks([guard => [Mood.neutral, `Although having said that the butler is kind of shifty looking...`]]);
    }
};

export const talkToGuard = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (isUnderWay(player)) {
        await investigates(player, npc);
        return;
    }
    await dialogue([player, { npc, key: 'guard' }], isDone(player) ? AFTERWARDS : asksForHelp(player));
};
