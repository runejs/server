import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import type { WorldInstance } from '@engine/world/instances';
import type { Item } from '@engine/world/items/item';
import { Position } from '@engine/world/position';
import { statRandom } from '@engine/world/skill-util/stat-random';
import { showStage } from '@plugins/objects/staged-object';
import type { LandscapeObject } from '@runejs/filestore';
import { dosesIn, swapsAt, usesUp } from './doses';
import { MAKING_XP, PYRE_LOGS, type PyreLogs, SHADES, type Shade, type ShadeName } from './pyre-logs';
import { SACRED_OIL, Stage, TINDERBOX, reach, stageOf, updateVisit, visitOf } from './stages';

/** Cremating the shades, on the 24 pyres about Mort'ton: mortton_pyre.rs2, and OSRS 1846, t10217 to 10273. */
export const PYRE = 4093;
/** Where they stand, in the order in which the player's own variable counts them, from 1. */
const PYRES: [x: number, y: number][] = [
    [3462, 3282],
    [3462, 3294],
    [3464, 3270],
    [3465, 3279],
    [3465, 3283],
    [3465, 3291],
    [3465, 3295],
    [3466, 3282],
    [3466, 3294],
    [3467, 3267],
    [3467, 3271],
    [3468, 3270],
    [3473, 3268],
    [3476, 3265],
    [3476, 3269],
    [3477, 3268],
    [3497, 3268],
    [3500, 3265],
    [3500, 3269],
    [3501, 3268],
    [3504, 3275],
    [3507, 3272],
    [3507, 3276],
    [3508, 3275],
];
const placeOf = ({ x, y }: LandscapeObject): number => PYRES.findIndex(([atX, atY]) => atX === x && atY === y) + 1;

/** By the way a pyre is turned (west, north, east, south): the tile of its fire, and the stand beside it for what is left. */
const FIRE_AT = [
    [0, 1],
    [1, 0],
    [0, 1],
    [1, 0],
];
const STAND_AT = [
    [0, 3],
    [3, 0],
    [0, -1],
    [-1, 0],
];
const tileOf = ({ x, y, level, orientation }: LandscapeObject, offsets: number[][]): Position =>
    new Position(x + offsets[orientation & 3][0], y + offsets[orientation & 3][1], level);

const Seq = { puts: 832, lights: 733 };
const LIES_FOR = 49;
const TAKES = 3;
const FIRE = { id: 292, height: 0, delay: 30 };
const PUFF = { id: 188, height: 96, delay: 0 };
/** Ticks after the fire: the spirit comes, for so long, and the pyre is empty. */
const SPIRIT = { key: 'rs:shade_spirit', after: 2, staysFor: 9 };
const BURNT_AFTER = 6;
const SIGH = { sound: 'rs:sound/shade_sigh', heardWithin: 5 } as const;
const REWARD_LIES_FOR = 50;

/** The remains each player has on their pyre, and the shades that burn now. */
const laidOn = new WeakMap<Player, Shade>();
const burning = new WeakSet<Player>();

const waits = async (player: Player, ticks: number): Promise<boolean> => {
    try {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });
        return true;
    } catch {
        return false;
    }
};

/** Has the pyre show so for as long as things lie on it, after which it is nobody's again. */
const lies = (player: Player, pyre: LandscapeObject, objectId: number): void => {
    const until = activeWorld.currentTick + LIES_FOR;
    ends.set(player, until);
    void showStage(player.instance, pyre, objectId, LIES_FOR);
    void activeWorld.ticks(LIES_FOR).then(() => {
        if (ends.get(player) === until && !burning.has(player)) {
            letsGo(player);
        }
    });
};
const ends = new WeakMap<Player, number>();
const letsGo = (player: Player): void => {
    ends.delete(player);
    laidOn.delete(player);
    updateVisit(player, { pyre: 0 });
};

const nameOf = (itemKey: string): string => findItem(itemKey)!.name;

