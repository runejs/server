import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type EquipmentSlot, equipmentIndices } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { byItself, pick } from '@plugins/npcs/by-itself';
import { Mood } from '@plugins/quests/mesanim';
import { onObstacle } from '@plugins/skills/agility/obstacles';
import { takeExactly } from '@plugins/travel/fare';
import { GUARDS, isSeenThrough, locksUp, looksLikeSlave, nearest, shouts } from './guards';
import { AT_LARGE_FOR, Stage, carries, isUnderWay, reaches, slaveAtLarge, stageOf, stateOf, update } from './stages';
import { comesTo, talks } from './talk';

/**
 * The slaves of the Desert Mining Camp, and the one by the mine's doors who has a plan: mining_slave.rs2. His chains hold for 236 of 256 at Thieving 1, for
 * 6 at 99, and never a fourth time (Old School's page of him, where Lost City has 111 to 250).
 */
export const PLANNER = ['rs:male_slave', 'rs:escaping_slave'];
/** By their spawns' names: the one with the plan differs from player to player. */
export const SLAVES = ['rs:male_slave:4975', 'rs:male_slave:4976', 'rs:female_slave:4977', 'rs:female_slave:4978'];
const PICKS = { low: 20, high: 250, tries: 3 };
const NEAR_GUARD = 10;

const ASKS_FOR_CLOTHES = `Oh bother, I was caught by the guards again... Listen, if you can get me some Desert Clothes, I'll trade you for my slaves clothes again.. Do you want to trade?`;

/** What he wants, what he gives for it, and with which words. */
const CLOTHES: { slot: EquipmentSlot; theirs: string; his: string; called: string; gives: string }[] = [
    {
        slot: 'legs',
        theirs: 'rs:desert_robe',
        his: 'rs:slave_robe',
        called: 'a desert robe',
        gives: `The slave gives you his dirty, flea infested robe.`,
    },
    {
        slot: 'torso',
        theirs: 'rs:desert_shirt',
        his: 'rs:slave_shirt',
        called: 'a desert shirt',
        gives: `The slave gives you his muddy, sweat soaked shirt.`,
    },
    {
        slot: 'feet',
        theirs: 'rs:desert_boots',
        his: 'rs:slave_boots',
        called: 'desert boots',
        gives: `The slave gives you a smelly pair of decomposing boots.`,
    },
];
const wornAt = (player: Player, slot: EquipmentSlot) => player.equipment.items[equipmentIndices[slot]]?.itemId;
const has = (player: Player, { slot, theirs }: (typeof CLOTHES)[number]): boolean =>
    carries(player, theirs) || wornAt(player, slot) === gameId(theirs);
/** "a desert robe, a desert shirt and desert boots" */
const listed = (names: string[]): string => names.join(', ').replace(/, ([^,]*)$/, ' and $1');

/** Out of the pack for out of the pack, and off the body for on the body (Lost City). */
const swap = (player: Player): void => {
    if (!CLOTHES.every(piece => has(player, piece))) {
        return;
    }
    for (const { slot, theirs, his } of CLOTHES) {
        if (carries(player, theirs)) {
            takeExactly(player, [theirs, 1]);
            giveOrDrop(player, { itemId: gameId(his), amount: 1 });
        } else {
            player.equipment.set(equipmentIndices[slot], { itemId: gameId(his), amount: 1 });
            player.equipmentChanged();
        }
    }
    reaches(player, Stage.hasClothes);
    slaveAtLarge.set(player, AT_LARGE_FOR);
};
const willTrade = (player: Player): DialogueTree => {
    const missing = CLOTHES.filter(piece => !has(player, piece));
    return [
        player => [Mood.neutral, `Yes, I'll trade.`],
        ...(missing.length
            ? [slave => [Mood.neutral, `I need ${listed(missing.map(({ called }) => called))} if you want these clothes off me.`]]
            : [
                  slave => [
                      Mood.happy,
                      `Great! You have the Desert Clothes! <col=000080>-- The slave starts undressing right in front of you --</col> Okay, here's the clothes, I won't need them anymore.`,
                  ],
                  execute(() => swap(player)),
                  ...CLOTHES.map(({ his, gives }) => (item: unknown) => [his, gives]),
                  slave => [Mood.neutral, `Right, I'm off! Good luck!`],
                  player => [Mood.neutral, `Yeah, good luck to you too!`],
              ]),
    ];
};
const TRADE = [`Yes, I'll trade.`, [leadTo((player: Player) => willTrade(player))], `No thanks...`, [leadTo(() => wontTrade())]];

