import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { CLIMBING, Glide, LOG_BALANCE, Sound, onObstacle, pDelay, tick, walkOver } from './obstacles';

/**
 * The agility shortcuts of 2005 and 2006 that OSRS was recorded using (rune-js-research, research/MOVEMENT.md, the
 * timelines in research/captures/agility_uses.txt), on the 435 cache's ids at the tiles where the 2006 map has them.
 * Levels and XP are the OSRS wiki's 'Shortcuts'. A shortcut is used either way; where only one way was recorded the
 * other mirrors it.
 */

/** Animations and sounds as recorded (the 435 cache's numbers). */
const Seq = {
    FENCE_JUMP: 1995,
    PIPE: 749,
    CLIMB_ROCKS: 1148,
    STONE_LEAP: 769,
    SPOT_JUMP: 741,
    CLIMB_UP: 828,
    CLIMB_DOWN: 827,
    CREVICE_ENTER: 2594,
    CREVICE_WALK: 2590,
    CREVICE_LEAVE: 2595,
};
/** A straight wall's object type. */
const WALL = 0;
const ShortcutSound = { JUMP_BLADES: 2464, JUMP: 2461, SQUEEZE_OUT: 2490 };

const directionOf = (dx: number, dy: number): 0 | 1 | 2 | 3 =>
    (dy > 0 ? Glide.NORTH : dy < 0 ? Glide.SOUTH : dx > 0 ? Glide.EAST : Glide.WEST) as 0 | 1 | 2 | 3;
const towards = (from: Position, to: Position): [number, number] => [Math.sign(to.x - from.x), Math.sign(to.y - from.y)];
const level = (player: Player, needed: number): boolean => {
    if (player.skills.getLevel('agility') >= needed) {
        return true;
    }
    player.sendMessage(`You need an Agility level of ${needed} to use this shortcut.`);
    return false;
};

/** Edges a wall closes, by its orientation (west, north, east, south). */
const EDGES: [number, number][] = [
    [-1, 0],
    [0, 1],
    [1, 0],
    [0, -1],
];

/**
 * Which way a jump goes: over a fence (a wall on one edge of its tile), out across that edge from the fence's tile or in
 * across it from the other side; over anything else, on from where the player stands.
 */
const jumpWay = (player: Player, object: { type: number; orientation: number }, position: Position): [number, number] => {
    if (object.type !== WALL) {
        return towards(player.position, position);
    }
    const [ex, ey] = EDGES[object.orientation & 3];
    return player.position.equals(position) ? [ex, ey] : [-ex, -ey];
};

/** A fence or the Fremennik dungeon's strange floor: jumped two tiles over, three ticks on (1995, jump_blades). */
const jumpOver =
    (needed: number, xp: number) =>
    ({ player, object, position }: ObjectInteractionAction) => {
        if (!level(player, needed)) {
            return;
        }
        return onObstacle(player, async () => {
            const [dx, dy] = jumpWay(player, object, position);
            await pDelay(2);
            player.playAnimation(Seq.FENCE_JUMP);
            player.playSound(ShortcutSound.JUMP_BLADES);
            const { x, y, level: z } = player.position;
            player.exactMove(new Position(x + 2 * dx, y + 2 * dy, z), 50, directionOf(dx, dy), false, 8);
            await pDelay(1);
            player.skills.addExp('agility', xp);
        });
    };

/** The dungeon pipes (Edgeville 51, Taverley 70): through in two squeezes of three tiles each, ten XP at the end. */
const pipe =
    (needed: number) =>
    ({ player, position }: ObjectInteractionAction) => {
        if (!level(player, needed)) {
            return;
        }
        return onObstacle(player, async () => {
            const [dx, dy] = towards(player.position, position);
            const direction = directionOf(dx, dy);
            await tick();
            for (let squeeze = 0; squeeze < 2; squeeze++) {
                const { x, y, level: z } = player.position;
                player.playAnimation({ id: Seq.PIPE, delay: squeeze === 0 ? 30 : 0 });
                player.exactMove(new Position(x + 3 * dx, y + 3 * dy, z), 126, direction, false, 30);
                await pDelay(3);
                player.playSound(Sound.SQUEEZE_IN);
                if (squeeze === 0) {
                    await tick();
                }
            }
            player.skills.addExp('agility', 10);
        });
    };

