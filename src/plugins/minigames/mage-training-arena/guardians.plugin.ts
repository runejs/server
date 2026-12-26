import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, Emote, dialogue, execute, goto } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { oneOf } from '@plugins/random-events/core/rewards';
import { HATS, hatFor, ownsHat } from './hat';
import { keptOf, pointsOf } from './points';
import { GUARDIAN, bringToMaze } from './theatre';

/**
 * The people of the Mage Training Arena's hall and of the Telekinetic Theatre. What the Entrance Guardian says to a newcomer, the Telekinetic
 * Guardian and the first words of the hat are recorded, faces and all (OSRS 1757); the rest are the OSRS wiki's transcripts.
 *
 * UNVERIFIED (MTA-8): that the transcripts' part was so in 2006, its faces, which are ours, and which of the four small talks each of the
 * charmed warriors has: here any of them. A film of 2006-07 of any of them spoken to would settle it.
 */
type Line = DialogueTree[number];

const GREETING: DialogueTree = [player => [Mood.neutral, `Hi.`], guardian => [Mood.neutral, `Greetings. What wisdom do you seek?`]];

const WHERE_AM_I = `I'm new to this place. Where am I?`;
const NO_ROOM = `Ah, I'm afraid I can't give it to you as you don't have room to carry it!`;

const whoMadeIt: Line[] = [
    player => [Mood.quiz, `Who created it?`],
    guardian => [
        Mood.neutral,
        `Good question. It was originally made by the ancestors of the wizards in the Wizards Tower. However, it was destroyed by melee and ranged warriors who took offence at the use of this new 'Magic Art'. Recently,`,
    ],
    guardian => [
        Mood.neutral,
        `the current denizens of the Wizards Tower have resurrected the arena including various Guardians you will see as you look around. We are here to help and to ensure things run smoothly.`,
    ],
    player => [Mood.quiz, `Interesting. So what can I do here?`],
];

