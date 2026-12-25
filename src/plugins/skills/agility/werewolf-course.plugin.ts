import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findQuest } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { Emote, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { closeTrapdoor, openTrapdoor } from '@plugins/objects/trapdoors/trapdoor.plugin';
import * as course from '../../../../data/config/agility/werewolf-course.json';
import { CLIMBING, Glide, Sound, onObstacle, pDelay, tick, walkOver, walkOverTo } from './obstacles';

/**
 * The Werewolf agility course under Canifis (60), as OSRS was recorded running a lap (rune-js-research): the trapdoor
 * down, five stepping stones, three hurdles, a pipe, the stick the Agility Boss throws to fetch, the skull slope and
 * the deathslide, and the stick handed to an Agility Trainer for the lap's bonus. Only those who completed Creature
 * of Fenkenstrain and wear a ring of charos may go down.
 */

const WEREWOLF = 'rs:werewolf';
const BOSS = 'rs:agility_boss';
/** The one by the ladder, who takes the stick. */
const STICK_TRAINER = 'rs:agility_trainer:1664';
const TRAINERS = ['rs:agility_trainer', STICK_TRAINER];
const STICK = 'rs:stick';
/** Animations and sounds, as recorded (the 435 cache's numbers, OSRS's names). */
const Seq = { JUMP_STONES: 1604, JUMP_HURDLE: 1603, PIPE: 749, THROW_STICK: 1619, ZIPLINE_BITE: 1601, ZIPLINE_SLIDE: 1602 };
// UNVERIFIED (MT-64), heard in no recording and on no film: bite by Lost City 377 alone; deathslide_first, deathslide_second by Jagex's
// name for the sound alone.
const WolfSound = { JUMP: 2461, HURDLE: 1936, BITE: 1933, SLIDE_START: 1934, SLIDE_END: 1935 };
/** Stepping stones are jumped to from the stone before, two tiles off over the water. */
const STONE_REACH = 2;
/** The deathslide's run: five tiles a tick south from the zip line, then two more. */
const SLIDE_STOPS = [9905, 9900, 9895, 9890, 9885, 9880, 9875];
const SLIDE_END = 9873;

const at = (tile: number[]) => new Position(tile[0], tile[1], tile[2] ?? 0);
const near = (player: Player, keys: string[], reach: number): Npc | undefined =>
    activeWorld.npcList.find(
        (npc): npc is Npc =>
            !!npc &&
            keys.includes(npc.key) &&
            npc.instanceId === player.instance.instanceId &&
            npc.position.level === player.position.level &&
            npc.position.withinInteractionDistance(player.position, reach),
    );

/**
 * Only a werewolf goes down: Creature of Fenkenstrain completed and a ring of charos worn, the quest's reward. Both are asked
 * once the quest is on the server: before that nobody could have either, and the guard takes everyone for one of his own.
 */
// UNVERIFIED (CW-22): open to all only because the quest is not built; in 2006 it was locked. Registering it settles it.
const isWerewolf = (player: Player): boolean =>
    !findQuest(course.quest) ||
    (questStageReached(questProgressOf(player, course.quest), 'complete') && player.isItemEquipped(gameId(course.ring)));

/**
 * Climb-down on the open trapdoor, as recorded (R1149, R366, R1858): the guard turns away anyone who is not a
 * werewolf, and wishes a werewolf luck; on "continue" the climb, at once.
 */
const climbDown = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const guard = near(player, [WEREWOLF], 3);
    if (!isWerewolf(player)) {
        if (guard) {
            await dialogue(
                [player, { npc: guard, key: 'werewolf' }],
                [
                    werewolf => [
                        Emote.GENERIC,
                        "You can't go down there, human. If it wasn't my duty to guard this trapdoor, I would be relieving you of the burden of your life right now.",
                    ],
                ],
            );
        }
        return;
    }
    if (guard) {
        await dialogue(
            [player, { npc: guard, key: 'werewolf' }],
            [
                werewolf => [
                    Emote.GENERIC,
                    'Good luck down there, my friend. Remember, to the west is the main agility course, while to the east is a skullball course.',
                ],
            ],
        );
    }
    player.sendMessage('You climb down through the trapdoor...');
    player.teleport(at(course.down));
};