/** The Gnome Stronghold's rocks (37): a scramble up onto the ledge and a climb of four tiles, or the same down. */
const gnomeRocks = ({ player, position }: ObjectInteractionAction) => {
    if (!level(player, 37)) {
        return;
    }
    const up = position.y < 3518;
    return onObstacle(player, async () => {
        await pDelay(2);
        const way = up ? 1 : -1;
        const { x, y, level: z } = player.position;
        player.playAnimation(Seq.CLIMB_ROCKS);
        player.playSound(Sound.CLIMBING_LOOP, 2);
        player.exactMove(new Position(x + way, y + way, z), 60, directionOf(0, way), false, 20);
        await pDelay(3);
        await walkOver(player, way, way);
        await pDelay(1);
        const here = player.position;
        player.playAnimation(Seq.CLIMB_ROCKS);
        player.playSound(Sound.CLIMBING_LOOP, 5);
        player.exactMove(new Position(here.x, here.y + 4 * way, z), 120, directionOf(0, way));
    });
};

/** Trollheim's easy scramble (41): three tiles across the rocks in one climb, done four ticks later. */
const trollheimRocks = ({ player, position }: ObjectInteractionAction) => {
    if (!level(player, 41)) {
        return;
    }
    return onObstacle(player, async () => {
        const way = player.position.x > position.x ? -1 : 1;
        const { x, y, level: z } = player.position;
        player.playAnimation({ id: Seq.CLIMB_ROCKS, delay: 10 });
        player.playSound(Sound.CLIMBING_LOOP, 4);
        player.exactMove(new Position(x + 3 * way, y, z), 120, directionOf(way, 0));
        await pDelay(3);
    });
};

/** The Lumbridge Swamp Caves' stepping stones (1): a mighty leap of two tiles, three XP. */
const swampStone = ({ player, position }: ObjectInteractionAction) =>
    onObstacle(player, async () => {
        const [dx, dy] = towards(player.position, position);
        player.sendMessage('You leap across with a mighty leap!');
        player.playAnimation({ id: Seq.STONE_LEAP, delay: 30 });
        player.playSound(ShortcutSound.JUMP, 1, 35);
        const { x, y, level: z } = player.position;
        player.exactMove(new Position(x + 2 * dx, y + 2 * dy, z), 70, directionOf(dx, dy), false, 58);
        await tick();
        player.skills.addExp('agility', 3);
    });

/** Brimhaven dungeon's stepping stones (12): five jumps a tick each along the stones, 7.5 XP the tick after. */
const BRIMHAVEN_STONES = [
    [2649, 9561],
    [2648, 9560],
    [2647, 9559],
    [2647, 9558],
    [2647, 9557],
];
const brimhavenStones = ({ player }: ObjectInteractionAction) => {
    if (!level(player, 12)) {
        return;
    }
    // From the north end down the recorded path, or back up it from the south
    const south = player.position.y > 9559;
    const path = south
        ? BRIMHAVEN_STONES
        : [...BRIMHAVEN_STONES]
              .reverse()
              .slice(1)
              .concat([[2649, 9562]]);
    return onObstacle(player, async () => {
        await pDelay(1);
        player.sendMessage('You carefully start crossing the stepping stones...');
        for (const [x, y] of path) {
            const [dx, dy] = towards(player.position, new Position(x, y, 0));
            player.playAnimation(Seq.SPOT_JUMP);
            player.playSound(ShortcutSound.JUMP);
            player.exactMove(new Position(x, y, player.position.level), 30, directionOf(dx, dy), false, 15);
            await tick();
        }
        player.sendMessage('...You safely cross to the other side.');
        player.skills.addExp('agility', 7.5);
    });
};

