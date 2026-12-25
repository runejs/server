import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { PlayerQuest, QuestJournalHandler } from '@engine/config/quest-config';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { Emote, dialogue, execute, goto } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Quest } from '@engine/world/actor/player/quest';

const journalHandler: QuestJournalHandler = {
    0: `I can start this quest by speaking to the <col=800000>Cook</col> in the
        <col=800000>Kitchen</col> on the ground floor of <col=800000>Lumbridge Castle</col>.`,

    50: player => {
        let questLog =
            `It's the <col=800000>Duke of Lumbridge's</col> birthday and I have to help ` +
            `his <col=800000>Cook</col> make him a <col=800000>birthday cake.</col> To do this I need to ` +
            `bring him the following ingredients:\n`;

        const quest = player.getQuest('rs:cooks_assistant');

        if (quest.metadata.givenMilk) {
            questLog += `@str@I have given the cook a bucket of milk.@end@\n`;
        } else if (player.hasItemInInventory(gameId('rs:bucket_of_milk'))) {
            questLog += `I have found a <col=800000>bucket of milk</col> to give to the cook.\n`;
        } else {
            questLog +=
                `I need to find a <col=800000>bucket of milk.</col> There's a cattle field east ` +
                `of Lumbridge, I should make sure I take an empty bucket with me.\n`;
        }

        if (quest.metadata.givenFlour) {
            questLog += `@str@I have given the cook a pot of flour.@end@\n`;
        } else if (player.hasItemInInventory(gameId('rs:pot_of_flour'))) {
            questLog += `I have found a <col=800000>pot of flour</col> to give to the cook.\n`;
        } else {
            questLog +=
                `I need to find a <col=800000>pot of flour.</col> There's a mill found north-` +
                `west of Lumbridge, I should take an empty pot with me.\n`;
        }

        if (quest.metadata.givenEgg) {
            questLog += `@str@I have given the cook an egg.@end@`;
        } else if (player.hasItemInInventory(gameId('rs:egg'))) {
            questLog += `I have found an <col=800000>egg</col> to give to the cook.\n`;
        } else {
            questLog +=
                `I need to find an <col=800000>egg.</col> The cook normally gets his eggs from ` +
                `the Groats' farm, found just to the west of the cattle field.`;
        }

        return questLog;
    },

    complete:
        `It was the Duke of Lumbridge's birthday, but his cook had ` +
        `forgotten to buy the ingredients he needed to make him a ` +
        `cake. I brought the cook an egg, some flour and some milk ` +
        `and the cook made a delicious looking cake with them.\n\n` +
        `As a reward he now lets me use his high quality range ` +
        `which lets me burn things less whenever I wish to cook ` +
        `there.\n\n` +
        `<col=ff0000>QUEST COMPLETE!</col>`,
};

/**
 * Where each ingredient is, as the OSRS wiki's transcript has it and 2009scape too: he answers a question at once, without
 * the player saying it over, and sees whether they have a pot or a bucket. The way out of the menu reads otherwise once
 * something has been asked.
 */
const ingredientAnswers = (player: Player): { flour: DialogueTree; milk: DialogueTree; eggs: DialogueTree } => {
    const pot = player.inventory.has(gameId('rs:pot')) ? `you've got one on you already.` : `there should be one on the table in here.`;
    const bucket = player.inventory.has(gameId('rs:bucket'))
        ? `I do see you've got a bucket with you already luckily!`
        : `The general store just north of the castle will sell you one for a couple of coins.`;
    return {
        flour: [
            cook => [
                Emote.GENERIC,
                `There is a Mill fairly close, go North and then West. Mill Lane Mill is just off the road to Draynor. I usually get my flour from there.`,
            ],
            cook => [
                Emote.HAPPY,
                `Talk to Millie, she'll help, she's a lovely girl and a fine Miller. Make sure you take a pot with you for the flour though, ${pot}`,
            ],
        ],
        milk: [
            cook => [Emote.GENERIC, `There is a cattle field on the other side of the river, just across the road from the Groats' Farm.`],
            cook => [
                Emote.HAPPY,
                `Talk to Gillie Groats, she looks after the Dairy cows - she'll tell you everything you need to know about milking cows!`,
            ],
            cook => [Emote.GENERIC, `You'll need an empty bucket for the milk itself. ${bucket}`],
        ],
        eggs: [
            cook => [Emote.GENERIC, `I normally get my eggs from the Groats' farm, on the other side of the river.`],
            cook => [Emote.GENERIC, `But any chicken should lay eggs.`],
        ],
    };
};

