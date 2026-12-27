import type { AreaEnterAction } from '@engine/action/pipe/area-enter.action';
import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { holdsPlunder, offersPlunder } from '@plugins/minigames/pyramid-plunder/talk';
import * as data from '../../../../data/config/agility/agility-pyramid.json';
import { CLIMBING, Glide, LOG_BALANCE, Sound, glide, onObstacle, pDelay, tick, walkOver, walkOverTo } from './obstacles';

/**
 * The Agility Pyramid (30, released 16 January 2006), as OSRS was recorded running a lap (rune-js-research,
 * research/MOVEMENT.md): steps up four levels, the last into the upper area the map keeps apart, low walls, ledges,
 * planks, gaps to cross and to jump, stone blocks that slide a player on, and the moving blocks; at the top, a pyramid
 * top to take and a passage down. Simon Templeton buys the tops at the 2006 price. Fail rolls are not implemented: no
 * rates are known and no fail was recorded.
 */

type Kind = 'lowWall' | 'ledge' | 'plank' | 'gapCross' | 'gapJump';
interface Obstacle {
    kind: Kind;
    from: number[];
    to: number[];
    /** The animation a ledge is left with, where it is not the others'. */
    off?: number;
}

const PYRAMID_TOP = 'rs:pyramid_top';
const COINS = 'rs:coins';
/** Set while the player has this lap's pyramid top, cleared by the passage down. */
const TOP_TAKEN = 'agility:pyramid_top_taken';

/** Animations and gaits (OSRS's, recorded; 2004Scape's names where it has them). */
const LOW_WALL = 840;
/** Sidestepping to the left, as the lap goes, and to the right, back again (human_into_sidestepl and human_into_sidestep, and so on). */
const LEDGE = { on: 753, off: 759, stance: scriptedStance(757, 756, 757) };
/**
 * UNVERIFIED (CW-123): the way back over an obstacle: both recorded laps go one way. The other hand's animations are there for it
 * (agility_pyramid_ledge_on_left, _walk_left and _off_left for the gaps); that it pays as the way there does is 2009scape's. A recording or a
 * film of somebody going back would settle it.
 */
const LEDGE_BACK = { on: 752, off: 758, stance: scriptedStance(755, 754, 755) };
const GAP = { on: 3057, off: 3058, stance: scriptedStance(3060, 3060) };
const GAP_BACK = { on: 3053, off: 3054, stance: scriptedStance(3059, 3059) };
const GAP_JUMP = 3067;
const STONE_BLOCK = 1115;
const TOP_CLIMB = 3063;

/** The sounds of a recorded lap (OSRS, rune-js-research's cap1757), by the 435 cache's numbers. */
const PyramidSound = {
    BLOCK: 1395,
    SCRAPE: 1396,
    HANDHOLDS: 2450,
    FALL_LAND: 2455,
    JUMP_FURTHER: 2465,
} as const;
/** The jingle at the top (pyramid_top). */
const TOP_JINGLE = 'rs:jingle_151';

const key = (x: number, y: number, level: number) => `${x},${y},${level}`;
const tile = (at: number[], level: number) => new Position(at[0], at[1], at[2] ?? level);

/** The glide direction from one tile to the next along a line. */
const towards = (from: Position, to: Position): number => {
    if (to.y > from.y) {
        return Glide.NORTH;
    }
    if (to.y < from.y) {
        return Glide.SOUTH;
    }
    return to.x > from.x ? Glide.EAST : Glide.WEST;
};

const pay = (player: Player, kind: keyof typeof data.xp): void => player.skills.addExp('agility', data.xp[kind]);

/** How an obstacle is taken: back again or not, and what else is its own. */
interface Way {
    isBack: boolean;
    off?: number;
}

/** A low wall: over it two ticks after arriving, on the far side three ticks later. */
const lowWall = async (player: Player, to: Position): Promise<void> => {
    await pDelay(1);
    player.sendMessage('You climb the low wall...');
    player.playAnimation({ id: LOW_WALL, delay: 30 });
    player.playSound(Sound.CLIMB_WALL, 1, 30);
    player.exactMove(to, 100, towards(player.position, to) as 0 | 1 | 2 | 3, false, 30);
    await pDelay(2);
    player.sendMessage('... and make it over.');
    pay(player, 'lowWall');
};