/**
 * The trapdoor's guard, as recorded: close-mouthed to a human (R1149), welcoming to a werewolf (R366), the player's
 * head as recorded. The guard's head (model 5188) takes the human chat animations (research NS-56): OSRS's angry,
 * neutral and sad werewolf heads (6550-6552, past the 435 cache's) as the human angry, neutral and sad ones.
 */
const talkToGuard = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const guard = { npc, key: 'werewolf' };
    if (!isWerewolf(player)) {
        await dialogue(
            [player, guard],
            [
                player => [Emote.POMPOUS, "What's beneath the trapdoor?"],
                werewolf => [Emote.ANGRY, "That's none of your business, human, and I'll never tell."],
                player => [Emote.POMPOUS, "Oh, come on - I'm only curious."],
                werewolf => [
                    Emote.GENERIC,
                    "If it wasn't my duty to stand here and guard our agility course from the likes of you, I would be relieving you of your life right now.",
                ],
                player => [Emote.GENERIC, "So it's an agility course, then?"],
                werewolf => [Emote.SAD, "No ... yes ... oh blast - you didn't hear me say anything, right?"],
                player => [Emote.GENERIC, 'No problem. Can I come in?'],
                werewolf => [Emote.SAD, "No, human - it's werewolves only."],
            ],
        );
        return;
    }
    await dialogue(
        [player, guard],
        [
            player => [Emote.POMPOUS, "What's beneath the trapdoor?"],
            werewolf => [Emote.GENERIC, "It's an agility course designed for lycanthropes like ourselves, my friend."],
            player => [Emote.GENERIC, 'Can I come in and use it?'],
            // Jagex's own "and and"
            werewolf => [
                Emote.GENERIC,
                'Certainly. The cavern contains two courses - on the west side is a Level 60 Agility Course, and and the east side is a Level 25 Skullball Course.',
            ],
        ],
    );
};

/** Up the ladder: the reach on the click's tick, and the player beside the trapdoor the next (R366@10544-10545). */
const ladderUp = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.playAnimation(828);
    await tick();
    player.teleport(at(course.up));
};

/** The stepping stones in the order they are crossed, from the bank's launch tile (R1858). */
const STONES = [
    [3538, 9873],
    [3538, 9875],
    [3538, 9877],
    [3540, 9877],
    [3540, 9879],
    [3540, 9881],
].map(([x, y]) => new Position(x, y, 0));

/**
 * A stepping stone, jumped to from the tile before it on the route: two ticks after walking up to that tile, or at once
 * from the stone before (R1858@15937-15947). Out of reach of it, the player is told so. The first sets the Agility Boss
 * throwing the stick.
 */
const steppingStone = ({ player, position }: ObjectInteractionAction) => {
    const index = STONES.findIndex(stone => stone.x === position.x && stone.y === position.y);
    if (index < 1) {
        return;
    }
    const launch = STONES[index - 1];
    const onLaunch = player.position.equals(launch);
    if (!onLaunch && index > 1) {
        // OSRS's words; no 2006 source gives them
        player.sendMessage("You can't reach that from here.");
        return;
    }
    return onObstacle(player, async () => {
        if (!onLaunch) {
            await walkOverTo(player, launch);
            await pDelay(1);
        }
        const dx = position.x - launch.x;
        const dy = position.y - launch.y;
        const direction = dy > 0 ? Glide.NORTH : dy < 0 ? Glide.SOUTH : dx > 0 ? Glide.EAST : Glide.WEST;
        player.playSound(WolfSound.JUMP, 1, 5);
        player.playAnimation(Seq.JUMP_STONES);
        player.exactMove(new Position(position.x, position.y, position.level), 34, direction as 0 | 1 | 2 | 3, false, 12);
        player.skills.addExp('agility', course.xp.stone);
        if (index === 1) {
            throwStick(player);
        }
        await tick();
    });
};