const arrestsBoth = async (player: Player): Promise<void> => {
    const guard = nearest(player, GUARDS, NEAR_GUARD);
    if (!guard) {
        return;
    }
    await dialogue([player], [text => `A nearby guard spots you!`]);
    const slave = nearest(player, [BY_DOORS], NEAR_GUARD);
    await onObstacle(player, async () => {
        shouts(slave, player, 'Oh oh!', 'Slave');
        shouts(guard, player, 'Oi, what are you two doing?');
        await activeWorld.ticks(3);
    });
    await locksUp(player, guard);
};
/**
 * UNVERIFIED (MF-201 g): that a guard within ten tiles sees it at the third failure, which is Lost City's reading of Old School. Its page has the fourth try
 * a sure one, so that a guard about is bad luck only to who fails three times running.
 */
const picks = (player: Player): DialogueTree => {
    const { picks: failed } = stateOf(player);
    return [
        carries(player, 'rs:lockpick')
            ? item => ['rs:lockpick', `You use your lockpick to help you undo the locks on the chains.`]
            : text => `You use some nearby bits of wood and wire to try and pick the lock.`,
        leadTo(() => {
            if (failed < PICKS.tries && !statRandom(player.skills.getLevel('thieving'), PICKS.low, PICKS.high)) {
                return fails(player, failed + 1);
            }
            update(player, { picks: 0 });
            reaches(player, Stage.freedSlave);
            return [
                text => `You hear a satisfying 'click' as you tumble the lock mechanism.`,
                slave => [Mood.neutral, `Great! You did it! Do you want to trade clothes now?`],
                options => TRADE,
            ];
        }),
    ];
};
const fails = (player: Player, failed: number): DialogueTree => {
    update(player, { picks: failed });
    player.sendMessage('You fail!');
    if (failed === PICKS.tries && nearest(player, GUARDS, NEAR_GUARD)) {
        return [comesTo(player, () => arrestsBoth(player))];
    }
    return [
        options => [
            `Yeah, I'll give it another go.`,
            [leadTo(picks)],
            `I'll try something different instead.`,
            [
                slave => [Mood.confused, `Are you givin' in already?`],
                player => [Mood.quiz, `I just want to try something else.`],
                slave => [Mood.bored, `Okay, if you want to try again, let me know.`],
            ],
        ],
    ];
};
const TRY = [
    `Yeah, okay, let's give it a go.`,
    [leadTo(() => givesItAGo())],
    `I need to do some other things first.`,
    [leadTo(() => otherThingsFirst())],
];

