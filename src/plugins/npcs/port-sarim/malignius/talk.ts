import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { turnsIntoMushroom } from './mushroom';

/**
 * What Malignius Mortifer says: the OSRS wiki's transcript (rev 15091327), without what later quests, Summoning and the name Gielinor brought
 * into it. How he greets, and what one hears who asks for his clothes, is recorded (OSRS 466 t1725 to t1738, t4437 to t4466).
 *
 * UNVERIFIED (CW-122): that he said this in 2006, and every face but the recorded ones. A film of 2005 to 2007 would settle it.
 */
const hasDone = (player: Player, quest: string): boolean =>
    player.quests.some(({ questId, progress }) => questId === quest && progress === 'complete');

const aboutMagic = (player: Player): DialogueTree => {
    const asks: DialogueTree = [player => [Mood.quiz, `Can you teach me something about magic?`]];
    if (!hasDone(player, 'rs:rune_mysteries')) {
        return [
            ...asks,
            npc => [
                Mood.neutral,
                `I see no glimmer of understanding in your eyes; my time would be wasted trying to teach you of the subtle arts.`,
            ],
            npc => [
                Mood.neutral,
                `If you are truly interested in magic, perhaps you should go and speak to the Duke of Lumbridge, who lives east of this place. Perchance he will have a mission for you that will teach you something.`,
            ],
        ];
    }
    return [
        ...asks,
        npc => [
            Mood.neutral,
            `Ah, you are an inquisitive fellow. I shall speak of the great Wizards' Tower, destroyed by fire many years ago...`,
        ],
        npc => [
            Mood.neutral,
            `Many say it was the greatest building in the history of RuneScape, a magnificent monument to human ingenuity.`,
        ],
        npc => [Mood.neutral, `Yet when humans are offered great power, they so often buy it at the cost of their principles.`],
        npc => [
            Mood.angry,
            `Wizards who claimed allegiance to Saradomin began to insist that magic be restricted to the few they deemed 'worthy' of such powers.`,
        ],
        npc => [
            Mood.angry,
            `Before long, those who did not share their fatuous obsession with Saradomin were excluded from the Tower completely. This state of affairs could not continue.`,
        ],
        npc => [
            Mood.neutral,
            `One dark night, a brave band of magi loyal to the great Lord Zamorak stormed the Tower. Despite heavy losses, they fought their way up the levels until they reached the Great Library.`,
        ],
        npc => [
            Mood.neutral,
            `Alas, they were trapped and could not steal the precious records. But before they could be defeated, the bravest of them took it upon himself to blast the writings into nothingness, destroying the library.`,
        ],
        npc => [
            Mood.neutral,
            `The ensuing fire raced through the tower, and none escaped its fury. Some say that Lord Zamorak himself fanned the flames to ensure the destruction of his enemies!`,
        ],
        ...(hasDone(player, 'rs:enter_the_abyss')
            ? [
                  npc => [
                      Mood.happy,
                      `Much of that knowledge was lost, and some has never yet been rediscovered. Still, your efforts on behalf of my colleagues have not been wasted! Once again, the forces of Zamorak can create unlimited runestones!`,
                  ],
                  npc => [Mood.happy, `May the world cower in its boots!`],
                  player => [Mood.confused, `I see...`],
                  npc => [Mood.neutral, `I bid you farewell for now.`],
              ]
            : [
                  npc => [
                      Mood.neutral,
                      `Much of that knowledge was lost, and some has never yet been rediscovered. Still, the power of magic remains in the world, and we who dedicate our lives to its study may yet perform great works...`,
                  ],
                  player => [Mood.neutral, `Thanks, I'll be going now.`],
                  npc => [Mood.neutral, `As you wish.`],
              ]),
    ];
};

