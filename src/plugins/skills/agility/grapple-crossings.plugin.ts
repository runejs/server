import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { tabIndex } from '@engine/interface/interface-state';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import type { LandscapeObject } from '@runejs/filestore';
import { showTabs } from '../../travel/ship';
import { GRAPPLING_SOUND, type GrappleLevels, mayGrapple, untieGrapple } from './grapple-gear';
import { Glide, onObstacle, tick } from './obstacles';

/**
 * The grapples over water and up Catherby's cliff, tick for tick as OSRS recorded them before its 2026 rework: the
 * broken raft on the River Lum (r230 #347), the water obelisk's island (#358), Catherby's rocks (#357) and Karamja's
 * volcano (r227 #1858). Levels from Jagex's Knowledge Base, 21 Oct 2006 (needs-source NS-49); no XP for any.
 *
 * Catherby's cliff also asked for Fishing Contest, a quest this server does not have yet; it is not checked.
 */

type Tile = readonly [x: number, y: number];

// UNVERIFIED (MT-64), heard in no recording and on no film: crossbow_grapple_splash by Jagex's name for the sound alone.
const Sound = { SPLASH: 2929, CLIMBING: 2454 } as const;
const Seq = { FIRE: 4230, FIRE_UP_CLIFF: 4460 } as const;
/** watersplash. */
const SPLASH = 68;
const CLIMBING = scriptedStance(738, 737);

/** The tabs a grapple leaves open. */
const TABS_LEFT_OPEN: ReadonlySet<number> = new Set([tabIndex.friends, tabIndex.ignores, tabIndex.logout, tabIndex.music]);

/** Ropes and roped trees are taken down this long after they went up. */
const ROPE_TICKS = 14;

const GROUND_DECORATION = 22;
const SCENERY = 10;

interface Rigging {
    /** A tree, rock or cliff that shows the rope tied to it. */
    tied: { at: Tile; from: number; to: number; orientation: number }[];
    rope: { id: number; orientation: number; tiles: Tile[] };
}

interface Swim {
    /** Where the glide starts, not always where the player stands. */
    from: Tile;
    to: Tile;
    seq: number;
    /** Client cycles the glide takes. */
    cycles: number;
    direction: 0 | 1 | 2 | 3;
    splash: Tile;
}

/** What happens on one tick of a crossing. */
interface Beat {
    /** Ticks after the first shot. */
    at: number;
    fire?: true;
    message?: string;
    step?: Tile;
    rig?: Rigging;
    swim?: Swim;
    /** On the rope up a cliff, or off it. */
    climbing?: boolean;
    /** The rope is untied. */
    untie?: true;
    tabsBack?: true;
}

interface Crossing {
    /** Where the grapple is fired from. */
    stand: Tile;
    /** Ticks from reaching the stand tile to the first shot. */
    aim: number;
    /** Ticks from reaching it to the tabs being put away; from the click, before the walk there, without. */
    tabsAwayAt?: number;
    beats: Beat[];
}

interface Shortcut {
    objects: number[];
    needs: GrappleLevels;
    refusal: string;
    /** The crossing for a player at this tile, or null where the grapple cannot be used from. */
    crossingFrom: (at: Position) => Crossing | null;
}

const column = (x: number, from: number, to: number): Tile[] => Array.from({ length: to - from + 1 }, (_, i) => [x, from + i] as const);
const row = (y: number, from: number, to: number): Tile[] => Array.from({ length: to - from + 1 }, (_, i) => [from + i, y] as const);

const ROPE = 17034;
const westBank = (to: number): Rigging => ({
    tied: [{ at: [3244, 3179], from: 17039, to, orientation: 0 }],
    rope: { id: ROPE, orientation: 0, tiles: row(3179, 3246, 3251) },
});
const eastBank = (to: number): Rigging => ({
    tied: [{ at: [3260, 3178], from: 17036, to, orientation: 2 }],
    rope: { id: ROPE, orientation: 0, tiles: row(3179, 3254, 3259) },
});