const beenHereAges = (): DialogueTree => [
    player => [Mood.neutral, `Oh, I've been here ages.`],
    slave => [
        Mood.quiz,
        `That's funny, I haven't seen you around here before. You're clothes look too clean for you to have been here ages.`,
    ],
    options => [`Okay, you caught me out.`, [leadTo(caughtOut)], `The guards allow me to clean my clothes.`, [leadTo(cleanClothes)]],
];
const caughtOut = (): DialogueTree => [
    player => [Mood.neutral, `Okay, you caught me out.`],
    slave => [
        Mood.happy,
        `Ah ha! I knew it! A new recruit then? It's a shame that I won't be around long enough to get to know you. I'm making a break for it today.`,
    ],
    slave => [Mood.happy, `I have a plan to get out of here! It's amazing in its sophistication.`],
    options => [
        `What are those big wooden doors in the corner of the compound?`,
        [leadTo(whatOfDoors)],
        `Oh yes, that sounds interesting.`,
        [leadTo(soundsInteresting)],
    ],
];
const justArrived = (): DialogueTree => [
    player => [Mood.neutral, `I've just arrived.`],
    slave => [
        Mood.happy,
        `Yeah, it looks like it as well. It's a shame that I won't be around long enough to get to know you. I'm making a break for it today. I have a plan to get out of here! It's amazing in its sophistication.`,
    ],
    options => [
        `What are those big wooden doors in the corner of the compound?`,
        [leadTo(whatOfDoors)],
        `Oh yes, that sounds interesting.`,
        [leadTo(soundsInteresting)],
    ],
];
const whatOfDoors = (): DialogueTree => [
    player => [Mood.quiz, `What are those big wooden doors in the corner of the compound?`],
    slave => [Mood.confused, `They lead to an underground mine, but you really don't want to go down there.`],
    slave => [
        Mood.confused,
        `I've only seen slaves and guards go down there, I never see the slaves come back up. At least up here you have a nice view and a bit of sun. <col=000080>-- The slave smiles at you and goes back to his work. --</col>`,
    ],
];
const cleanClothes = (): DialogueTree => [
    player => [Mood.neutral, `The guards allow me to clean my clothes.`],
    slave => [
        Mood.angry,
        `Oh, a special relationship with the guards heh? How very nice of them. Maybe you could persuade them to let me out of here?`,
    ],
];
const soundsInteresting = (): DialogueTree => [
    player => [Mood.neutral, `Oh yes, that sounds interesting.`],
    slave => [Mood.happy, `Yes, it is actually. I have all the details figured out except for one.`],
    options => [`What's that then?`, [leadTo(whatsThatThen)], `Oh, that's a shame.`, [leadTo(thatsAShame)]],
];
const whatsThatThen = (): DialogueTree => [
    player => [Mood.neutral, `What's that then?`],
    slave => [
        Mood.neutral,
        `<col=000080>-- The slave rattles the chains on his arms loudly. --</col> These bracelets, I can't seem to get them off. If I could get them off, I'd be able to climb my way out of here.`,
    ],
    options => [
        `I can try to undo them for you.`,
        [leadTo(offersToUndo)],
        `That's ridiculous, you're talking rubbish.`,
        [leadTo(talkingRubbish)],
    ],
];
const talkingRubbish = (): DialogueTree => [
    player => [Mood.neutral, `That's ridiculous, you're talking rubbish.`],
    slave => [Mood.happy, `No, it's true, I can make a break for it If I can just get these bracelets off.`],
    options => [`Good luck!`, [leadTo(wishesLuck)], `I can try to undo them for you.`, [leadTo(offersToUndo)]],
];
const wishesLuck = (): DialogueTree => [player => [Mood.neutral, `Good luck!`], slave => [Mood.neutral, `Thanks... same to you.`]];
const offersToUndo = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I can try to undo them for you.`],
    execute(() => reaches(player, Stage.spokeToSlave)),
    slave => [
        Mood.confused,
        `Really, that would be great... <col=000080>-- The slave looks at you strangely. --</col> Hang on a minute... I suppose you want something for doing this?`,
    ],
    slave => [Mood.confused, `The last time I did a trade in this place, I nearly lost the shirt from my back!`],
    options => [
        `It's funny you should say that...`,
        [
            player => [Mood.neutral, `It's funny you should say that actually.`],
            slave => [Mood.idle, `<col=000080>-- The slave looks at you blankly. --</col>`],
            slave => [Mood.neutral, `Yeah, go on!`],
            player => [Mood.quiz, `If I can get the chains off, you have to give me something, okay?`],
            slave => [Mood.quiz, `Sure, what do you want?`],
            player => [Mood.happy, `I want your clothes!`],
            slave => [Mood.shock, `Blimey!`],
            player => [Mood.quiz, `I can dress like a slave and gain access to the mine area to scout it out.`],
            slave => [
                Mood.neutral,
                `You're either incredibly brave or incredibly stupid. But what would I wear if you take my clothes? Get me some nice desert clothes and I'll think about it?`,
            ],
            slave => [Mood.quiz, `Do you still want to try and undo the locks for me?`],
            options => [
                `Yeah, okay, let's give it a go.`,
                [leadTo(givesItAGo)],
                `I need to do some other things first.`,
                [leadTo(otherThingsFirst)],
            ],
        ],
        `That sounds awful.`,
        [
            player => [Mood.neutral, `That sounds awful.`],
            slave => [
                Mood.neutral,
                `Yeah, bunch of no hopers, tried to rob me blind. But I guess that's what you get when you deal with convicts.`,
            ],
        ],
    ],
];
const givesItAGo = (): DialogueTree => [
    player => [Mood.neutral, `Yeah, okay, let's give it a go.`],
    slave => [Mood.neutral, `Great!`],
    leadTo(picks),
];
const wontTrade = (): DialogueTree => [
    player => [Mood.neutral, `No thanks...`],
    slave => [Mood.neutral, `Okay, fair enough, let me know if you change your mind though.`],
];
const otherThingsFirst = (): DialogueTree => [
    player => [Mood.neutral, `I need to do some other things first.`],
    slave => [Mood.neutral, `Okay, fair enough. Let me know when you want to give it another go.`],
];
const thatsAShame = (): DialogueTree => [
    player => [Mood.neutral, `Oh, that's a shame...`],
    player => [Mood.neutral, `Still, 'worse things happen at sea right?'`],
    slave => [Mood.confused, `You've obviously never worked as a slave`],
    slave => [Mood.angry, `...in a mining camp...`],
    slave => [Mood.angry, `...in the middle of the desert.`],
    player => [Mood.neutral, `Well I suppose I'd better be getting on my way now...`],
    slave => [Mood.idle, `<col=000080>-- The slave nods in agreement and goes back to work.</col>`],
];

