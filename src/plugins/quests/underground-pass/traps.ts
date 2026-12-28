import type { AreaEnterAction } from '@engine/action/pipe/area-enter.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { isDying } from '@plugins/combat/core/combat-state';
import { hurt, onObstacle, pDelay, walkOver, walkOverTo } from '@plugins/skills/agility/obstacles';
import type { LandscapeObject } from '@runejs/filestore';
import { animatesObject, shareOf } from './stages';

/** The holes that spears come out of and the flat rocks under the stalagmites: upass_obstacles.rs2. Neither lies in wait for a script that carries one over. */

const HOLES = { id: 3234, spears: 459, hurts: 10 };
/** Each two tiles long, from the south. */
const HOLES_AT = [
    [2430, 9675],
    [2432, 9675],
    [2435, 9675],
    [2440, 9677],
    [2443, 9677],
] as const;

export const FLAT_ROCK = 3230;
const STALAGMITES = { id: 3232, spring: 462, reset: 463, hurts: 8 };
const FLAT_ROCKS_AT = [
    [2393, 9676],
    [2396, 9677],
    [2401, 9675],
    [2404, 9675],
    [2406, 9719],
    [2406, 9725],
    [2408, 9674],
    [2416, 9689],
    [2418, 9681],
    [2418, 9685],
] as const;

export const TRAPS: Area[] = [
    ...HOLES_AT.map(([x, y]) => ({ x, y, w: 1, h: 2, level: 0 })),
    ...FLAT_ROCKS_AT.map(([x, y]) => ({ x, y, w: 1, h: 1, level: 0 })),
];

/** Flat rocks with a plank over them, by tile. */
const planked = new Set<string>();
const tileKey = (player: Player, { x, y }: { x: number; y: number }): string => `${player.instance.instanceId}:${x},${y}`;

const cries = (player: Player, damage: number): void => {
    player.overhead('Ouch!');
    hurt(player, damage);
};

const springs = async (player: Player, trap: Area): Promise<void> => {
    if (trap.h === 2) {
        animatesObject(player, HOLES.spears, HOLES.id, trap.x, trap.y);
        cries(player, shareOf(player, HOLES.hurts) + 1);
        return;
    }
    // The rocks beside it, to the west or to the south
    const [x, y] = FLAT_ROCKS_AT.find(([x, y]) => x === trap.x && y === trap.y)!;
    const moves = (animation: number): void => {
        animatesObject(player, animation, STALAGMITES.id, x - 1, y);
        animatesObject(player, animation, STALAGMITES.id, x, y - 1);
    };
    moves(STALAGMITES.spring);
    cries(player, Math.floor((player.skills.hitpoints.levelForExp * STALAGMITES.hurts) / 100) + 1);
    await activeWorld.ticks(2);
    moves(STALAGMITES.reset);
};

/** Every tick one stands there when it is over, so whoever runs across one may not be caught. Old School's guide says it was so "once". */
export const standsOnTrap = async ({ player, area }: AreaEnterAction): Promise<void> => {
    while (player.inWorld && !isDying(player) && areaContains(area, player.position)) {
        if (!player.lock.has('cutscene') && !planked.has(tileKey(player, area))) {
            void springs(player, area);
        }
        await activeWorld.ticks(1);
    }
};

const GIVES_IT_A_GO = `Yes, I'll give it a go.`;
const LEAVES_IT = `No thanks, I'll leave it alone.`;
/** What the box says, and whether they want to try their hand at it. */
export const wantsToDisarm = async (player: Player, line: string): Promise<boolean> => {
    let tries = false;
    const heard = await dialogue(
        [player],
        [
            text => line,
            options =>
                titled(`Do you want to try and disarm it?`, [
                    GIVES_IT_A_GO,
                    [
                        execute(() => {
                            tries = true;
                        }),
                    ],
                    LEAVES_IT,
                    [],
                ]),
        ],
    );
    return heard && tries;
};

const PICKS = 881;
/** UNVERIFIED (CB-122): Lost City's own "check these numbers". */
const DISARMS = [110, 320] as const;
/** Two ticks at it; whether it holds still. */
export const disarms = async (player: Player): Promise<boolean> => {
    player.sendMessage('You try to disarm the trap...');
    player.playAnimation(PICKS);
    player.playSound('rs:sound/lockeddoor');
    await pDelay(1);
    return statRandom(player.skills.getLevel('thieving'), ...DISARMS);
};

export const searchesHoles = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (!(await wantsToDisarm(player, `The markings appear to be holes in the wall... It's a trap!`))) {
        return;
    }
    await onObstacle(player, async () => {
        if (!(await disarms(player))) {
            player.sendMessage('...and fail, activating the trap!');
            player.instance.animateGameObject(object, HOLES.spears);
            cries(player, shareOf(player, HOLES.hurts) + 1);
            return;
        }
        player.sendMessage('...and succeed, you quickly walk past.');
        await walkOver(player, player.position.x > object.x ? -2 : 2, 0);
    });
};

export const searchesFlatRock = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await dialogue(
        [player],
        [
            text =>
                `The rock appears to move slightly as you touch it...\nIt's a trap!\nYou don't see any way to disarm it,\nmaybe you can find a way to cross over it...`,
        ],
    );
};

const PLANK = 3231;
const FLOOR_OBJECT = 22;
const PLANK_LIES = standsFor(5);
const BENDS_DOWN = 827;
export const laysPlank = ({ player, object }: ItemOnObjectAction): Promise<void> =>
    onObstacle(player, async () => {
        const { x, y, level } = player.position;
        player.sendMessage('You place the plank across the flat rock...');
        player.playAnimation(BENDS_DOWN);
        player.playSound('rs:sound/put_down');
        await pDelay(1);
        player.sendMessage('...and quickly walk over.');
        const isAlongY = y !== object.y;
        const [dx, dy] = isAlongY ? [0, Math.sign(object.y - y)] : [Math.sign(object.x - x), 0];
        void coversRock(player, object, isAlongY ? 0 : 1);
        await walkOverTo(player, new Position(object.x + dx, object.y + dy, level));
    });

const coversRock = async (player: Player, rock: LandscapeObject, orientation: number): Promise<void> => {
    const key = tileKey(player, rock);
    const plank = { ...rock, objectId: PLANK, type: FLOOR_OBJECT, orientation } as LandscapeObject;
    const { instance } = player;
    planked.add(key);
    instance.hideGameObject(rock);
    instance.spawnGameObject(plank);
    await activeWorld.ticks(PLANK_LIES);
    instance.despawnGameObject(plank);
    instance.showGameObject(rock);
    planked.delete(key);
};