const ingredientQuestions = (player: Player): Function => {
    const { flour, milk, eggs } = ingredientAnswers(player);
    const again = goto('tag_MORE_QUESTIONS');
    const more: Function = (options, tag_MORE_QUESTIONS) => [
        `Where do I find some flour?`,
        [...flour, again],
        `How about milk?`,
        [...milk, again],
        `And eggs? Where are they found?`,
        [...eggs, again],
        `I've got all the information I need. Thanks.`,
        [player => [Emote.GENERIC, `I've got all the information I need. Thanks.`]],
    ];
    return options => [
        `Where do I find some flour?`,
        [...flour, more],
        `How about milk?`,
        [...milk, more],
        `And eggs? Where are they found?`,
        [...eggs, more],
        `Actually, I know where to find this stuff.`,
        [player => [Emote.GENERIC, `Actually, I know where to find this stuff.`]],
    ];
};

const startQuestAction: npcInteractionActionHandler = details => {
    const { player, npc } = details;

    dialogue(
        [player, { npc, key: 'cook' }],
        [
            cook => [Emote.SAD, `What am I to do?`],
            options => [
                `What's wrong?`,
                [],
                // Asked otherwise than it is spoken: doMzNSoNalU (29 January 2007, 0:12), Z02cqg2L0nM (29 July 2007, 0:07), 2009scape
                `Can you make me a cake?`,
                [
                    player => [Emote.HAPPY, `You're a cook, why don't you bake me a cake?`],
                    cook => [Emote.SAD, `*sniff* Don't talk to me about cakes...`],
                ],
                `You don't look very happy.`,
                [
                    player => [Emote.WORRIED, `You don't look very happy.`],
                    cook => [
                        Emote.SAD,
                        `No, I'm not. The world is caving in around me - I am overcome by dark feelings ` + `of impending doom.`,
                    ],
                    options => [
                        `What's wrong?`,
                        [],
                        `I'd take the rest of the day off if I were you.`,
                        [
                            player => [Emote.GENERIC, `I'd take the rest of the day off if I were you.`],
                            cook => [Emote.WORRIED, `No, that's the worst thing I could do. I'd get in terrible trouble.`],
                            player => [Emote.SKEPTICAL, `Well maybe you need to take a holiday...`],
                            cook => [Emote.SAD, `That would be nice, but the Duke doesn't allow holidays for core staff.`],
                            player => [Emote.LAUGH, `Hmm, why not run away to the sea and start a new life as a Pirate?`],
                            cook => [
                                Emote.SKEPTICAL,
                                `My wife gets sea sick, and I have an irrational fear of eyepatches. ` + `I don't see it working myself.`,
                            ],
                            player => [Emote.WORRIED, `I'm afraid I've run out of ideas.`],
                            cook => [Emote.SAD, `I know I'm doomed.`],
                        ],
                    ],
                ],
                `Nice hat!`,
                [
                    player => [Emote.HAPPY, `Nice hat!`],
                    cook => [Emote.SKEPTICAL, `Err thank you. It's a pretty ordinary cooks hat really.`],
                    player => [Emote.HAPPY, `Still, suits you. The trousers are pretty special too.`],
                    cook => [Emote.SKEPTICAL, `Its all standard cook's issue uniform...`],
                    player => [
                        Emote.POMPOUS,
                        `The whole hat, apron, stripey trousers ensemble - it works. It make you ` + `looks like a real cook.`,
                    ],
                    cook => [
                        Emote.ANGRY,
                        `I am a real cook! I haven't got time to be chatting about Culinary Fashion. ` + `I am in desperate need of help!`,
                    ],
                ],
            ],
            player => [Emote.GENERIC, `What's wrong?`],
            cook => [
                Emote.WORRIED,
                `Oh dear, oh dear, oh dear, I'm in a terrible terrible ` +
                    `mess! It's the Duke's birthday today, and I should be making him a lovely big birthday cake.`,
            ],
            cook => [
                Emote.SAD,
                `I've forgotten to buy the ingredients. I'll never get ` +
                    `them in time now. He'll sack me! What will I do? I have four children and a goat to ` +
                    `look after. Would you help me? Please?`,
            ],
            // Both answers, the second with its capital, on doMzNSoNalU (29 January 2007) and Z02cqg2L0nM (29 July 2007), 0:19 of each
            options => [
                `I'm always happy to help a cook in distress.`,
                [
                    execute(() => {
                        player.setQuestProgress('rs:cooks_assistant', 50);
                    }),
                    player => [Emote.HAPPY, `Yes, I'll help you.`],
                    cook => [
                        Emote.HAPPY,
                        `Oh thank you, thank you. I need milk, an egg and flour. I'd be very grateful ` + `if you can get them for me.`,
                    ],
                    player => [Emote.GENERIC, `So where do I find these ingredients then?`],
                    ingredientQuestions(player),
                ],
                `I can't right now, Maybe later.`,
                [
                    player => [Emote.GENERIC, `No, I don't feel like it. Maybe later.`],
                    cook => [Emote.ANGRY, `Fine. I always knew you Adventurer types were callous beasts. ` + `Go on your merry way!`],
                ],
            ],
        ],
    );
};