/** East Ardougne's log (33): two tiles a tick in the log-balance gait, four XP three ticks after. */
const ardougneLog = ({ player, position }: ObjectInteractionAction) => {
    if (!level(player, 33)) {
        return;
    }
    return onObstacle(player, async () => {
        const way = player.position.x < position.x ? 1 : -1;
        await pDelay(1);
        player.sendMessage('You attempt to walk across the slippery log.');
        player.overrideStance(LOG_BALANCE);
        player.playSound(Sound.LOG_BALANCE, 2);
        await walkOver(player, 4 * way, 0, 'run');
        player.sendMessage('You make it across the log without any problems.');
        player.overrideStance(null);
        await pDelay(2);
        player.skills.addExp('agility', 4);
    });
};

/** The Slayer Tower's spiked chains, the medium one (61) by the entrance and the advanced (71) above: up or down a
 * floor the tick after reaching for them. */
const chain =
    (up: boolean) =>
    ({ player, position }: ObjectInteractionAction) => {
        if (!level(player, position.x === 3447 ? 71 : 61)) {
            return;
        }
        return onObstacle(player, async () => {
            player.playAnimation(up ? Seq.CLIMB_UP : Seq.CLIMB_DOWN);
            await tick();
            const { x, y, level: z } = player.position;
            player.teleport(new Position(x, y, z + (up ? 1 : -1)));
        });
    };

/** The Fremennik Slayer Dungeon's crevice (61): in, four tiles through, out the far side. */
const crevice = ({ player, position }: ObjectInteractionAction) => {
    if (!level(player, 61)) {
        return;
    }
    return onObstacle(player, async () => {
        const [dx, dy] = towards(player.position, position);
        const direction = directionOf(dx, dy);
        const step = (tiles: number) => new Position(player.position.x + tiles * dx, player.position.y + tiles * dy, player.position.level);
        player.playAnimation(Seq.CREVICE_ENTER);
        player.playSound(Sound.SQUEEZE_IN);
        player.exactMove(step(1), 30, direction);
        await tick();
        player.playAnimation(Seq.CREVICE_WALK);
        player.exactMove(step(4), 30, direction);
        await tick();
        player.playAnimation(Seq.CREVICE_LEAVE);
        player.playSound(ShortcutSound.SQUEEZE_OUT);
        player.exactMove(step(1), 30, direction);
        player.sendMessage('You climb your way through the narrow crevice.');
    });
};

/** Cairn Isle's rock slide (15): four tiles in the climbing gait. */
const rockSlide = ({ player }: ObjectInteractionAction) => {
    if (!level(player, 15)) {
        return;
    }
    return onObstacle(player, async () => {
        const way = player.position.x > 2792 ? -1 : 1;
        player.overrideStance(CLIMBING);
        await walkOver(player, 4 * way, 0);
        player.overrideStance(null);
    });
};

const hook = (objectIds: string[], options: string, handler: (action: ObjectInteractionAction) => unknown) => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    arriveDelay: false,
    handler,
});

export default {
    pluginId: 'rs:agility_shortcuts_2005',
    hooks: [
        hook(['rs:object/9300'], 'jump-over', jumpOver(13, 0)),
        hook(['rs:object/12776'], 'jump-over', jumpOver(25, 0)),
        hook(['rs:object/9326'], 'jump-over', jumpOver(43, 5)),
        hook(['rs:object/9295'], 'squeeze-through', pipe(51)),
        hook(['rs:object/9293'], 'squeeze-through', pipe(70)),
        hook(['rs:object/9316', 'rs:object/9317'], 'climb', gnomeRocks),
        hook(['rs:object/9303'], 'climb', trollheimRocks),
        hook(['rs:object/5948', 'rs:object/5949'], 'jump-across', swampStone),
        hook(['rs:object/5110'], 'jump-from', brimhavenStones),
        hook(['rs:object/9328', 'rs:object/9329', 'rs:object/9330'], 'walk-across', ardougneLog),
        hook(['rs:object/9319'], 'climb-up', chain(true)),
        hook(['rs:object/9320'], 'climb-down', chain(false)),
        hook(['rs:object/9321'], 'squeeze-through', crevice),
        hook(['rs:object/2231'], 'climb', rockSlide),
    ],
};