type Question = 'melzar' | 'fungi' | 'bye';
const ASKED: Record<Question, string> = {
    melzar: `What happened to Melzar?`,
    fungi: `Why do you keep making fungi appear?`,
    bye: `Thanks, I'll be off now.`,
};
const ANSWERED: Record<Question, DialogueTree> = {
    melzar: [
        npc => [
            Mood.neutral,
            `The forces required to wield power over the dead are very difficult to control. Melzar's concentration slipped, and his spell rebounded upon him.`,
        ],
        npc => [
            Mood.neutral,
            `Although he did not die, his mind broke. Now he dwells amidst the beasts that fill his strange home, and when he attempts to do magic he gets... amusing results.`,
        ],
    ],
    fungi: [
        npc => [
            Mood.neutral,
            `Necromancy is... still not fully understood. So few people dare to study it. Although my spells usually raise whichever undead creature I desire, they sometimes misfire. As Melzar has learnt!`,
        ],
    ],
    bye: [],
};
const whoHeIs: DialogueTree = [
    player => [Mood.quiz, `Who are you and what are you doing here?`],
    npc => [
        Mood.neutral,
        `I am the great Malignius Mortifer, wielder of strange and terrible powers. These lowly followers of mine are dedicated students of the magical arts. Their business is to follow me and learn all they can.`,
    ],
    player => [Mood.neutral, `They don't look very tough.`],
    npc => [Mood.neutral, `You may believe that, but even if you strike one down, another will rise up within minutes.`],
    player => [Mood.neutral, `Yeah, right.`],
    npc => [
        Mood.neutral,
        `Each of my followers is a master of his chosen element. His life becomes bound to that element in a way you could not hope to understand.`,
    ],
    player => [Mood.quiz, `And what do you do?`],
    npc => [
        Mood.happy,
        `I am mastering a branch of magic that few dare to attempt: Necromancy! The fools in the Guild of Wizards shun anyone who practices this art, but there are a few in this land who know the rudiments.`,
    ],
    npc => [
        Mood.neutral,
        `Grayzag and Invrigar... Even Melzar studied the methods of necromancy, until an accident affected his mind. Now his spells tend to result in...`,
    ],
    npc => [Mood.neutral, `... well, let us simply say that he does NOT raise armies of undead minions.`],
];

const clothesLikeHis: DialogueTree = [
    player => [Mood.quiz, `Where can I get clothes like those?`],
    npc => [
        Mood.angry,
        `Bah! Our garments are an outward sign of our dominance of the magical arts. You cannot simply buy them in a shop!`,
    ],
    player => [Mood.quiz, `What happens if I kill you and take them?`],
    npc => [Mood.angry, `Try it and see!`],
    player => [Mood.quiz, `How about if you teach me enough about magic so I can wear those clothes too?`],
    npc => [Mood.angry, `How about if I turn you into a mushroom to make you stop bothering me?`],
];

export const talkToMalignius = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const participants = [player, { npc, key: 'npc' }];
    let next: Question | null = null;
    let isAnnoyed = false;
    await dialogue(participants, [
        npc => [Mood.neutral, `So, ${player.displayName}, your curiosity leads you to speak to me?`],
        options => [
            `Who are you and what are you doing here?`,
            [...whoHeIs, execute(() => (next = 'bye'))],
            `Can you teach me something about magic?`,
            aboutMagic(player),
            `Where can I get clothes like those?`,
            [...clothesLikeHis, execute(() => (isAnnoyed = true))],
            `Actually, I don't want to talk to you.`,
            [player => [Mood.neutral, `Actually, I don't want to talk to you.`], npc => [Mood.angry, `Bah! Then go away!`]],
        ],
    ]);
    if (isAnnoyed) {
        await turnsIntoMushroom(player, npc);
        return;
    }
    // Heard out who he is, one may ask on until one has had enough
    for (let asks = next !== null; asks; ) {
        const chosen: { question?: Question } = {};
        await dialogue(participants, [
            options =>
                (Object.keys(ASKED) as Question[]).flatMap(question => [
                    ASKED[question],
                    [player => [Mood.quiz, ASKED[question]], ...ANSWERED[question], execute(() => (chosen.question = question))],
                ]),
        ]);
        asks = chosen.question === 'melzar' || chosen.question === 'fungi';
        if (chosen.question === 'bye') {
            await dialogue(participants, [
                npc => [Mood.neutral, `I am sure your curiosity will eventually draw you to speak to me again, ${player.displayName}.`],
            ]);
        }
    }
};