/** A ledge: sidestepped a tile a tick from the moment the foot is on it, and done two ticks after the last (OSRS 1757 and 2932, ten of ten). */
const ledge = async (player: Player, to: Position, { off, isBack }: Way): Promise<void> => {
    const step = isBack ? LEDGE_BACK : LEDGE;
    await pDelay(0);
    player.sendMessage('You put your foot on the ledge and try to edge across...');
    player.playAnimation(step.on);
    player.playSound(Sound.BALANCING_LEDGE, 5);
    player.overrideStance(step.stance);
    await walkOverTo(player, to);
    await pDelay(0);
    player.sendMessage('You skillfully edge across the gap.');
    player.playAnimation((!isBack && off) || step.off);
    player.overrideStance(null);
    pay(player, 'ledge');
};

/** A plank: walked in the log-balance gait two ticks after arriving, done the tick after the last step (the same laps, three of three). */
const plank = async (player: Player, to: Position): Promise<void> => {
    await pDelay(1);
    player.sendMessage('You walk carefully across the slippery plank...');
    player.playSound(Sound.LOG_BALANCE, 3);
    player.overrideStance(LOG_BALANCE);
    await walkOverTo(player, to);
    player.overrideStance(null);
    pay(player, 'plank');
};

/**
 * A gap crossed hanging by the hands from the wall: three tiles, a tile a tick from the tick after the grip, the last two in one tick, and
 * down two ticks on (OSRS 1757 and 2932, six of six).
 */
const gapCross = async (player: Player, to: Position, { isBack }: Way): Promise<void> => {
    const hang = isBack ? GAP_BACK : GAP;
    await pDelay(0);
    player.playAnimation(hang.on);
    player.playSound(PyramidSound.HANDHOLDS);
    player.overrideStance(hang.stance);
    await tick();
    const { x, y } = player.position;
    const [dx, dy] = [Math.sign(to.x - x), Math.sign(to.y - y)];
    await walkOver(player, to.x - x - 2 * dx, to.y - y - 2 * dy);
    await walkOver(player, 2 * dx, 2 * dy, 'run');
    await tick();
    player.playAnimation(hang.off);
    player.playSound(PyramidSound.FALL_LAND);
    player.overrideStance(null);
    pay(player, 'gapCross');
};

/** A gap jumped: three tiles in one leap, the XP three ticks on. */
const gapJump = async (player: Player, to: Position): Promise<void> => {
    player.sendMessage('You jump the gap...');
    player.playAnimation({ id: GAP_JUMP, delay: 20 });
    player.playSound(PyramidSound.JUMP_FURTHER, 1, 20);
    player.exactMove(to, 85, towards(player.position, to) as 0 | 1 | 2 | 3, false, 53);
    await pDelay(2);
    pay(player, 'gapJump');
};

const CROSSINGS: Record<Kind, (player: Player, to: Position, way: Way) => Promise<void>> = { lowWall, ledge, plank, gapCross, gapJump };

/**
 * The climbing rocks either side of the hollow the pyramid stands in, up in one long scramble and down in the climbing gait.
 * Each side goes in its own time, as recorded: up both, cap2932 t163 to t185; down the western ones, cap101 t10128 and cap3199
 * t8569; down the eastern ones, cap101 t10115, cap1757 t22284 and cap1788 t5789. No level was asked for and nobody fell.
 */
interface Rocks {
    /** The tile a player stands on below them and above them, west to east. */
    below: number;
    above: number;
    /** Whether the way up begins with a step onto the rocks. */
    stepsOn: boolean;
    upXp: number;
    /** Whether the way down ends a tick after the last step, or with it. */
    settles: boolean;
}
const ROCKS: Record<number, Rocks> = {
    16535: { below: 3334, above: 3338, stepsOn: true, upXp: 0, settles: false },
    16536: { below: 3348, above: 3352, stepsOn: false, upXp: 5, settles: true },
};
const ROCKS_DOWN_XP = 1;
/** human_climbing_down, which the scramble up plays too, the player's face to the west. */
const SCRAMBLE = 740;

