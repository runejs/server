import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import { canAffordSkillcape, hasRoomForSkillcape, isMaster, sellSkillcape } from '@plugins/items/capes/skillcape-sale';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The three Master Crafters of the Crafting Guild. The eldest (805), in charge of it, sells the Skillcape of Crafting from
 * 18 Oct 2006; the middle one (2732) only welcomes; the youngest (2733) would rather not talk at all. The words are the
 * OSRS wiki's Transcript:Master Crafter (rev 15341869) less the cape's teleport, a later perk: there the answers are
 * 2009scape's (2009 game) and, on what the cape is, the RS3 wiki's, which both lack it. The youngest's moods are Lost City
 * 377's crafting_guild.rs2, the others' as recorded (OSRS 3131 t488 to t679), else 2009scape's (community).
 */
const WELCOME = `Hello, and welcome to the Crafting Guild. Accomplished crafters from all over the land come here to use our top notch workshops.`;

const eldest: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'crafter' }];
    if (!isMaster(player, 'crafting')) {
        await dialogue(participants, [
            crafter => [Mood.happy, WELCOME],
            // UNVERIFIED (MT-16): the question as a yes or no is OSRS's; a recording from October 2006 would settle it.
            options =>
                titled(`Would you like to ask about a Skillcape of Crafting?`, [
                    `Yes.`,
                    [
                        player => [Mood.quiz, `Hey, what is that cape you're wearing? I don't recognise it.`],
                        crafter => [
                            Mood.happy,
                            `This? This is a Skillcape of Crafting. It is a symbol of my ability and standing here in the Crafting Guild. If you should ever achieve 99 Crafting come and talk to me and we'll see if we can sort you out with one.`,
                        ],
                    ],
                    `No.`,
                    [],
                ]),
        ]);
        return;
    }

    let wants: 'cape' | 'hood' | null = null;
    const cape: DialogueTree = [
        player => [Mood.quiz, `Are you the person I need to talk to about buying a Skillcape of Crafting?`],
        crafter => [
            Mood.happy,
            `I certainly am, and I can see that you are definitely talented enough to own one! Unfortunately, being such a prestigious item, they are appropriately expensive. I'm afraid I must ask you for 99000 gold.`,
        ],
        options => [
            `99000 gold! Are you mad?`,
            [
                player => [Mood.quiz, `99000 gold! Are you mad?`],
                crafter => [
                    Mood.neutral,
                    `Not at all; there are many other adventurers who would love the opportunity to purchase such a prestigious item! You can find me here if you change your mind.`,
                ],
            ],
            `That's fine.`,
            [player => [Mood.happy, `That's fine.`], execute(() => (wants = 'cape'))],
        ],
    ];
    const hood: DialogueTree = [
        player => [Mood.quiz, `May I have another hood for my cape, please?`],
        crafter => [Mood.neutral, `Most certainly, and free of charge!`],
        execute(() => (wants = 'hood')),
    ];
    await dialogue(participants, [
        crafter => [Mood.happy, WELCOME],
        // Both to every master, with the cape or without: the transcript has no condition, where the head chef's has one
        options => [`Skillcape`, cape, `Hood`, hood],
    ]);

    if (wants === 'hood') {
        player.giveItem(gameId('rs:crafting_hood'));
    } else if (wants === 'cape') {
        if (!canAffordSkillcape(player)) {
            await dialogue(participants, [
                player => [Mood.sad, `But, unfortunately, I don't have enough money with me.`],
                crafter => [Mood.neutral, `Well, come back and see me when you do.`],
            ]);
            return;
        }
        if (!hasRoomForSkillcape(player)) {
            await dialogue(participants, [
                crafter => [
                    Mood.happy,
                    `Unfortunately all Skillcapes are only available with a free hood, it's part of a skill promotion deal; buy one get one free, you know. So you'll need to free up some inventory space before I can sell you one.`,
                ],
            ]);
            return;
        }
        sellSkillcape(player, 'crafting', 'rs:crafting_hood');
        await dialogue(participants, [crafter => [Mood.happy, `Excellent! Wear that cape with pride my friend.`]]);
    }
};

const middle: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'crafter' }], [crafter => [Mood.happy, WELCOME]]);
};

const youngest: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'crafter' }],
        [
            crafter => [Mood.confused, `Yeah?`],
            player => [Mood.happy, `Hello.`],
            crafter => [Mood.confused, `Whassup?`],
            player => [Mood.quiz, `So... are you here to give crafting tips?`],
            crafter => [Mood.confused, `Dude, do I look like I wanna talk to you?`],
            player => [Mood.neutral, `I suppose not.`],
            crafter => [Mood.happy, `Right on!`],
        ],
    );
};

export default {
    pluginId: 'rs:master_crafters',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:master_crafter',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: eldest,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:master_crafter:2732',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: middle,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:master_crafter:2733',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: youngest,
        },
    ],
};