/** What the guardian says of the four portals, and the question again after each. */
const portals = (after: string): (string | DialogueTree)[] => [
    `What's the Telekinetic Theatre?`,
    [
        player => [Mood.quiz, `What's the Telekinetic Theatre?`],
        guardian => [Mood.neutral, `In there you can earn Telekinetic Pizazz Points for trade upstairs.`],
        player => [Mood.quiz, `What will I be doing in there?`],
        guardian => [
            Mood.neutral,
            `That depends on how much of a time-waster you are! You are required to use the Telekinetic Grab spell in order to move a statue through a maze. Casting the spell will move the statue towards you until it reaches`,
        ],
        guardian => [
            Mood.neutral,
            `a wall. So by standing on the different sides of the maze you can move the statue North, East, South or West. You will be rewarded Pizazz Points for each maze successfully solved.`,
        ],
        guardian => [
            Mood.neutral,
            `It will be clearer when you arrive and there's a Guardian through the portal that will be able to tell you more. There's a book you can buy from the Rewards Guardian upstairs that will explain it all.`,
        ],
        goto(after),
    ],
    `What's the Alchemists' Playground?`,
    [
        player => [Mood.quiz, `What's the Alchemists' Playground?`],
        guardian => [
            Mood.neutral,
            `In the playground you can earn Alchemist Pizazz Points for trading with the rewards guardian upstairs.`,
        ],
        player => [Mood.quiz, `What's in there?`],
        guardian => [
            Mood.neutral,
            `You'll find eight cupboards containing items you can turn to gold using the low and high alchemy spells. The money you earn will be taken from you upon leaving the playground to pay for the upkeep of this training`,
        ],
        guardian => [
            Mood.neutral,
            `arena and to help fund magic shops around Gielinor. You will be rewarded with 1 Pizazz Point for every 100 coins deposited and a percentage of the money you create. Keep in mind that you will not be able to take`,
        ],
        guardian => [Mood.neutral, `more than 1000 coins back out with you.`],
        player => [Mood.happy, `Sounds simple.`],
        guardian => [
            Mood.neutral,
            `I am afraid not, for the cost of the items varies, as does their locations in the cupboards. You'll see a list of item costs that will help you decide what you should be converting to gold.`,
        ],
        guardian => [
            Mood.neutral,
            `Fear not, it will be clearer when you arrive and there's a Guardian through the portal that will be able to tell you more. You can also buy a book from the Rewards Guardian upstairs that will explain it all.`,
        ],
        goto(after),
    ],
    `What's the Enchanting Chamber?`,
    [
        player => [Mood.quiz, `What's the Enchanting Chamber?`],
        guardian => [Mood.neutral, `In here you will be able to earn Enchantment Pizazz Points for trade upstairs.`],
        player => [Mood.quiz, `What will I have to do?`],
        guardian => [
            Mood.neutral,
            `You will find yourself amongst various piles of shapes. You can pick up these shapes and use one of your enchanting spells upon it to morph it into an orb. You'll also see a hole in the centre of the room; put the orbs`,
        ],
        guardian => [
            Mood.neutral,
            `in here and for every 20 we will credit you with a gift. You will get Pizazz Points for every 10 shapes that you convert and the amount of points depends on the spell you use.`,
        ],
        player => [Mood.quiz, `What's the difference between the shapes?`],
        guardian => [
            Mood.neutral,
            `Ah, you will be notified of a different shape that will give you a bonus Pizazz Point when you convert that shape. You should also look out for dragon stones, as these will give you more Pizazz Points when you`,
        ],
        guardian => [Mood.neutral, `convert them.`],
        guardian => [
            Mood.neutral,
            `It will be clearer when you arrive and there's a Guardian through the portal that will be able to tell you more. You can also buy a book from the Rewards Guardian upstairs that will explain it all.`,
        ],
        goto(after),
    ],
    `What's the Creature Graveyard?`,
    [
        player => [Mood.quiz, `What's the Creature Graveyard?`],
        guardian => [Mood.neutral, `In here you will be able to earn Graveyard Pizazz Points for trade upstairs.`],
        player => [Mood.quiz, `But what do I have to do in there?`],
        guardian => [
            Mood.neutral,
            `Patience young one. A great many creatures die in this world and much of their remains can cause clutter. We have taken it upon ourselves to teleport many bones from these creatures into this graveyard for a`,
        ],
        guardian => [
            Mood.neutral,
            `use. It's up to you to practice your bones to bananas spell in order to put these bones into immediate use - nutritious food for monsters! Just convert the bones and put them in the holes in the walls. There is a`,
        ],
        guardian => [
            Mood.neutral,
            `drawback to this room however, the bones often fall on people so you may want to eat some of those bananas to stay alive. When people die we confiscate Pizazz Points for the effort of teleporting incompetent mages.`,
        ],
        player => [Mood.quiz, `What else do I get from this besides bruises?`],
        guardian => [
            Mood.neutral,
            `As well as the Pizazz Points for giving us the bananas, you will be credited with runestones for your efforts, and you may be able to save up for a new kind of spell to use in the graveyard!`,
        ],
        guardian => [
            Mood.neutral,
            `It will be clearer when you arrive and one of my fellow guardians through the portal will be able to tell you more. You can also buy a book from the Rewards Guardian upstairs that will explain it all.`,
        ],
        goto(after),
    ],
];

const HERE_YOU_GO = `Here you go. Talk to the hat to find out your current Pizazz Point totals.`;

/** The hat for what they have, or nothing where there is no room for it. */
const giveHat = (player: Player): boolean => {
    if (!player.giveItem(hatFor(pointsOf(player)))) {
        return false;
    }
    keptOf(player).known = true;
    return true;
};

/** To one who has had no hat of him; `wantsHat` is called as they ask for it. */
const toNewcomer = (wantsHat: () => void): DialogueTree => [
    ...GREETING,
    options => [
        WHERE_AM_I,
        [
            player => [Mood.quiz, WHERE_AM_I],
            guardian => [
                Mood.neutral,
                `Well young one, you have entered the Magic Training Arena. It was built at the start of the Fifth Age, when runestones were first discovered. It was made because of the many pointless accidents caused by inexperienced`,
            ],
            guardian => [Mood.neutral, `mages.`],
            ...whoMadeIt,
            guardian => [
                Mood.neutral,
                `You may train up your skill in the magic arts by travelling through one of the portals at the back of this entrance hall. By training up in one of these areas you will be awarded special Pizazz Points unique to each`,
            ],
            guardian => [Mood.neutral, `room. With these points you may claim a variety of items from my fellow guardian up the stairs.`],
            player => [Mood.quiz, `How do you record the points I have earned?`],
            guardian => [
                Mood.neutral,
                `You really are full of questions! You will need a special Pizazz Progress Hat! I can give you one if you so wish to train here.`,
            ],
            player => [Mood.happy, `Yes please!`],
            execute(wantsHat),
        ],
        `None, I don't really care.`,
        [player => [Mood.neutral, `None, I don't really care.`], guardian => [Mood.neutral, `You won't gain with that attitude.`]],
    ],
];