/** Sacred oil on logs, or the logs on it. */
export const makesPyreLogs =
    (kind: PyreLogs): itemOnItemActionHandler =>
    ({ player, usedItem, usedWithItem }) => {
        const oil = dosesIn(SACRED_OIL, usedItem.itemId) > 0 ? usedItem : usedWithItem;
        if (stageOf(player) < Stage.hasSacredOil) {
            player.sendMessage("This sacred oil doesn't seem fresh. You should make your own.");
            return;
        }
        const logs = nameOf(kind.logs);
        if (dosesIn(SACRED_OIL, oil.itemId) < kind.doses) {
            player.sendMessage(`${logs}: This needs ${kind.doses} doses of sacred oil.`);
            return;
        }
        const slot = player.inventory.findIndex(kind.logs);
        const oilsName = findItem(oil.itemId)!.name;
        if (slot === -1 || !usesUp(player, SACRED_OIL, oil.itemId, kind.doses)) {
            return;
        }
        swapsAt(player, slot, kind.pyreLogs);
        player.playSound('rs:sound/oil_pour');
        player.sendMessage(`You use the ${oilsName} on the ${logs} and get ${nameOf(kind.pyreLogs)}.`);
        player.skills.addExp('firemaking', MAKING_XP);
        reach(player, Stage.hasPyreLogs);
    };

const isPlainLogs = (item: Item): boolean => PYRE_LOGS.some(({ logs }) => gameId(logs) === item.itemId);

const laysLogs = (player: Player, pyre: LandscapeObject, kind: PyreLogs): void => {
    if (stageOf(player) < Stage.hasPyreLogs) {
        player.sendMessage("You can't do that until you have made your own funeral pyre logs.");
    } else if (burning.has(player)) {
        player.sendMessage('Your pyre is still burning!');
    } else if (player.skills.getLevel('firemaking') < kind.level) {
        player.sendMessage(`You need a Firemaking level of ${kind.level} to make a pyre from these logs.`);
    } else if (visitOf(player).pyre !== 0) {
        player.sendMessage('You have already started a funeral.');
    } else if (player.removeFirstItem(kind.pyreLogs) !== -1) {
        updateVisit(player, { pyre: placeOf(pyre) });
        player.playAnimation(Seq.puts);
        player.playSound('rs:sound/log_down');
        player.sendMessage('You put some logs on the pyre.');
        reach(player, Stage.logsOnPyre);
        lies(player, pyre, kind.laid);
    }
};

/** Anything on an empty pyre. */
export const usesOnPyre = async ({ player, object, item }: ItemOnObjectAction): Promise<void> => {
    const kind = PYRE_LOGS.find(({ pyreLogs }) => gameId(pyreLogs) === item.itemId);
    if (kind) {
        laysLogs(player, object, kind);
    } else if (isPlainLogs(item)) {
        const { itemId } = item;
        await dialogue([player], [item => [itemId, `These logs won't burn hot enough to cremate the dead. You need to make pyre logs.`]]);
    } else {
        player.sendMessage('You should add some pyre logs and some suitable remains');
        player.sendMessage('before you light the pyre.');
    }
};

const isOwn = (player: Player, pyre: LandscapeObject): boolean => {
    if (visitOf(player).pyre === placeOf(pyre)) {
        return true;
    }
    player.sendMessage('This funeral pyre is not yours.');
    return false;
};
const isBusy = (player: Player): boolean => {
    if (burning.has(player)) {
        player.sendMessage("You've already set fire to a funeral pyre.");
    }
    return burning.has(player);
};

export const laysRemains = ({ player, object, item }: ItemOnObjectAction): void => {
    const shade = Object.values(SHADES).find(({ remains }) => gameId(remains) === item.itemId);
    const kind = PYRE_LOGS.find(({ laid }) => laid === object.objectId);
    if (isBusy(player) || !shade || !kind) {
        return;
    }
    if (visitOf(player).pyre === 0) {
        player.sendMessage('You need to put wood on the pyre before adding the remains.');
        return;
    }
    if (!isOwn(player, object) || player.removeFirstItem(shade.remains) === -1) {
        return;
    }
    laidOn.set(player, shade);
    player.playAnimation(Seq.puts);
    player.playSound('rs:sound/pick');
    player.sendMessage('You place the shades remains on the logs.');
    lies(player, object, kind.ready);
};

/** What is left of one on the stand is a key to the catacombs' chests, of the first three trims more often than of the last two, or coins. */
const COMMON = ['red', 'brown', 'crimson'];
const RARE = ['black', 'purple'];
const common = (metal: string): string[] => COMMON.map(trim => `rs:${metal}_key_${trim}`);
const rare = (metal: string): string[] => RARE.map(trim => `rs:${metal}_key_${trim}`);

/**
 * UNVERIFIED (CQ-111 f): how often a key comes, of a thousand, and which: Lost City's, who took it from Old School; the coins it has from
 * RuneScape 3. The recording's one pyre gave a red bronze key. Jagex (article 2379) says only that "a shade key or coins will appear". A film of
 * somebody burning many would settle it.
 */