const climbingRocks = ({ player, object }: ObjectInteractionAction) => {
    const { below, above, stepsOn, upXp, settles } = ROCKS[object.objectId];
    const { x, y, level } = player.position;
    return onObstacle(player, async () => {
        if (x <= below) {
            await pDelay(stepsOn ? 1 : 2);
            if (stepsOn) {
                await walkOver(player, 1, 0);
                await pDelay(0);
            }
            player.playSound(Sound.CLIMBING_LOOP, 8, 15);
            await glide(player, SCRAMBLE, 15, new Position(above, y, level), 0, 150, Glide.WEST, 4);
            player.stopAnimation();
            if (upXp) {
                player.skills.addExp('agility', upXp);
            }
            return;
        }
        await pDelay(2);
        player.playSound(Sound.CLIMBING_LOOP, 7);
        player.overrideStance(CLIMBING);
        await walkOver(player, below - x, 0);
        if (settles) {
            await tick();
        }
        player.overrideStance(null);
        player.skills.addExp('agility', ROCKS_DOWN_XP);
    });
};

const OBSTACLES = Object.entries(data.obstacles as Record<string, Obstacle>).map(([at, obstacle]) => ({
    ...obstacle,
    level: Number(at.split(',')[2]),
}));
const apart = (x: number, y: number, [toX, toY]: number[]): number => Math.max(Math.abs(x - toX), Math.abs(y - toY));

/**
 * The obstacle an object belongs to: each has objects at both of its ends, and some along it, all with the same option. The nearest of
 * its kind, by whichever end is nearer.
 */
export const obstacleAt = (kind: Kind, { x, y, level }: { x: number; y: number; level: number }): Obstacle | undefined => {
    const toIt = ({ from, to }: Obstacle): number => Math.min(apart(x, y, from), apart(x, y, to));
    return OBSTACLES.filter(obstacle => obstacle.kind === kind && obstacle.level === level).sort((a, b) => toIt(a) - toIt(b))[0];
};

/** Across an obstacle from the end the player stands at: as the lap goes, or back. */
const obstacle =
    (kind: Kind) =>
    ({ player, position }: ObjectInteractionAction) => {
        const found = obstacleAt(kind, position);
        if (!found) {
            return;
        }
        const { x, y } = player.position;
        const isBack = apart(x, y, found.to) < apart(x, y, found.from);
        const [from, to] = isBack ? [found.to, found.from] : [found.from, found.to];
        return onObstacle(player, async () => {
            const start = tile(from, position.level);
            if (!player.position.equals(start)) {
                await walkOverTo(player, start);
            }
            await CROSSINGS[kind](player, tile(to, position.level), { isBack, off: found.off });
        });
    };

/** The steps up a level, the last of them into the upper area; the ground floor's only at 30 Agility. */
const stepsUp = ({ player, position }: ObjectInteractionAction) => {
    const steps = (data.steps as Record<string, { from: number[]; to: number[] }>)[key(position.x, position.y, position.level)];
    if (!steps) {
        return;
    }
    if (position.level === 0 && player.skills.getLevel('agility') < data.level) {
        void dialogue([player], [text => `You need an Agility level of ${data.level} to climb the pyramid.`]);
        return;
    }
    return onObstacle(player, async () => {
        await pDelay(1);
        player.teleport(tile(steps.to, position.level));
    });
};

const stepsDown = ({ player, position }: ObjectInteractionAction) => {
    const to = (data.downSteps as Record<string, number[]>)[key(position.x, position.y, position.level)];
    if (to) {
        player.teleport(tile(to, position.level));
    }
};

/** The rocks at the top: a pyramid top for each lap. */
const topRocks = ({ player }: ObjectInteractionAction) => {
    if (player.savedMetadata[TOP_TAKEN]) {
        return;
    }
    return onObstacle(player, async () => {
        player.playAnimation(TOP_CLIMB);
        player.playSound(Sound.CLIMBING_LOOP, 4);
        await tick();
        player.music.jingle(TOP_JINGLE);
        player.savedMetadata[TOP_TAKEN] = true;
        // UNVERIFIED (FP-2): with no room it falls at the feet, Lost City's engine rule; it has no script for the pyramid. A
        // recording of the climb with a full pack would settle it.
        giveOrDrop(player, { itemId: gameId(PYRAMID_TOP), amount: 1 });
        await dialogue([player], [item => [gameId(PYRAMID_TOP), 'You find a golden pyramid!']]);
    });
};