const THANKS_BYE: (string | DialogueTree)[] = [
    `Thanks, bye!`,
    [player => [Mood.happy, `Thanks, bye!`], guardian => [Mood.neutral, `Use what you have learned.`]],
];

const explainsPortals: DialogueTree = [
    player => [Mood.quiz, `Can you explain the different portals?`],
    guardian => [
        Mood.neutral,
        `They lead to four areas to train your magic: The Telekinetic Theatre, The Alchemists' Playground, The Enchanting Chamber, and The Creature Graveyard.`,
    ],
    (options, tag_portals) => [...portals('tag_portals'), ...THANKS_BYE],
];

const withHat: DialogueTree = [
    guardian => [Mood.neutral, HERE_YOU_GO],
    player => [Mood.shock, `Talk to it?`],
    guardian => [Mood.neutral, `Well of course, it's a magic Pizazz Progress Hat! Mind your manners though, hats have feelings too!`],
    player => [Mood.quiz, `Er... if you insist.`],
    guardian => [
        Mood.neutral,
        `Oh, and a word of warning: should you decide to leave the rooms by any method other than the exit portals, you will be teleported to the entrance and have any items that you picked up in the room removed.`,
    ],
    ...explainsPortals,
];

/** His menu to one he has given a hat: the place once more, the portals, or another hat for one that is lost, for which it ends. */
const menuFor = (player: Player, wantsHat: () => void): DialogueTree => [
    (options, tag_menu) => [
        `Can you tell me about this place again?`,
        [
            player => [Mood.quiz, `Can you tell me about this place again?`],
            guardian => [
                Mood.neutral,
                `Very well. You have entered the magic training arena. It was built at the start of the Fifth Age, when runestones were first discovered. It was built to put an end to many pointless accidents involving inexperienced`,
            ],
            guardian => [Mood.neutral, `mages.`],
            ...whoMadeIt,
            guardian => [
                Mood.neutral,
                `You may train up your skill in the magic arts by travelling through one of the portals at the back of this building. By training up in one of these areas you will be awarded Pizazz Points unique to each room. With`,
            ],
            guardian => [Mood.neutral, `these points you may claim a variety of items from my fellow guardian up the stairs.`],
            player => [Mood.quiz, `How do you record the Pizazz Points I have earned?`],
            guardian => [Mood.neutral, `With the Pizazz Progress Hat I gave you, of course.`],
            player => [Mood.neutral, `OK.`],
            guardian => [
                Mood.neutral,
                `Oh, and a word of warning: should you decide to log out whilst in any of the rooms in the arena, you will be teleported to the entrance and have any items that you picked up in the room removed.`,
            ],
            goto('tag_menu'),
        ],
        `Can you explain the different portals?`,
        explainsPortals,
        `About the progress hat...`,
        ownsHat(player) ? [...whatTheHatIsFor, goto('tag_menu')] : [...anotherHat, execute(wantsHat)],
        ...THANKS_BYE,
    ],
];

const whatTheHatIsFor: DialogueTree = [
    player => [Mood.quiz, `Yes. What's it for?`],
    guardian => [
        Mood.neutral,
        `Collect Pizazz Points from the various areas and the hat will remember your totals. Talk to the hat at any time to find out what points you have. Go upstairs and talk to the Rewards Guardian to claim items for the`,
    ],
    guardian => [Mood.neutral, `points.`],
];

const anotherHat: DialogueTree = [guardian => [Mood.neutral, `You want another one don't you.`], player => [Mood.sad, `Sorry, can I?`]];

const talkToEntranceGuardian: npcInteractionActionHandler = async ({ player, npc }) => {
    const people = [player, { npc, key: 'guardian' }];
    const newcomer = !keptOf(player).known;
    let wantsHat = false;
    const wants = (): void => void (wantsHat = true);
    let saidAll = await dialogue(people, newcomer ? toNewcomer(wants) : [...GREETING, ...menuFor(player, wants)]);
    while (saidAll && wantsHat) {
        wantsHat = false;
        if (!giveHat(player)) {
            saidAll = await dialogue(people, [guardian => [Mood.neutral, NO_ROOM]]);
        } else if (newcomer) {
            saidAll = await dialogue(people, withHat);
        } else {
            saidAll = await dialogue(people, [guardian => [Mood.neutral, HERE_YOU_GO], ...menuFor(player, wants)]);
        }
    }
};

