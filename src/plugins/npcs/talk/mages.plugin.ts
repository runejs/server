import type { NpcInteractionAction, npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { landByTeleport } from '@plugins/items/teleports/crossing';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from './plain-talk';

/**
 * Three mages with a place of their own.
 * - Zandar Horfyre, at the top of the Dark Wizards' Tower: recorded as far as the choice (OSRS 469 t1720), faces too; the rest is the OSRS
 *   wiki's Transcript:Zandar Horfyre (rev 15023742), which the server of 2009 has word for word, and where he sends one.
 * - The wizard on the first floor of the Wizards' Tower, who makes split-bark armour: the wiki's Transcript:Wizard Jalarast (rev 14632672),
 *   the name he got later; the server of 2009 has the same. Its cloth comes from the tombs of Shades of Mort'ton, which is not built, so
 *   he has nothing to make it of yet, and says what it takes.
 * - Malignius Mortifer, south of Falador: the wiki's transcript (rev 15091327), without what later quests, Summoning and the name Gielinor
 *   brought into it. How he greets, and what he says to whoever uses something on him, is recorded (465 t11079, t11089).
 *
 * UNVERIFIED (CW-122): that the last two said this in 2006, and every face but the recorded ones. A film of 2005 to 2007 would settle it.
 */
const LUMBRIDGE_SWAMP = new Position(3217, 3177, 0);

const zandar: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'zandar' }];
    let stays = false;
    await dialogue(participants, [
        player => [Mood.quiz, `Who are you?`],
        zandar => [
            Mood.angry,
            `My name is Zandar Horfyre, and you ${player.displayName} are trespassing in my tower, not to mention attacking my students! I thank you to leave immediately!`,
        ],
        options => [
            `Ok, I was going anyway.`,
            [
                player => [Mood.neutral, `Ok, I was going anyway.`],
                zandar => [Mood.neutral, `Good! And don't forget to close the door behind you!`],
            ],
            `No, I think I'll stay for a bit.`,
            [
                player => [Mood.neutral, `No, I think I'll stay for a bit.`],
                zandar => [Mood.angry, `Actually, that wasn't an invitation. I've tried being polite, now we'll do it the hard way!`],
                execute(() => (stays = true)),
            ],
        ],
    ]);
    if (stays && landByTeleport(player, LUMBRIDGE_SWAMP.copy())) {
        await dialogue(
            [player],
            [player => [Mood.angry, `Zamorak curse that mage!`], player => [Mood.laugh, `Actually, I guess he already has!`]],
        );
    }
};

const LOOK_FOR_IT: DialogueTree = [player => [Mood.neutral, `Okay, guess I'll go looking then!`]];
const makeMeSome: DialogueTree = [
    player => [Mood.quiz, `Can you make me some?`],
    npc => [
        Mood.neutral,
        `I need bark from a hollow tree, and some fine cloth. Unfortunately both these items can only be found in Morytania, especially the cloth which is found in the tombs of shades.`,
    ],
    npc => [Mood.neutral, `Of course I'd happily sell you some at a discounted price if you bring me those items.`],
    options => [
        `Okay, guess I'll go looking then!`,
        LOOK_FOR_IT,
        `Okay, how much do I need?`,
        [
            player => [Mood.quiz, `Okay, how much do I need?`],
            npc => [
                Mood.neutral,
                `I need 1 piece of each for either gloves or boots, 2 pieces of each for a hat, 3 pieces of each for leggings, and 4 pieces of each for a top.`,
            ],
            npc => [
                Mood.neutral,
                `I'll charge you 1,000 coins for either gloves or boots, 6,000 coins for a hat, 32,000 coins for leggings, and 37,000 for a top.`,
            ],
            ...LOOK_FOR_IT,
        ],
    ],
];
const hardToGet: DialogueTree = [
    npc => [Mood.sad, `It's actually very easy for me to make, but I've been having trouble getting hold of the pieces.`],
    options => [`Well good luck with that.`, [player => [Mood.neutral, `Well good luck with that.`]], `Can you make me some?`, makeMeSome],
];
const armourMaker: DialogueTree = [
    npc => [Mood.quiz, `Hello there, can I help you?`],
    options => [
        `What do you do here?`,
        [
            player => [Mood.quiz, `What do you do here?`],
            npc => [Mood.neutral, `I've been studying the practice of making split-bark armour.`],
            options => [
                `Split-bark armour, what's that?`,
                [
                    player => [Mood.quiz, `Split-bark armour, what's that?`],
                    npc => [
                        Mood.neutral,
                        `Split-bark armour is special armour for mages. It's much more resistant to physical attacks than normal robes.`,
                    ],
                    ...hardToGet,
                ],
                `Can you make me some?`,
                makeMeSome,
            ],
        ],
        `What's that you're wearing?`,
        [
            player => [Mood.quiz, `What's that you're wearing?`],
            npc => [
                Mood.neutral,
                `This is split-bark armour, it's special armour for mages. It's much more resistant to physical attacks than normal robes.`,
            ],
            ...hardToGet,
        ],
        `No thanks.`,
        [player => [Mood.neutral, `No thanks.`]],
    ],
];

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

const malignius = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const participants = [player, { npc, key: 'npc' }];
    let next: Question | null = null;
    await dialogue(participants, [
        npc => [Mood.neutral, `So, ${player.displayName}, your curiosity leads you to speak to me?`],
        options => [
            `Who are you and what are you doing here?`,
            [...whoHeIs, execute(() => (next = 'bye'))],
            `Can you teach me something about magic?`,
            aboutMagic(player),
        ],
    ]);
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

export default {
    pluginId: 'rs:mages_talk',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:zandar_horfyre',
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: zandar,
        },
        plainTalk('rs:wizard:1263', armourMaker),
        {
            type: 'npc_interaction',
            npcs: 'rs:malignius_mortifer',
            options: 'talk-to',
            walkTo: true,
            priority: -20,
            mayPass: true,
            handler: malignius,
        },
        {
            type: 'item_on_npc',
            npcs: 'rs:malignius_mortifer',
            walkTo: true,
            handler: async ({ player, npc }) => {
                await dialogue([player, { npc, key: 'npc' }], [npc => [Mood.angry, `Oi - stop waving your items at me!`]]);
            },
        },
    ],
} as ContentPlugin;