const talk = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage >= Stage.hasClothes) {
        return looksLikeSlave(player)
            ? [slave => [Mood.neutral, `Not much to do here but mine all day long.`]]
            : [slave => [Mood.neutral, ASKS_FOR_CLOTHES], options => TRADE];
    }
    if (stage === Stage.freedSlave) {
        return [slave => [Mood.neutral, `Do you have the Desert Clothes yet?`], options => TRADE];
    }
    if (stage === Stage.spokeToSlave) {
        return [slave => [Mood.quiz, `Hello again, do you want to try and unlock my chains? I'd really appreciate it!`], options => TRY];
    }
    return [
        slave => [Mood.neutral, `You look like a new 'recruit'. How long have you been here?`],
        options => [`I've just arrived.`, [leadTo(justArrived)], `Oh, I've been here ages.`, [leadTo(beenHereAges)]],
    ];
};
const BY_DOORS = 'rs:unnamed_4985';
/** UNVERIFIED (MF-201 h): that he is too busy for whoever has nobody to look for: the plan is the quest's. */
export const talkToPlanner = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (npc.key !== BY_DOORS || (!isUnderWay(player) && stageOf(player) < Stage.started)) {
        await isTooBusy(player, npc);
        return;
    }
    if (stageOf(player) >= Stage.hasClothes && !looksLikeSlave(player)) {
        // Caught again, he is in his old clothes as he says so
        slaveAtLarge.set(player, 0);
    }
    await talks([player, { npc, key: 'slave' }], talk(player));
};

// --- The others ---

const SEES_WITHIN = 5;
/** They have no time, and a guard close by an eye for who is no slave. */
const isTooBusy = async (player: Player, slave: Npc): Promise<void> => {
    slave.say(`Hey leave me alone, can't you see that I'm busy?`);
    const guard = nearest(player, GUARDS, SEES_WITHIN);
    if (guard && !looksLikeSlave(player)) {
        await activeWorld.ticks(2);
        await isSeenThrough(player, guard);
    }
};
export const talkToSlave = ({ player, npc }: NpcInteractionAction): Promise<void> => isTooBusy(player, npc);

/** Old School's Transcript:Male slave; five of the nine recorded (3168, 3792), with the swing of the pick, 625. */
const COMPLAINS = [
    'Oohh, my arms.',
    `Work, work, work, that's all I ever do.`,
    'I feel so weak, I could faint.',
    `I'm so tired, I could sleep standing up.`,
    `What I wouldn't give for a good night's rest.`,
    'Ooh, my back.',
    `I'm rich in experience, poor in wealth.`,
    `I can't think straight I'm so tired.`,
    `I'm sick of this place.`,
];
/** The one in the north-west of the mine, in the old clothes. */
const WARNS = [
    `Beware the rowdies, they're spoiling for a fight.`,
    `One day I'm gonna get out of here.`,
    'I need a new pick axe.',
    `Work, work work, that's all I ever do!`,
    `Good luck to ya, you're gonna need it.`,
];

/** Measured in recordings 3168 and 3792: a swing every hundred ticks, five of the seven or eight, and words after 88 to 111. */
const SWINGS_EVERY = [100, 100] as const;
const COMPLAINS_EVERY = [88, 111] as const;
const SWINGS = { animation: 625, times: 2, of: 3 };
export const swingsPick = byItself(SWINGS_EVERY, slave => {
    if (randomBetween(1, SWINGS.of) <= SWINGS.times) {
        slave.playAnimation(SWINGS.animation);
    }
});
export const complains = byItself(COMPLAINS_EVERY, slave => slave.say(pick(COMPLAINS)));
export const warns = byItself(COMPLAINS_EVERY, slave => slave.say(pick(WARNS)));