const ROLLS = 1000;
const LEAVES: Record<ShadeName, { keys: { of: number; from: string[] }[]; coins: [number, number] }> = {
    loar: { keys: [{ of: 790, from: common('bronze') }], coins: [400, 500] },
    phrin: {
        keys: [
            { of: 665, from: common('steel') },
            { of: 125, from: rare('bronze') },
        ],
        coins: [600, 700],
    },
    riyl: {
        keys: [
            { of: 665, from: common('black') },
            { of: 125, from: rare('steel') },
        ],
        coins: [700, 800],
    },
    asyn: {
        keys: [
            { of: 508, from: common('silver') },
            { of: 282, from: rare('black') },
        ],
        coins: [800, 900],
    },
    fiyr: { keys: [{ of: 790, from: [...rare('silver'), ...common('silver')] }], coins: [2200, 3200] },
};

export const leftBy = (name: ShadeName): Item => {
    const { keys, coins } = LEAVES[name];
    let roll = randomBetween(0, ROLLS - 1);
    for (const { of, from } of keys) {
        if (roll < of) {
            return { itemId: gameId(from[randomBetween(0, from.length - 1)]), amount: 1 };
        }
        roll -= of;
    }
    return { itemId: gameId('rs:coins'), amount: randomBetween(coins[0], coins[1]) };
};

const nameOfShade = (shade: Shade): ShadeName => (Object.keys(SHADES) as ShadeName[]).find(name => SHADES[name] === shade)!;

const burns = async (player: Player, instance: WorldInstance, pyre: LandscapeObject, shade: Shade): Promise<void> => {
    const fire = tileOf(pyre, FIRE_AT);
    const stand = tileOf(pyre, STAND_AT);
    await activeWorld.ticks(SPIRIT.after);
    activeWorld.playLocationSound(fire, instance.instanceId, SIGH.sound, 1, SIGH.heardWithin, SIGH.heardWithin);
    const spirit = await activeWorld.spawnNpc(SPIRIT.key, fire, 'NORTH', 0, instance, { respawn: false });
    spirit.face(stand, false, false, false);
    await activeWorld.ticks(BURNT_AFTER - SPIRIT.after);
    void showStage(instance, pyre, PYRE, 0);
    instance.playGraphic(stand, PUFF.id, PUFF.height, PUFF.delay);
    if (player.inWorld) {
        player.playSound('rs:sound/smokepuff');
    }
    instance.spawnWorldItem(leftBy(nameOfShade(shade)), stand, { owner: player, expires: REWARD_LIES_FOR });
    burning.delete(player);
    await activeWorld.ticks(SPIRIT.staysFor - (BURNT_AFTER - SPIRIT.after));
    spirit.despawn();
};

export const lightsPyre = async ({ player, object }: ObjectInteractionAction | ItemOnObjectAction): Promise<void> => {
    const kind = PYRE_LOGS.find(({ ready }) => ready === object.objectId);
    if (!kind || isBusy(player) || !isOwn(player, object)) {
        return;
    }
    if (!player.inventory.has(TINDERBOX)) {
        player.sendMessage("You'll need a tinderbox to light a funeral pyre.");
        return;
    }
    const { instance } = player;
    player.sendMessage('You attempt to light the funeral pyre.');
    do {
        player.playAnimation(Seq.lights);
        if (!(await waits(player, TAKES))) {
            return;
        }
    } while (!statRandom(player.skills.getLevel('firemaking'), kind.lights.low, kind.lights.high));
    player.playAnimation(null);
    const shade = laidOn.get(player);
    if (!shade || visitOf(player).pyre !== placeOf(object)) {
        // Fallen in while they were at it
        return;
    }
    letsGo(player);
    /**
     * UNVERIFIED (CQ-111 g): that remains on too poor a wood are lost with it, and this line: Lost City's own guess, by RuneScape 3's news of
     * 21 February 2012, that it "now gives an appropriate feedback message". A film of 2006 of it would settle it.
     */
    if (PYRE_LOGS.indexOf(kind) < shade.burnsFrom) {
        player.sendMessage('You failed to light the funeral pyre.');
        void showStage(instance, object, PYRE, 0);
        return;
    }
    burning.add(player);
    reach(player, Stage.litPyre);
    instance.playGraphic(tileOf(object, FIRE_AT), FIRE.id, FIRE.height, FIRE.delay);
    player.playSound('rs:sound/fire_lit');
    player.skills.addExp('firemaking', kind.xp);
    player.skills.addExp('prayer', shade.prayer);
    void burns(player, instance, object, shade);
};