const comeBackLater =
    (player: Player): Function =>
    options => [
        `I'll get right on it.`,
        [player => [Emote.GENERIC, `I'll get right on it.`]],
        `Can you remind me how to find these things again?`,
        [player => [Emote.GENERIC, `So where do I find these ingredients then?`], ingredientQuestions(player)],
    ];

const INGREDIENTS = [
    { itemId: gameId('rs:bucket_of_milk'), handing: `Here's a bucket of milk.`, attr: 'givenMilk', listed: `A bucket of milk.` },
    { itemId: gameId('rs:pot_of_flour'), handing: `Here's a pot of flour.`, attr: 'givenFlour', listed: `A pot of flour.` },
    { itemId: gameId('rs:egg'), handing: `Here's a fresh egg.`, attr: 'givenEgg', listed: `An egg.` },
];

/** What is missing once the player has handed in all they carry, which they do before he says so. */
const youStillNeed = (player: Player, quest: PlayerQuest): DialogueTree => {
    const missing = INGREDIENTS.filter(({ attr, itemId }) => !quest.metadata[attr] && !player.hasItemInInventory(itemId));
    return [text => `You still need to get:\n${missing.map(({ listed }) => listed).join(' ')}`, comeBackLater(player)];
};

const handInIngredientsAction: npcInteractionActionHandler = async details => {
    const { player, npc } = details;

    const dialogueTree: DialogueTree = [cook => [Emote.GENERIC, `How are you getting on with finding the ingredients?`]];

    const quest = player.getQuest('rs:cooks_assistant');

    for (const ingredient of INGREDIENTS) {
        if (quest.metadata[ingredient.attr]) {
            continue;
        }

        if (!player.hasItemInInventory(ingredient.itemId)) {
            continue;
        }

        dialogueTree.push(
            player => [Emote.GENERIC, ingredient.handing],
            execute(() => {
                const quest = player.getQuest('rs:cooks_assistant');

                if (player.removeFirstItem(ingredient.itemId) !== -1) {
                    quest.metadata[ingredient.attr] = true;
                }
            }),
        );
    }

    const bringing = INGREDIENTS.some(({ attr, itemId }) => !quest.metadata[attr] && player.hasItemInInventory(itemId));
    let questComplete: boolean = false;

    dialogueTree.push(
        goto(() => {
            const count = [quest.metadata.givenMilk, quest.metadata.givenFlour, quest.metadata.givenEgg].filter(
                value => value === true,
            ).length;

            if (count === 3) {
                return 'tag_ALL_INGREDIENTS';
            } else if (count === 0) {
                return 'tag_NO_INGREDIENTS';
            } else {
                return 'tag_SOME_INGREDIENTS';
            }
        }),
        (subtree, tag_ALL_INGREDIENTS) => [
            cook => [Emote.HAPPY, `You've brought me everything I need! I am saved! Thank you!`],
            player => [Emote.HAPPY, `So do I get to go to the Duke's Party?`],
            cook => [Emote.SAD, `I'm afraid not, only the big cheeses get to dine with the Duke.`],
            player => [Emote.GENERIC, `Well, maybe one day I'll be important enough to sit on the Duke's table.`],
            cook => [Emote.GENERIC, `Maybe, but I won't be holding my breath.`],
            execute(() => {
                questComplete = true;
            }),
        ],
        (subtree, tag_NO_INGREDIENTS) => [
            player => [Emote.GENERIC, `I haven't got any of them yet, I'm still looking.`],
            cook => [
                Emote.SAD,
                `Please get the ingredients quickly. I'm running out of time! ` + `The Duke will throw me into the streets!`,
            ],
            ...youStillNeed(player, quest),
        ],
        // UNVERIFIED (CQ-45): that he thanks only a player who has just brought something, and otherwise the menu comes at
        // once: 2009scape's alone. A video of coming back with nothing new would settle it.
        (subtree, tag_SOME_INGREDIENTS) =>
            bringing
                ? [
                      cook => [
                          Emote.SAD,
                          `Thanks for the ingredients you have got so far, please get the rest quickly. I'm running out of time! The Duke will throw me into the streets!`,
                      ],
                      ...youStillNeed(player, quest),
                  ]
                : [comeBackLater(player)],
    );

    await dialogue([player, { npc, key: 'cook' }], dialogueTree);

    if (questComplete) {
        player.setQuestProgress('rs:cooks_assistant', 'complete');
    }
};