/** Where the Agility Boss throws the stick from, and where it lands (R1858@15939). */
const THROWN_FROM = new Position(3540, 9873, 0);
const STICK_FLIGHT = { id: 338, startHeight: 40, endHeight: 36, start: 30, end: 180, slope: 10, offset: 32 };

/**
 * "FETCH!!!!!": the Agility Boss throws the stick (spot anim 338, as recorded) to land past the pipe, where this
 * player picks it up.
 */
const throwStick = (player: Player): void => {
    const boss = near(player, [BOSS], 10);
    if (boss) {
        boss.say('FETCH!!!!!');
        boss.playAnimation(Seq.THROW_STICK);
    }
    const landing = at(course.stick);
    const { id, startHeight, endHeight, start, end, slope, offset } = STICK_FLIGHT;
    for (const viewer of activeWorld.findNearbyPlayers(THROWN_FROM, 64, player.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            THROWN_FROM,
            landing.x - THROWN_FROM.x,
            landing.y - THROWN_FROM.y,
            id,
            startHeight,
            endHeight,
            end,
            0,
            start,
            slope,
            offset,
        );
    }
    player.instance.spawnWorldItem({ itemId: gameId(STICK), amount: 1 }, landing, { owner: player, expires: 200 });
};

const hurdle = ({ player, position }: ObjectInteractionAction) => {
    if (player.position.y !== position.y - 1) {
        return;
    }
    return onObstacle(player, async () => {
        player.playAnimation(Seq.JUMP_HURDLE);
        player.playSound(WolfSound.HURDLE);
        const { x, y, level } = player.position;
        player.exactMove(new Position(x, y + 2, level), 50, Glide.NORTH, false, 8);
        player.skills.addExp('agility', course.xp.hurdle);
        await tick();
    });
};

const pipe = ({ player, position }: ObjectInteractionAction) => {
    if (player.position.y > position.y) {
        return;
    }
    return onObstacle(player, async () => {
        await walkOver(player, position.x - player.position.x, position.y - 1 - player.position.y);
        await pDelay(1);
        player.playAnimation({ id: Seq.PIPE, delay: 20 });
        player.playSound(Sound.SQUEEZE_IN, 1, 7);
        player.exactMove(new Position(position.x, position.y + 2, position.level), 120, Glide.NORTH, false, 24);
        near(player, TRAINERS, 6)?.say('Let the bloodlust take you!!');
        await pDelay(3);
        player.playAnimation(Seq.PIPE);
        player.playSound(Sound.SQUEEZE_IN, 1, 10);
        player.exactMove(new Position(position.x, position.y + 5, position.level), 80, Glide.NORTH);
        player.skills.addExp('agility', course.xp.pipe);
    });
};

const skullSlope = ({ player }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        player.overrideStance(CLIMBING);
        player.playSound(Sound.CLIMBING_LOOP, 4);
        await walkOver(player, -2, 0);
        player.overrideStance(null);
        await tick();
        player.skills.addExp('agility', course.xp.slope);
    });