/** The passage down to the base: the lap's bonus when the top was taken on it. */
const doorway = ({ player }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        // As recorded: the tick after arriving, the player at the base, the bonus, and the passage told in a message box
        await pDelay(0);
        player.teleport(tile(data.base, 0));
        if (player.savedMetadata[TOP_TAKEN]) {
            player.skills.addExp('agility', data.topXp);
            delete player.savedMetadata[TOP_TAKEN];
        }
        await dialogue([player], [text => 'You climb down the steep passage. It leads to the base of the pyramid.']);
    });

/** A stone block: stepped on going the lap's way, it slides the player two tiles on. */
const stoneBlocks = Object.entries(data.stoneBlocks).map(([at, landing]) => {
    const [x, y, level] = at.split(',').map(Number);
    return { trigger: new Position(x, y, level), landing: new Position(landing[0], landing[1], level) };
});

const stoneBlock = ({ player, to, teleporting }: AreaEnterAction) => {
    const block = stoneBlocks.find(candidate => candidate.trigger.equals(to));
    if (!block || teleporting || player.lock.has('cutscene')) {
        return;
    }
    return onObstacle(player, async () => {
        player.playAnimation(STONE_BLOCK);
        player.playSound(PyramidSound.SCRAPE);
        player.playSound(PyramidSound.FALL_LAND, 1, 25);
        player.exactMove(block.landing, 30, towards(block.trigger, block.landing) as 0 | 1 | 2 | 3, false, 10);
        await tick();
        pay(player, 'stoneBlock');
    });
};

/** The moving blocks slide out two tiles and back, a tile a tick, every so many ticks, for as long as they stand. */
const slide = async (npc: Npc): Promise<void> => {
    const motion = (data.blocks as Record<string, { out: number[]; period: number }>)[npc.key];
    if (!motion) {
        return;
    }
    const home = npc.position;
    const [dx, dy] = motion.out;
    const stepTo = (x: number, y: number) => {
        npc.walkingQueue.clear();
        npc.walkingQueue.valid = true;
        npc.walkingQueue.forced = true;
        npc.walkingQueue.add(x, y);
    };
    while (npc.exists) {
        // The block grinds out (pyramid_block, heard within five tiles of its home, as recorded)
        activeWorld.playLocationSound(home, npc.instance.instanceId, PyramidSound.BLOCK, 1, 5);
        stepTo(home.x + Math.sign(dx), home.y + Math.sign(dy));
        await tick();
        stepTo(home.x + dx, home.y + dy);
        await activeWorld.ticks(3);
        stepTo(home.x + Math.sign(dx), home.y + Math.sign(dy));
        await tick();
        stepTo(home.x, home.y);
        await activeWorld.ticks(motion.period - 5);
    }
};

/** Set once Simon has told the player who he is and what he wants (the 435 varp's `simon_named` bit). */
const SIMON_NAMED = 'agility:simon_named';
/** Set once the player has sold Simon a pyramid top (OSRS's third stage of his talk). */
const SIMON_SOLD = 'agility:simon_sold';

const topsHeld = (player: Player): number => player.inventory.items.filter(item => item?.itemId === gameId(PYRAMID_TOP)).length;

/**
 * Simon takes every top the player holds, 1,000 coins each in 2006, told in an item box, and is pleased (OSRS
 * Transcript:Simon Templeton, "Using items on him"; research/wiki-transcripts/Simon_Templeton.md).
 */