/** What the guardian of a room says to those in it, a box to each line. */
interface Lesson {
    hello: string;
    greeting: string;
    how: string[];
    rewards: string[];
    /** What the player asks for them with, where it is not "What are the rewards?". */
    asksRewards?: string;
    tips: string[];
    /** What more is said after the tips. */
    more?: Line[];
}

const teaches =
    ({ hello, greeting, how, rewards, asksRewards = `What are the rewards?`, tips, more = [] }: Lesson): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        const answers: [asked: string, boxes: string[], more: Line[]][] = [
            [`What do I have to do in this room?`, how, []],
            [asksRewards, rewards, []],
            [`Got any tips that may help me?`, tips, more],
        ];
        const says =
            (line: string): Line =>
            guardian => [Mood.neutral, line];
        await dialogue(
            [player, { npc, key: 'guardian' }],
            [
                player => [Mood.neutral, hello],
                says(greeting),
                (options, tag_menu) => [
                    ...answers.flatMap(([asked, boxes, last]) => [
                        asked,
                        [(player: Player) => [Mood.quiz, asked], ...boxes.map(says), ...last, goto('tag_menu')],
                    ]),
                    `Thanks, bye!`,
                    [player => [Mood.happy, `Thanks, bye!`], guardian => [Mood.neutral, `Use what you've learned, young one.`]],
                ],
            ],
        );
    };

const talkToTelekineticGuardian = teaches({
    hello: `Hi.`,
    greeting: `Greetings young one. What is it you wish to know?`,
    how: [
        `In this room you will see a maze within which one of my fellow Guardians has been turned to stone for the purposes of this exercise.`,
        `You must move the statue using your telekinetic grab spell to the exit square at the edge of the maze to bring the Guardian back to life.`,
        `Simply stand on the side that you wish for the statue to travel towards and cast the spell on the statue.`,
        `Once you have solved the maze, the statue will change back into the Guardian and he will award you with Telekinetic Pizazz Points and teleport you to the next maze.`,
        `You can switch to a better view of the maze by selecting the 'Observe' option on the statue and return your view to normal by selecting the same option again.`,
        `There is also a 'Reset' option on the statue just in case things aren't going too well.`,
    ],
    rewards: [
        `As well as the experience in casting magic, you will get Telekinetic Pizazz Points for each maze successfully solved and bonus points for completing five mazes in a row without returning to the entrance.`,
    ],
    tips: [
        `Have a good look at the maze before you try to solve it because this can save you time and runes required to navigate the maze.`,
        `Although you will still be getting magic experience for moving the statue incorrectly, you won't be progressing towards collecting Telekinetic Pizazz Points.`,
        `Lastly, all the mazes can be solved in ten moves or less.`,
    ],
});

/** Said by the guardians of the other three rooms after their tips. */
const WARNING: Line[] = [
    player => [Mood.neutral, `I see.`],
    guardian => [
        Mood.neutral,
        `Oh, and a word of warning: should you decide to leave this room by a method other than the exit portals, you will be teleported to the entrance and have any items that you picked up in the room removed.`,
    ],
];

const talkToEnchantmentGuardian = teaches({
    hello: `Hello.`,
    greeting: `Greetings young one. How can I enlighten you?`,
    how: [
        `In this chamber you will see various piles of shapes. You can pick up these shapes and enchant them using the enchant jewelry spells.`,
        `By enchanting these shapes, you'll be converting them into orbs which you can be placed in the hole in the centre.`,
        `You will get Enchantment Pizazz Points for every ten shapes that you convert and the points you get depends on the level of enchantment spell you cast.`,
        `You will get a bonus Pizazz Point for enchanting a certain shape at a certain time, which I will periodically shout out. You will also be rewarded with an item for every so many orbs you deposit into the hole.`,
    ],
    rewards: [
        `As well as the magic experience from casting your enchantment spells, you will get Enchantment Pizazz Points for converting so many shapes, plus a bonus point for converting a shape of the correct type.`,
        `You should also note that you will occasionally be rewarded with items when you put one of the enchanted orbs in the floor.`,
    ],
    tips: [
        `Try to guess or keep track of the time between the changes of the best shape to enchant. This means you can be ready to run to a different shape when you know it is about to change.`,
        `Look out for the dragon gems, as these will get you more Pizazz Points!`,
    ],
    more: WARNING,
});