const RAFT_EAST: Crossing = {
    stand: [3246, 3179],
    aim: 2,
    tabsAwayAt: 2,
    beats: [
        { at: 0, fire: true },
        { at: 3, message: 'You successfully grapple the raft and tie the rope to a tree.', step: [3247, 3179], rig: westBank(17040) },
        { at: 4, swim: { from: [3248, 3179], to: [3252, 3180], seq: 4466, cycles: 120, direction: Glide.EAST, splash: [3249, 3179] } },
        { at: 5, step: [3253, 3180] },
        { at: 6, step: [3253, 3179] },
        { at: 10, fire: true },
        { at: 13, message: 'You successfully grapple the tree on the opposite bank.', rig: eastBank(17038) },
        { at: 14, swim: { from: [3253, 3179], to: [3258, 3179], seq: 4467, cycles: 160, direction: Glide.EAST, splash: [3254, 3179] } },
        { at: 15, step: [3259, 3179], untie: true },
        { at: 18, tabsBack: true },
    ],
};

const RAFT_WEST: Crossing = {
    stand: [3259, 3179],
    aim: 6,
    tabsAwayAt: 2,
    beats: [
        { at: 0, fire: true },
        { at: 3, message: 'You successfully grapple the raft and tie the rope to a tree.', step: [3258, 3179], rig: eastBank(17037) },
        { at: 5, swim: { from: [3258, 3179], to: [3253, 3179], seq: 4467, cycles: 160, direction: Glide.WEST, splash: [3257, 3179] } },
        { at: 6, step: [3253, 3180] },
        { at: 7, step: [3252, 3180] },
        { at: 9, fire: true },
        {
            at: 12,
            message: 'You successfully grapple the tree.',
            rig: westBank(17041),
            swim: { from: [3252, 3180], to: [3248, 3179], seq: 4466, cycles: 120, direction: Glide.WEST, splash: [3251, 3179] },
        },
        { at: 13, step: [3247, 3179] },
        { at: 14, step: [3246, 3179], untie: true },
        { at: 16, tabsBack: true },
    ],
};

const OBELISK: Crossing = {
    stand: [2841, 3425],
    aim: 6,
    beats: [
        { at: 0, fire: true },
        {
            at: 3,
            rig: {
                tied: [
                    { at: [2841, 3426], from: 17064, to: 17065, orientation: 1 },
                    { at: [2841, 3434], from: 17062, to: 17063, orientation: 1 },
                ],
                rope: { id: ROPE, orientation: 1, tiles: column(2841, 3427, 3433) },
            },
        },
        { at: 7, swim: { from: [2841, 3427], to: [2841, 3432], seq: 4468, cycles: 160, direction: Glide.NORTH, splash: [2841, 3428] } },
        { at: 8, step: [2841, 3433], untie: true },
        { at: 11, tabsBack: true },
    ],
};

const CATHERBY: Crossing = {
    stand: [2866, 3429],
    aim: 3,
    beats: [
        { at: 0, fire: true },
        {
            at: 3,
            climbing: true,
            rig: {
                tied: [{ at: [2869, 3429], from: 17042, to: 17043, orientation: 0 }],
                rope: { id: 17067, orientation: 0, tiles: row(3429, 2867, 2869) },
            },
        },
        { at: 5, step: [2867, 3429] },
        { at: 7, step: [2868, 3429] },
        { at: 9, step: [2869, 3430], climbing: false, untie: true },
        { at: 11, tabsBack: true },
    ],
};

/** The volcano's ropes: between the island's tree and the north shore's, or the south shore's. */
const northShore = (island: number, shore: number): Rigging => ({
    tied: [
        { at: [2873, 3134], from: 17074, to: island, orientation: 3 },
        { at: [2874, 3144], from: 17056, to: shore, orientation: 1 },
    ],
    rope: { id: ROPE, orientation: 1, tiles: column(2874, 3136, 3143) },
});
const southShore = (island: number, shore: number): Rigging => ({
    tied: [
        { at: [2873, 3134], from: 17074, to: island, orientation: 3 },
        { at: [2873, 3125], from: 17059, to: shore, orientation: 3 },
    ],
    rope: { id: ROPE, orientation: 1, tiles: column(2874, 3126, 3134) },
});