const sellTops = async (player: Player, npc: Npc): Promise<void> => {
    const tops = topsHeld(player);
    if (tops === 0) {
        // Put down while he asked
        return;
    }
    for (let taken = 0; taken < tops; taken++) {
        player.inventory.removeFirst(gameId(PYRAMID_TOP), false);
    }
    giveOrDrop(player, { itemId: gameId(COINS), amount: tops * data.coinsPerTop });
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    player.savedMetadata[SIMON_SOLD] = true;
    await dialogue(
        [player, { npc, key: 'simon' }],
        [
            item => [gameId(PYRAMID_TOP), `You hand over the artefact(s) and Simon hands you ${tops * data.coinsPerTop} coins.`],
            simon => [
                Emote.HAPPY,
                "Ripper! Thanks a bundle, mate! Thanks to you I can fulfill me contract. You're a true blue! The boss will be pleased.",
            ],
            player => [Emote.WONDERING, 'Glad I was able to help... but who is your boss? I thought you worked for the museum?'],
            simon => [Emote.GENERIC, 'Mind your own bizzo, mate. But if you get any more, you know where I am!'],
        ],
    );
};

/**
 * Simon's talk, by stage, as the OSRS transcript has it (research/wiki-transcripts/Simon_Templeton.md), with 2006's
 * 1,000 coins for 10,000 and Pyramid Plunder's things where the player brings any: the first meeting, as OSRS recorded it with its
 * heads (cap1757 t22296-22308); then, until a top is sold, "Hello, Simon."; after one is, his own greeting. With tops
 * held the player sells them or keeps them. The later stages' heads are not recorded: the recorded ones' moods are
 * used for them.
 */
const talkToSimon = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (holdsPlunder(player) && topsHeld(player) === 0) {
        await offersPlunder(player, npc as Npc);
        return;
    }
    const simon = { npc, key: 'simon' };
    if (!player.savedMetadata[SIMON_NAMED]) {
        await dialogue(
            [player, simon],
            [
                player => [Emote.HAPPY, 'Hello.'],
                simon => [Emote.HAPPY, "G'day, mate. I'm Simon - Simon Templeton. Who are you?"],
                player => [Emote.HAPPY, `I'm ${player.displayName}. What are you doing all the way out here?`],
                simon => [Emote.GENERIC, "I've been contracted to retrieve artefacts from the top of this magnificent pyramid."],
                player => [Emote.POMPOUS, 'So, why are you down here and not up there then?'],
                simon => [
                    Emote.SAD,
                    "Well, it's me back - an old injury I picked up in Sophanem has come back to haunt me. I was working for the " +
                        "Museum of Varrock, and the gold I had been given wasn't enough to pay for the carpet rides, let alone any " +
                        "decent equipment. But that was a long time ago... I can't even lift a chisel right now. There's no way I " +
                        'can climb all the way up there.',
                ],
                player => [Emote.POMPOUS, 'How on earth did you get down the cliff face, then?'],
                simon => [
                    Emote.SAD,
                    "That's what set off the injury. I was fine before I scrabbled down that pesky slope. I think it will be a " +
                        'while before I can climb back up again; I must be getting old.',
                ],
                simon => [
                    Emote.GENERIC,
                    "Hang on a second... You look like you're pretty agile and up for a challenge. How about you retrieve it for me?",
                ],
                simon => [Emote.HAPPY, `I'll tell you what, I'll give you ${data.coinsPerTop} coins for every artefact you get for me.`],
                player => [Emote.HAPPY, "I'll see what I can do."],
                simon => [Emote.HAPPY, 'Good on ya, mate!'],
            ],
        );
        player.savedMetadata[SIMON_NAMED] = true;
        return;
    }
    const sold = !!player.savedMetadata[SIMON_SOLD];
    const greeting: DialogueTree = sold
        ? [simon => [Emote.HAPPY, "G'day, mate. Got any new pyramid artefacts for me?"]]
        : [
              player => [Emote.HAPPY, 'Hello, Simon.'],
              simon => [Emote.HAPPY, `G'day, ${player.displayName}.`],
              player => [Emote.HAPPY, "How's it going?"],
              simon => [Emote.HAPPY, 'Not bad, mate, not bad at all. Got any artefacts for me?'],
          ];
    const tops = topsHeld(player);
    if (tops === 0) {
        await dialogue(
            [player, simon],
            [
                ...greeting,
                ...(sold
                    ? [
                          player => [Emote.GENERIC, "No, I haven't."],
                          simon => [Emote.GENERIC, 'Well, keep my offer in mind if you do find one.'],
                          player => [Emote.GENERIC, 'I will. Goodbye, Simon.'],
                          simon => [Emote.HAPPY, 'Bye, mate.'],
                      ]
                    : [
                          player => [Emote.SAD, "No, I haven't."],
                          simon => [
                              Emote.GENERIC,
                              "Try harder, mate! It won't be long till some other critter turns up and snatches them out from under your eyes.",
                          ],
                          player => [Emote.GENERIC, 'I will, goodbye.'],
                          simon => [Emote.HAPPY, 'Bye, cobber.'],
                      ]),
            ],
        );
        return;
    }
    let sell = false;
    const one = tops === 1;
    await dialogue(
        [player, simon],
        [
            ...greeting,
            options => [
                one ? 'Sell it.' : 'Sell them.',
                [execute(() => (sell = true))],
                one ? 'Keep it.' : 'Keep them.',
                [
                    player => [
                        Emote.GENERIC,
                        one ? 'I have one, but I want to keep it for now.' : 'I have some, but I want to keep them for now.',
                    ],
                    simon => [Emote.WORRIED, 'Careful, mate, people might come looking for a thing like that!'],
                    player => [Emote.GENERIC, "Thanks for the advice, but I'll hang onto it for now."],
                    simon => [Emote.HAPPY, 'Bye, cobber.'],
                ],
            ],
        ],
    );
    if (sell) {
        await sellTops(player, npc as Npc);
    }
};