/** The deathslide, by the teeth: headgear off first. */
const deathslide = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (player.getEquippedItem('head')) {
        const trainer = near(player, TRAINERS, 8);
        if (trainer) {
            await dialogue(
                [player, { npc: trainer, key: 'trainer' }],
                [
                    trainer => [
                        Emote.GENERIC,
                        "You need to take your headgear off before you try the Deathslide, otherwise you won't be able to get a good enough grip with your teeth.",
                    ],
                ],
            );
        }
        return;
    }
    return onObstacle(player, async () => {
        player.sendMessage('You bravely cling on to the death slide by your teeth...');
        player.playAnimation(Seq.ZIPLINE_BITE);
        player.playSound(WolfSound.BITE);
        await pDelay(1);
        player.playAnimation(Seq.ZIPLINE_SLIDE);
        player.playSound(WolfSound.SLIDE_START);
        for (const y of SLIDE_STOPS) {
            player.exactMove(new Position(player.position.x, y, player.position.level), 30, Glide.SOUTH);
            await tick();
        }
        player.playSound(WolfSound.SLIDE_END);
        player.exactMove(new Position(player.position.x, SLIDE_END, player.position.level), 15, Glide.SOUTH);
        await tick();
        player.sendMessage('... and land safely on your feet.');
        player.skills.addExp('agility', course.xp.deathslide);
    });
};

/**
 * The Agility Trainer by the ladder takes the stick for the lap's bonus (Give-Stick), with no more than the message,
 * as recorded (R1858@16008-16009). Give-Stick without a stick: no source says, so nothing happens.
 */
const trainer = ({ player }: NpcInteractionAction): void => {
    if (player.inventory.has(gameId(STICK))) {
        player.inventory.removeFirst(gameId(STICK));
        player.sendMessage('You give the stick to the werewolf.');
        player.skills.addExp('agility', course.xp.stick);
    }
};

/**
 * What the trainer by the ladder says over his head, one line every twelve ticks whatever the player does (R1858: t15928, t15940,
 * t16012, t16024 and t16036, all on one count). The lines are the OSRS wiki's transcript of him; two of them are in the recording.
 */
// UNVERIFIED (CW-55): that each line is as likely as the others. Of the five recorded, four are the last and one the first. A
// recording of somebody standing by him for some minutes would settle it.
const REMINDERS = [
    'Remember - no stick, no agility bonus!',
    "Bring me the stick when you've finished the course!",
    "Don't forget to give me the stick when you're done!",
];
const REMINDER_EVERY = 12;
const remind: npcInitActionHandler = async ({ npc }) => {
    try {
        while (npc.exists) {
            await npc.tickQueue.requestTicks({ ticks: REMINDER_EVERY, pausable: true });
            npc.say(REMINDERS[randomBetween(0, REMINDERS.length - 1)]);
        }
    } catch {
        // He has left the world
    }
};

const hook = (objectIds: string[], options: string, handler: (action: ObjectInteractionAction) => unknown, walkTo = true) => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo,
    arriveDelay: false,
    handler,
});

export default {
    pluginId: 'rs:agility_werewolf_course',
    hooks: [
        // The trapdoor opens and shuts as any trapdoor does, with its own sounds (trapdoor_open 91, trapdoor_close 90)
        {
            type: 'object_interaction',
            objectIds: 'rs:object/5131',
            options: 'open',
            walkTo: true,
            handler: openTrapdoor('rs:object/5132', 91),
        },
        { type: 'object_interaction', objectIds: 'rs:object/5132', options: 'close', walkTo: true, handler: closeTrapdoor(90) },
        hook(['rs:object/5132'], 'climb-down', climbDown),
        hook(['rs:object/5130'], 'climb-up', ladderUp),
        hook(['rs:object/5138'], 'jump-to', steppingStone, false),
        { type: 'npc_interaction', npcs: WEREWOLF, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkToGuard },
        hook(['rs:object/5133', 'rs:object/5134', 'rs:object/5135'], 'jump', hurdle),
        hook(['rs:object/5152'], 'squeeze-through', pipe),
        hook(['rs:object/5136'], 'climb-up', skullSlope),
        hook(['rs:object/5139', 'rs:object/5140', 'rs:object/5141'], 'teeth-grip', deathslide),
        // The trainer by the ladder takes the stick (the others along the course have nothing to say but shouts)
        { type: 'npc_interaction', npcs: STICK_TRAINER, options: 'give-stick', walkTo: true, handler: trainer },
        { type: 'npc_init', npcs: STICK_TRAINER, handler: remind },
    ],
};