const VOLCANO_SOUTH: Crossing = {
    stand: [2874, 3142],
    aim: 1,
    tabsAwayAt: 1,
    beats: [
        { at: 0, fire: true },
        {
            at: 3,
            message: 'You successfully grapple the tree on the island.',
            rig: northShore(17076, 17057),
            swim: { from: [2874, 3142], to: [2874, 3136], seq: 4464, cycles: 200, direction: Glide.SOUTH, splash: [2874, 3141] },
        },
        { at: 4, step: [2875, 3136] },
        { at: 5, step: [2875, 3135] },
        { at: 10, step: [2875, 3134] },
        { at: 11, step: [2875, 3133] },
        { at: 12, step: [2874, 3133] },
        { at: 17, fire: true },
        {
            at: 20,
            message: 'You successfully grapple the tree on the opposite shore.',
            rig: southShore(17075, 17061),
            swim: { from: [2874, 3133], to: [2874, 3127], seq: 4465, cycles: 200, direction: Glide.SOUTH, splash: [2874, 3132] },
            untie: true,
        },
        { at: 23, tabsBack: true },
    ],
};

const VOLCANO_NORTH: Crossing = {
    stand: [2874, 3127],
    aim: 1,
    tabsAwayAt: 1,
    beats: [
        { at: 0, fire: true },
        {
            at: 3,
            message: 'You successfully grapple the tree on the island.',
            rig: southShore(17076, 17060),
            swim: { from: [2874, 3127], to: [2874, 3133], seq: 4465, cycles: 200, direction: Glide.NORTH, splash: [2874, 3128] },
        },
        { at: 4, step: [2875, 3133] },
        { at: 5, step: [2875, 3134] },
        { at: 6, step: [2875, 3135] },
        { at: 11, step: [2875, 3136] },
        { at: 12, step: [2874, 3136] },
        { at: 15, fire: true },
        {
            at: 18,
            // The recording says "island" on this leg too
            message: 'You successfully grapple the tree on the island.',
            rig: northShore(17075, 17058),
            swim: { from: [2874, 3136], to: [2874, 3142], seq: 4464, cycles: 200, direction: Glide.NORTH, splash: [2874, 3137] },
            untie: true,
        },
        { at: 20, tabsBack: true },
    ],
};

const SHORTCUTS: Shortcut[] = [
    {
        objects: [17068],
        needs: { agility: 8, ranged: 37, strength: 19 },
        refusal: "I can't do that from here, get closer.",
        // Recorded: refused from x 3245, taken from 3246 on the west bank and 3259 on the east
        crossingFrom: ({ x }) => (x < 3246 || x > 3259 ? null : x < 3252 ? RAFT_EAST : RAFT_WEST),
    },
    {
        objects: [17062],
        needs: { agility: 36, ranged: 39, strength: 22 },
        refusal: "I can't do that from here.",
        crossingFrom: () => OBELISK,
    },
    {
        objects: [17042, 17043],
        needs: { agility: 32, ranged: 35, strength: 35 },
        refusal: "You can't do that from here.",
        crossingFrom: () => CATHERBY,
    },
    {
        objects: [17074, 17075, 17076, 17077],
        needs: { agility: 53, ranged: 42, strength: 21 },
        refusal: "You can't do that from here.",
        crossingFrom: ({ y }) => (y > 3134 ? VOLCANO_SOUTH : VOLCANO_NORTH),
    },
];

/** What takes down the ropes now up, by the instance and tile they are tied at. */
const rigged = new WeakMap<WorldInstance, Map<string, () => void>>();

/** Puts up a grapple's rope for {@link ROPE_TICKS}, taking down first any left at the same place. */
const rig = (instance: WorldInstance, { tied, rope }: Rigging): void => {
    const up = rigged.get(instance) ?? new Map<string, () => void>();
    rigged.set(instance, up);
    const places = tied.map(({ at }) => at.join());
    places.forEach(place => up.get(place)?.());

    const object = (objectId: number, [x, y]: Tile, type: number, orientation: number): LandscapeObject => ({
        objectId,
        x,
        y,
        level: 0,
        type,
        orientation,
    });
    const ties = tied.map(({ at, from, to, orientation }) => ({
        bare: object(from, at, SCENERY, orientation),
        roped: object(to, at, SCENERY, orientation),
    }));
    const ropes = rope.tiles.map(at => object(rope.id, at, GROUND_DECORATION, rope.orientation));
    ties.forEach(({ bare, roped }) => {
        instance.hideGameObject(bare);
        instance.spawnGameObject(roped);
    });
    ropes.forEach(piece => instance.spawnGameObject(piece));

    const takeDown = () => {
        if (up.get(places[0]) !== takeDown) {
            return;
        }
        places.forEach(place => up.delete(place));
        ropes.forEach(piece => instance.despawnGameObject(piece));
        ties.forEach(({ bare, roped }) => {
            // In this order: they share a tile, and the client takes away whatever stands there
            instance.despawnGameObject(roped);
            instance.showGameObject(bare);
        });
    };
    places.forEach(place => up.set(place, takeDown));
    void activeWorld.ticks(ROPE_TICKS).then(takeDown);
};