/**
 * The Cook after the quest: the OSRS (August 2007) shape of 2004scape's cook.rs2 after-chat, from the OSRS wiki's
 * Transcript:Cook (Lumbridge). Left out: "Do you have any other quests for me?", which leads into Recipe for Disaster
 * (2007), and 2004scape's "Nice hat!", which the 2006 rework dropped. No recording has this conversation.
 */
const afterQuestAction: npcInteractionActionHandler = ({ player, npc }) => {
    dialogue(
        [player, { npc, key: 'cook' }],
        [
            cook => [Emote.HAPPY, `How is the adventuring going, my friend?`],
            options => [
                `I am getting strong and mighty.`,
                [player => [Emote.HAPPY, `I am getting strong and mighty. Grrr`], cook => [Emote.HAPPY, `Glad to hear it.`]],
                `I keep on dying.`,
                [player => [Emote.SAD, `I keep on dying.`], cook => [Emote.HAPPY, `Ah well, at least you keep coming back to life!`]],
                `Can I use your range?`,
                [
                    player => [Emote.GENERIC, `Can I use your range?`],
                    cook => [Emote.HAPPY, `Go ahead - it's a very good range. It's easier to use than most other ranges.`],
                    cook => [
                        Emote.HAPPY,
                        `Its called the Cook-o-matic 100. It uses a combination of state of the art temperature regulation and magic.`,
                    ],
                    player => [Emote.WONDERING, `Will it mean my food will burn less often?`],
                    cook => [Emote.GENERIC, `Well, that's what the salesman told us anyway...`],
                    player => [Emote.SKEPTICAL, `Thanks?`],
                ],
            ],
        ],
    );
};

export default {
    pluginId: 'rs:cooks_assistant_quest',
    quests: [
        new Quest({
            id: 'rs:cooks_assistant',
            questTabId: 27,
            name: `Cook's Assistant`,
            points: 1,
            journalHandler,
            onComplete: {
                questCompleteWidget: {
                    // The use of the range, a reward too, is not on the scroll (a screenshot of early 2007)
                    rewardText: ['300 Cooking XP'],
                    itemId: gameId('rs:cake:0'),
                    modelZoom: 260,
                    jingle: 'rs:quest_complete_1',
                },
                giveRewards: (player: Player): void => player.skills.cooking.addExp(300),
            },
        }),
    ],
    hooks: [
        {
            type: 'npc_interaction',
            questRequirement: {
                questId: 'rs:cooks_assistant',
                stage: 0,
            },
            npcs: 'rs:lumbridge_castle_cook',
            options: 'talk-to',
            walkTo: true,
            handler: startQuestAction,
        },
        {
            type: 'npc_interaction',
            questRequirement: {
                questId: 'rs:cooks_assistant',
                stage: 50,
            },
            npcs: 'rs:lumbridge_castle_cook',
            options: 'talk-to',
            walkTo: true,
            handler: handInIngredientsAction,
        },
        {
            type: 'npc_interaction',
            questRequirement: {
                questId: 'rs:cooks_assistant',
                stage: 'complete',
            },
            npcs: 'rs:lumbridge_castle_cook',
            options: 'talk-to',
            walkTo: true,
            handler: afterQuestAction,
        },
    ],
};
