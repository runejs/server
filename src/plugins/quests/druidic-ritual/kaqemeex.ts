import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { canAffordSkillcape, hasRoomForSkillcape, isMaster, sellSkillcape } from '@plugins/items/capes/skillcape-sale';
import { type GoTo, type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { KAQEMEEX, QUEST_ID, Stage, stageOf } from './stages';

/**
 * Kaqemeex at the stone circle north of Taverley: Lost City 377's kaqemeex.rs2, whose words are those of three films wherever they
 * show him: n8RIbXtW5V4 (22 July 2006), uWhSsATZubQ (the game of August 2007) and 4o0_I0tTeRQ (15 October 2007). OSRS has since
 * reworded some, and that last film the explanation ("clean each herb", which this cache still identifies).
 *
 * The end as on the three: his word from Sanfew, at once the quest's scroll, and once that is closed the fundamentals of Herblore,
 * with the level gained shown last.
 */
// UNVERIFIED (CQ-57): what he says to "Who are you?", "Did you build this?", "So... is there anything in this for me?" and "No, that
// doesn't sound very interesting.", to a player back too soon and to one who has done the quest, and his faces: Lost City 377's and the
// OSRS transcript's. The films have these choices but never pick them. A film that does would settle it.

type Label =
    | 'start'
    | 'whoAreYou'
    | 'didYouBuild'
    | 'leaving'
    | 'aboutGuthix'
    | 'searchOfQuest'
    | 'darkWizards'
    | 'ourCircle'
    | 'agree'
    | 'notInterested';

const HOOD = 'rs:herblore_hood';

const DARK_WIZARDS = 'What about the stone circle full of dark wizards?';
const LEAVING = "Well, I'll be on my way now.";
const AGREE = 'Ok, I will try and help.';
const NOT_INTERESTED = "No, that doesn't sound very interesting.";

/** The explanation, and again on asking: box by box as in the game of August 2007 (uWhSsATZubQ, 11:57 to 12:31). */
export const fundamentals: DialogueTree = [
    kaqemeex => [Mood.neutral, `Herblore is the skill of working with herbs and other ingredients, to make useful potions and poison.`],
    kaqemeex => [Mood.neutral, `First you will need a vial, which can be found or made with the crafting skill.`],
    kaqemeex => [Mood.neutral, `Then you must gather the herbs needed to make the potion you want.`],
    kaqemeex => [
        Mood.neutral,
        `Refer to the Council's instructions in the Skills section of the website for the items needed to make a particular kind of potion.`,
    ],
    kaqemeex => [
        Mood.neutral,
        `You must fill your vial with water and add the ingredients you need. There are normally 2 ingredients to each type of potion.`,
    ],
    kaqemeex => [Mood.neutral, `Bear in mind, you must first identify each herb, to see what it is.`],
    kaqemeex => [
        Mood.neutral,
        `You may also have to grind some herbs before you can use them. You will need a pestle and mortar in order to do this.`,
    ],
    kaqemeex => [Mood.neutral, `Herbs can be found on the ground, and are also dropped by some monsters when you kill them.`],
    kaqemeex => [Mood.neutral, `Let's try an example Attack potion: The first ingredient is Guam leaf; the next is Eye of Newt.`],
    kaqemeex => [Mood.neutral, `Mix these in your water-filled vial, and you will produce an Attack potion.`],
    kaqemeex => [Mood.neutral, `Drink this potion to increase your Attack level.`],
    kaqemeex => [Mood.neutral, `Different potions also require different Herblore levels before you can make them.`],
    kaqemeex => [
        Mood.neutral,
        `Once again, check the instructions found on the Council's website for the levels needed to make a particular potion.`,
    ],
    kaqemeex => [Mood.happy, `Good luck with your Herblore practices, Good day Adventurer.`],
    player => [Mood.happy, `Thanks for your help.`],
];

const startParts = (player: Player): Parts<Label> => ({
    start: (goTo: GoTo<Label>): DialogueTree => [
        kaqemeex => [Mood.quiz, `What brings you to our holy monument?`],
        options => [
            `Who are you?`,
            [goTo('whoAreYou')],
            `I'm in search of a quest.`,
            [goTo('searchOfQuest')],
            `Did you build this?`,
            [goTo('didYouBuild')],
        ],
    ],
    whoAreYou: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `Who are you?`],
        kaqemeex => [
            Mood.neutral,
            `We are the druids of Guthix. We worship our god at our famous stone circles. You will find them located throughout these lands.`,
        ],
        options => [
            DARK_WIZARDS,
            [goTo('darkWizards')],
            `So what's so good about Guthix?`,
            [goTo('aboutGuthix')],
            LEAVING,
            [goTo('leaving')],
        ],
    ],
    didYouBuild: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `Did you build this?`],
        kaqemeex => [
            Mood.neutral,
            `What, personally? No, of course I didn't. However, our forefathers did. The first Druids of Guthix built many stone circles across these lands over eight hundred years ago.`,
        ],
        kaqemeex => [Mood.sad, `Unfortunately we only know of two remaining, and of those only one is usable by us anymore.`],
        // "I'm in search of a quest" without a full stop, as both Lost City and OSRS have it
        options => [DARK_WIZARDS, [goTo('darkWizards')], `I'm in search of a quest`, [goTo('searchOfQuest')], LEAVING, [goTo('leaving')]],
    ],
    leaving: (): DialogueTree => [
        player => [Mood.neutral, LEAVING],
        kaqemeex => [Mood.neutral, `Goodbye adventurer. I feel we shall meet again.`],
    ],
    aboutGuthix: (): DialogueTree => [
        player => [Mood.quiz, `So what's so good about Guthix?`],
        kaqemeex => [
            Mood.neutral,
            `Guthix is the oldest and most powerful god in RuneScape. His existence is vital to this world. He is the god of balance, and nature; he is also a very part of this world.`,
        ],
        kaqemeex => [
            Mood.neutral,
            `He exists in the trees, and the flowers, the water and the rocks. He is everywhere. His purpose is to ensure balance in everything in this world, and as such we worship him.`,
        ],
        player => [Mood.confused, `He sounds kind of boring...`],
        kaqemeex => [Mood.neutral, `Some day when your mind achieves enlightenment you will see the true beauty of his power.`],
    ],
    searchOfQuest: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `I'm in search of a quest.`],
        kaqemeex => [
            Mood.neutral,
            `Hmm. I think I may have a worthwhile quest for you actually. I don't know if you are familiar with the stone circle south of Varrock or not, but...`,
        ],
        goTo('ourCircle'),
    ],
    darkWizards: (goTo: GoTo<Label>): DialogueTree => [player => [Mood.quiz, DARK_WIZARDS], goTo('ourCircle')],
    ourCircle: (goTo: GoTo<Label>): DialogueTree => [
        kaqemeex => [
            Mood.neutral,
            `That used to be OUR stone circle. Unfortunately, many many years ago, dark wizards cast a wicked spell upon it so that they could corrupt its power for their own evil ends.`,
        ],
        kaqemeex => [
            Mood.neutral,
            `When they cursed the rocks for their rituals they made them useless to us and our magics. We require a brave adventurer to go on a quest for us to help purify the circle of Varrock.`,
        ],
        options => [
            AGREE,
            [goTo('agree')],
            NOT_INTERESTED,
            [goTo('notInterested')],
            `So... is there anything in this for me?`,
            [
                // The faces are Lost City's guess; its lines come from RuneScape Classic
                player => [Mood.quiz, `So... is there anything in this for me?`],
                kaqemeex => [
                    Mood.neutral,
                    `We druids value wisdom over wealth, so if you expect material gain, you will be disappointed. We are, however, very skilled in the art of Herblore, which we will share with you`,
                ],
                kaqemeex => [
                    Mood.neutral,
                    `if you can assist us with this task. You may find such wisdom a greater reward than mere money.`,
                ],
                options => [AGREE, [goTo('agree')], NOT_INTERESTED, [goTo('notInterested')]],
            ],
        ],
    ],
    agree: (): DialogueTree => [
        player => [Mood.neutral, AGREE],
        execute(() => {
            if (stageOf(player) === Stage.notStarted) {
                player.setQuestProgress(QUEST_ID, Stage.started);
            }
        }),
        kaqemeex => [
            Mood.neutral,
            `Excellent. Go to the village south of this place and speak to my fellow Sanfew who is working on the purification ritual. He knows better than I what is required to complete it.`,
        ],
        player => [Mood.neutral, `Will do.`],
    ],
    notInterested: (): DialogueTree => [
        player => [Mood.confused, NOT_INTERESTED],
        kaqemeex => [
            Mood.neutral,
            `I will not try and change your mind adventurer. Some day when you have matured you may reconsider your position. We will wait until then.`,
        ],
    ],
});