/** The transcript's last words, that the coins and points one has earned would be granted, are not Jagex's of 2006: they are left out. */
const talkToAlchemyGuardian = teaches({
    hello: `Hi.`,
    greeting: `Greetings young one. What wisdom do you seek?`,
    how: [
        `In this room you will see various cupboards. It is your task to search the cupboards to find items to turn into gold using your low or high alchemy spells. You can deposit the money in the receptacle at the end of the`,
        `hall in order to receive your Alchemist Pizazz Points. This money is used for the upkeep of the training arena as well as magic shops all around Gielinor. Keep an eye on the costs of each item as these will change`,
        `from time-to-time, as will the location of the items. Occasionally one of the items will be indicated as costing no runestones to convert to money.`,
    ],
    asksRewards: `How will I be rewarded?`,
    rewards: [
        `You will get magic experience from casting the alchemist spells, as well as 1 Alchemist Pizazz Point for every 100 coins you deposit, and 10% of the coins you deposit will be given to you as you leave. Keep in mind that you`,
        `will not be able to take more than 1000 coins back out with you.`,
    ],
    tips: [
        `You must remember to keep an eye on the various costs of the items. If you watch the movements of the other players, you might be able to guess which are the best places to visit. You will get 1 Pizazz Point for`,
        `every 100 coins, so if you have 190 coins, why not get an extra 10?`,
    ],
    more: WARNING,
});

const talkToGraveyardGuardian = teaches({
    hello: `Hello.`,
    greeting: `Greetings young one. What knowledge do you seek?`,
    how: [
        `Have you noticed all the bones around the room? These are teleported here from all over Gielinor to help clean up the landscape of countless bones left behind from combat.`,
        `What better use for these bones than to convert them to nutritious fruit to be eaten by you mortals? You have to use your Bones to Bananas spell to convert the bones and then place them in the holes on the walls to earn Graveyard Pizazz Points.`,
        `Unluckily for you, your health will constantly decrease from getting hit by these dropping bones so you will probably want to eat some of the bananas yourself to increase your stay here.`,
    ],
    rewards: [
        `You will get experience from casting your bones to bananas spell and you will get Graveyard Pizazz Points when you put the bananas through the wall.`,
        `Occasionally you will also be credited with a runestone to help you in your future spell casting.`,
    ],
    tips: [
        `Different bones will provide you with different numbers of bananas, so try to find the best type.`,
        `Collect enough points and you will be able to buy a 'Bones to Peaches' spell from my fellow guardian above the entrance hall.`,
        `This spell can be used here just like the bones to bananas spell, except this spell will give you even more experience and the peaches will restore more health!`,
    ],
    more: WARNING,
});

/**
 * From how far the statue that was is spoken to: they stand in the maze, and the player beyond its walls. Recorded are one tile off three
 * times and three once, never with a step (OSRS 1757).
 *
 * UNVERIFIED (MTA-18): that it is ten, as for others behind bars. Somebody asking from farther off, recorded, would settle it.
 */
const OVER_THE_WALLS = 10;
/** They bring one on to the next maze. */
const talkToMazeGuardian: npcInteractionActionHandler = async ({ player, npc }) => {
    let another = false;
    const saidAll = await dialogue(
        [player, { npc, key: 'guardian' }],
        [
            guardian => [Mood.happy, `Well done on releasing me. Would you like to try another maze?`],
            options => [
                `Yes please!`,
                [player => [Mood.happy, `Yes please!`], execute(() => (another = true))],
                `No thanks.`,
                [
                    player => [Mood.neutral, `No thanks.`],
                    guardian => [
                        Mood.neutral,
                        `Very well. Talk to me if you want to move onto the next maze, or you can return to the entrance hall through the portal.`,
                    ],
                ],
            ],
        ],
    );
    if (saidAll && another && npc.exists) {
        bringToMaze(player);
    }
};