/**
 * A pyramid top used on Simon: before he has explained himself, his line about talking first (recorded); after, he
 * buys every top held.
 */
const topOnSimon = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    if (!player.savedMetadata[SIMON_NAMED]) {
        await dialogue(
            [player, { npc, key: 'simon' }],
            [
                simon => [
                    Emote.HAPPY,
                    "That's a nice looking artefact you got there mate. Gimme a chat and lemme explain what these are all about first!",
                ],
            ],
        );
        return;
    }
    await sellTops(player, npc as Npc);
};

/** The objects of each kind of obstacle, start, end and between (Jagex's names, agility_pyramid_…_start_hotspot and …_end_hotspot). */
export const PARTS: Record<Kind, { option: string; objects: number[] }> = {
    lowWall: { option: 'climb-over', objects: [10865] },
    ledge: { option: 'cross', objects: [10860, 10886, 10887, 10888, 10889] },
    plank: { option: 'cross', objects: [10867, 10868] },
    gapCross: { option: 'cross', objects: [10861, 10862, 10863, 10864, 10882, 10883, 10884, 10885] },
    gapJump: { option: 'jump', objects: [10859] },
};

const hook = (objectIds: string | string[], options: string, handler: (action: ObjectInteractionAction) => unknown) => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    arriveDelay: false,
    handler,
});

export default {
    pluginId: 'rs:agility_pyramid',
    hooks: [
        hook(['rs:object/16535', 'rs:object/16536'], 'climb', climbingRocks),
        ...Object.entries(PARTS).map(([kind, { option, objects }]) =>
            hook(
                objects.map(id => `rs:object/${id}`),
                option,
                obstacle(kind as Kind),
            ),
        ),
        hook(['rs:object/10857'], 'climb-up', stepsUp),
        hook(['rs:object/10858'], 'climb-down', stepsDown),
        hook(['rs:object/10851'], 'climb', topRocks),
        hook(['rs:object/10855', 'rs:object/10856'], 'enter', doorway),
        {
            type: 'area_enter',
            areas: stoneBlocks.map(({ trigger }) => ({ x: trigger.x, y: trigger.y, w: 1, h: 1, level: trigger.level })),
            handler: stoneBlock,
        },
        { type: 'npc_init', npcs: ['rs:pyramid_block', 'rs:pyramid_block:3125'], handler: ({ npc }: { npc: Npc }) => void slide(npc) },
        {
            type: 'npc_interaction',
            npcs: 'rs:simon_templeton',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToSimon,
        },
        { type: 'item_on_npc', npcs: 'rs:simon_templeton', itemIds: PYRAMID_TOP, walkTo: true, handler: topOnSimon },
    ],
};