const goSeeSanfew: DialogueTree = [
    kaqemeex => [
        Mood.neutral,
        `Hello again, adventurer. You will need to speak to my fellow druid Sanfew in the village south of here to continue in your quest.`,
    ],
    player => [Mood.happy, `Ok, thanks.`],
];

/** What came of a talk about the cape, done once it is over. */
type Bargain = 'cape' | null;

/**
 * The Skillcape of Herblore, which the skill masters sold from 18 October 2006.
 */
// UNVERIFIED (CQ-58): the words. The choices are OSRS's (one recorded, 3131), the answers the RS3 wiki's where OSRS's name the
// cape's later perks; the faces are neutral. A film of a master selling this cape would settle it.
const aboutCape = (player: Player, bargain: (what: Bargain) => void): [string, DialogueTree] => {
    if (!isMaster(player, 'herblore')) {
        return [
            `What must I do to wear a Herblore skillcape?`,
            [
                player => [Mood.neutral, `What must I do to wear a Herblore skillcape?`],
                kaqemeex => [
                    Mood.neutral,
                    `To earn the right to wear any skillcape you need to have mastered that skill to the highest level possible and it is no different for Herblore. When you have achieved a level of 99, come back and talk to me again.`,
                ],
            ],
        ];
    }
    return [
        `May I buy a Herblore skillcape, please?`,
        [
            player => [Mood.neutral, `May I buy a Herblore skillcape, please?`],
            kaqemeex => [
                Mood.neutral,
                `Most certainly; it has been a pleasure to watch you grow as a herbalist. I am privileged to have been instrumental in your learning, but I must ask for a donation of 99,000 coins to cover the expense of the cape.`,
            ],
            options => [
                `I'm afraid that's too much money for me.`,
                [
                    player => [Mood.neutral, `I'm afraid that's too much money for me.`],
                    kaqemeex => [
                        Mood.neutral,
                        `Not at all; there are many other adventurers who would love the opportunity to purchase such a prestigious item. You can find me here if you change your mind.`,
                    ],
                ],
                `Okay, here's 99,000 coins.`,
                [player => [Mood.neutral, `Okay, here's 99,000 coins.`], execute(() => bargain('cape'))],
            ],
        ],
    ];
};