/** One forced step, over water and rope as over ground. */
const stepTo = (player: Player, [x, y]: Tile): void => {
    const queue = player.walkingQueue;
    queue.clear();
    queue.valid = true;
    queue.speed = 'walk';
    queue.forced = true;
    queue.add(x, y);
};

const act = (player: Player, beat: Beat, cliff: boolean): void => {
    const on = ([x, y]: Tile) => new Position(x, y, 0);
    if (beat.message) {
        player.sendMessage(beat.message);
    }
    if (beat.fire) {
        player.playAnimation(cliff ? Seq.FIRE_UP_CLIFF : Seq.FIRE);
        player.playSound(GRAPPLING_SOUND, 1, cliff ? 55 : 0);
    }
    if (beat.rig) {
        rig(player.instance, beat.rig);
    }
    if (beat.climbing !== undefined) {
        player.overrideStance(beat.climbing ? CLIMBING : null);
        if (beat.climbing) {
            player.playSound(Sound.CLIMBING, 7, 55);
        }
    }
    if (beat.step) {
        stepTo(player, beat.step);
    }
    if (beat.swim) {
        const { from, to, seq, cycles, direction, splash } = beat.swim;
        player.playAnimation(seq);
        player.exactMove(on(to), cycles, direction, false, 0, on(from));
        player.instance.playGraphic(on(splash), SPLASH, 0, 6);
        player.playSound(Sound.SPLASH, 1, 3);
    }
    if (beat.untie) {
        untieGrapple(player);
    }
    if (beat.tabsBack) {
        showTabs(player, true, TABS_LEFT_OPEN);
    }
};

/** Walks to the tile, never running; whether the player got there. */
const walkToStand = async (player: Player, stand: Position): Promise<boolean> => {
    const queue = player.walkingQueue;
    player.pathfinding.walkTo(stand, {});
    queue.speed = 'walk';
    while (!player.position.equals(stand) && queue.moving()) {
        await tick();
    }
    queue.speed = null;
    return player.position.equals(stand);
};

const cross =
    ({ needs, refusal, crossingFrom }: Shortcut) =>
    async ({ player }: ObjectInteractionAction): Promise<void> => {
        const crossing = crossingFrom(player.position);
        if (!crossing) {
            player.sendMessage(refusal);
            return;
        }
        if (!(await mayGrapple(player, needs))) {
            return;
        }
        await onObstacle(player, async () => {
            if (!(await walkToStand(player, new Position(crossing.stand[0], crossing.stand[1], 0)))) {
                player.sendMessage(refusal);
                return;
            }
            const { aim, beats } = crossing;
            const tabsAwayAt = crossing.tabsAwayAt ?? 0;
            await activeWorld.ticks(tabsAwayAt - 1);
            showTabs(player, false, TABS_LEFT_OPEN);
            await activeWorld.ticks(aim - Math.max(tabsAwayAt, 1));
            let now = 0;
            for (const beat of beats) {
                await activeWorld.ticks(beat.at - now);
                now = beat.at;
                act(player, beat, crossing === CATHERBY);
            }
            player.walkingQueue.clear();
            player.walkingQueue.speed = null;
        });
    };

export default {
    pluginId: 'rs:agility_grapple_crossings',
    hooks: SHORTCUTS.map(shortcut => ({
        type: 'object_interaction',
        objectIds: shortcut.objects.map(id => `rs:object/${id}`),
        options: 'grapple',
        walkTo: true,
        // From wherever it is clicked: the script says whether that will do, and walks to its stand tile itself
        approachRange: 64,
        arriveDelay: false,
        handler: cross(shortcut),
    })),
};