const HELLO_WARRIOR = `Is there anybody there?`;
const SMALL_TALK: DialogueTree[] = [
    [
        player => [Mood.quiz, `Hello?`],
        warrior => [Mood.angry, `Hey! You haven't paid your Magic Training Arena Membership money!`],
        player => [Mood.neutral, `You're lying. I can see right through you!`],
        warrior => [Mood.laugh, `Oh, HA HA, very funny.`],
    ],
    [
        player => [Mood.quiz, `Hello?`],
        warrior => [Mood.angry, `Can't you see I'm busy?`],
        player => [Mood.neutral, `Well, I can't really see YOU.`],
    ],
    [player => [Mood.quiz, HELLO_WARRIOR], warrior => [Mood.neutral, `What do you think?`]],
    [
        player => [Mood.quiz, HELLO_WARRIOR],
        warrior => [Mood.neutral, `Wooo wooo! Be afraid for I'm a scary ghost. Wooo!`],
        player => [Mood.neutral, `Er, whatever.`],
    ],
];
const WARRIORS = ['rs:charmed_warrior', 'rs:charmed_warrior:3105', 'rs:charmed_warrior:3106', 'rs:charmed_warrior:3107'];

const talkToWarrior: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'warrior' }], oneOf(SMALL_TALK));
};

/** The hat's own head, which the 435 has as an NPC's (3096); its eyes pop in OSRS, by an animation the 435 has not. */
const TALKING_HAT = 'rs:pizzaz_hat';
const TO_HAT = [`Erm, excuse me Mr Progress Hat?`, `Mr Progress Hat... sir?`, `Mr Progress Hat? Hello?`, `Hello... Mr Progress Hat?`];
const OF_HAT: [hat: string, player: string][] = [
    [`Can't you see I'm busy?`, `But you're just a hat? Can you tell me my Pizazz Point totals?`],
    [`I suppose you want to know your Pizazz Points.`, `That would be nice, yes.`],
    [`What do you want?`, `Do you think you could tell me my Pizazz Points?`],
    [`That's me, why are you bothering me human?`, `Sorry, but do you think you could tell me my Pizazz Points?`],
];

const talkToHat: itemInteractionActionHandler = async ({ player }) => {
    const { telekinetic, alchemist, enchantment, graveyard } = pointsOf(player);
    const [answer, asked] = oneOf(OF_HAT);
    const hello = oneOf(TO_HAT);
    await dialogue(
        [player, { npc: TALKING_HAT, key: 'hat' }],
        [
            player => [Mood.scared, hello],
            hat => [Emote.NONE, answer],
            player => [Mood.neutral, asked],
            hat => [
                Mood.neutral,
                `Ok, I suppose it's my job. You have: ${telekinetic} Telekinetic, ${alchemist} Alchemist,  ${enchantment} Enchantment, and ${graveyard} Graveyard Pizazz Points.`,
            ],
            player => [Mood.happy, `Thank you!`],
        ],
    );
};

/** Their talk gives way to any quest that speaks through them. */
const BEHIND_QUESTS = { mayPass: true, priority: -20 };

export default {
    pluginId: 'rs:mage_training_arena_guardians',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:entrance_guardian',
            options: 'talk-to',
            walkTo: true,
            ...BEHIND_QUESTS,
            handler: talkToEntranceGuardian,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:telekinetic_guardian',
            options: 'talk-to',
            walkTo: true,
            ...BEHIND_QUESTS,
            handler: talkToTelekineticGuardian,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:enchantment_guardian',
            options: 'talk-to',
            walkTo: true,
            ...BEHIND_QUESTS,
            handler: talkToEnchantmentGuardian,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:alchemy_guardian',
            options: 'talk-to',
            walkTo: true,
            ...BEHIND_QUESTS,
            handler: talkToAlchemyGuardian,
        },
        {
            type: 'npc_interaction',
            npcs: 'rs:graveyard_guardian',
            options: 'talk-to',
            walkTo: true,
            ...BEHIND_QUESTS,
            handler: talkToGraveyardGuardian,
        },
        {
            type: 'npc_interaction',
            npcs: GUARDIAN,
            options: 'talk-to',
            walkTo: true,
            approachRange: OVER_THE_WALLS,
            ...BEHIND_QUESTS,
            handler: talkToMazeGuardian,
        },
        { type: 'npc_interaction', npcs: WARRIORS, options: 'talk-to', walkTo: true, ...BEHIND_QUESTS, handler: talkToWarrior },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: HATS, options: 'talk-to', handler: talkToHat },
    ],
} satisfies ContentPlugin;