const sellCape = async (player: Player, participants: Parameters<typeof dialogue>[0]): Promise<void> => {
    if (!canAffordSkillcape(player)) {
        await dialogue(participants, [
            player => [Mood.neutral, `But, unfortunately, I don't have enough money with me.`],
            kaqemeex => [Mood.neutral, `Well, come back and see me when you do.`],
        ]);
        return;
    }
    if (!hasRoomForSkillcape(player)) {
        await dialogue(participants, [
            kaqemeex => [
                Mood.neutral,
                `Unfortunately all Skillcapes are only available with a free hood, it's part of a skill promotion deal; buy one get one free, you know. So you'll need to free up some inventory space before I can sell you one.`,
            ],
        ]);
        return;
    }
    sellSkillcape(player, 'herblore', HOOD);
    await dialogue(participants, [kaqemeex => [Mood.neutral, `Good luck to you, ${player.displayName}.`]]);
};

/** After the quest: Lost City 377's lines (RuneScape Classic's), which OSRS still has (recording 3131), and the cape. */
const howIsTheHerblore = (player: Player, bargain: (what: Bargain) => void): DialogueTree => [
    kaqemeex => [Mood.neutral, `Hello again. How is the Herblore going?`],
    options => [
        `Very well, thank you.`,
        [player => [Mood.neutral, `Very well, thank you.`], kaqemeex => [Mood.neutral, `That is good to hear.`]],
        ...(isMaster(player, 'herblore')
            ? []
            : [
                  `I need more practice at it.`,
                  [player => [Mood.neutral, `I need more practice at it...`], kaqemeex => [Mood.neutral, `Persistence is key to success.`]],
              ]),
        `Can you explain the fundamentals again?`,
        [
            player => [Mood.confused, `Can you explain the fundamentals again?`],
            kaqemeex => [Mood.neutral, `Indeed I will...`],
            ...fundamentals,
        ],
        ...aboutCape(player, bargain),
    ],
];

/**
 * The fundamentals, once the quest's scroll is closed. Asked for before the reward's experience and with a level-up's own wait, so
 * that they keep their place before it and the level gained is shown last.
 */
export const teachFundamentals = (player: Player): void =>
    void player.showWhenFree(
        () =>
            void dialogue(
                [player, { npc: KAQEMEEX, key: 'kaqemeex' }],
                [kaqemeex => [Mood.happy, `I will now explain the fundamentals of Herblore:`], ...fundamentals],
            ),
        { wait: 1 },
    );

/** The quest complete as he says so; a player who walks off in the middle of it is told again. */
const completion = async (player: Player, participants: Parameters<typeof dialogue>[0]): Promise<void> => {
    const told = await dialogue(participants, [
        kaqemeex => [
            Mood.neutral,
            `I have word from Sanfew that you have been very helpful in assisting him with his preparations for the purification ritual. As promised I will now teach you the ancient arts of Herblore.`,
        ],
    ]);
    if (!told || stageOf(player) !== Stage.givenIngredients) {
        return;
    }
    player.setQuestProgress(QUEST_ID, 'complete');
};

export const talkToKaqemeex: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'kaqemeex' }];
    const stage = stageOf(player);
    if (!(await dialogue(participants, [player => [Mood.neutral, `Hello there.`]]))) {
        return;
    }
    if (stage === Stage.notStarted) {
        await converse(participants, startParts(player), 'start');
    } else if (stage === Stage.givenIngredients) {
        await completion(player, participants);
    } else if (stage === 'complete') {
        let wants: Bargain = null;
        const finished = await dialogue(
            participants,
            howIsTheHerblore(player, what => (wants = what)),
        );
        if (finished && wants) {
            await sellCape(player, participants);
        }
    } else {
        await dialogue(participants, goSeeSanfew);
    }
};
