import type { AreaEnterActionHook } from '@engine/action/pipe/area-enter.action';
import { type EquipmentSlot, equipmentIndices } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { setHuntRule } from '@plugins/combat/core/hunt';
import { standDown, turnOn } from '@plugins/combat/core/turn-on';
import { onObstacle } from '@plugins/skills/agility/obstacles';
import { takeItems } from '@plugins/travel/fare';
import { isArmour } from '@plugins/world/desert-heat';
import { ANA_IN_BARREL, BARREL, CELL_KEY, METAL_KEY, Stage, holdsAna, isDone, losesAna, stageOf } from './stages';

/**
 * Those who watch over the Desert Mining Camp, and what becomes of whoever they lay hands on: mercenary.rs2, camp_guard.rs2 and quest_desertrescue.rs2's
 * desertcamp_guard_search, with the words and the order of shouts of the remake.
 */
export const GUARDS = [4993, 4994, 4995, 4996, 4997, 4998, 4999, 5000, 5001, 5002].map(id => `rs:guard:${id}`);
export const MERCENARIES = [4989, 4990, 4991, 4992].map(id => `rs:mercenary:${id}`);
/** The one of them who goes for anybody, whatever they wear (Old School's guide). */
const ROWDY = 'rs:guard:5002';

export const CAMP = { x: 3274, y: 3011, w: 33, h: 33 };
export const MINE = { x: 3264, y: 9408, w: 64, h: 64 };
export const isBelow = ({ y }: Position): boolean => y > 6400;
export const isInCamp = (at: Position): boolean => areaContains(CAMP, at) || areaContains(MINE, at);

const CELL = new Position(3285, 3034, 0);
const PRISON = new Position(3288, 9437, 0);

// --- What one has on ---

const SLAVES_CLOTHES = ['rs:slave_shirt', 'rs:slave_robe', 'rs:slave_boots'];
const wornAt = (player: Player, slot: EquipmentSlot): number | undefined => player.equipment.items[equipmentIndices[slot]]?.itemId;
const wears = (player: Player, key: string): boolean => player.equipment.has(gameId(key));
export const looksLikeSlave = (player: Player): boolean => SLAVES_CLOTHES.every(key => wears(player, key));
export const wearsAnyOfTheirs = (player: Player): boolean => SLAVES_CLOTHES.some(key => wears(player, key));

const PICKAXES = ['bronze', 'iron', 'steel', 'mithril', 'adamant', 'rune'].map(metal => gameId(`rs:${metal}_pickaxe`));
const ARMOURED: EquipmentSlot[] = ['head', 'torso', 'legs', 'off_hand', 'hands'];
/** What of the player's gives them away: a pickaxe does not, in a camp of miners (Lost City). */
const givesAway = (player: Player): string | undefined => {
    const weapon = wornAt(player, 'main_hand');
    const armed = weapon !== undefined && !PICKAXES.includes(weapon);
    const armoured = ARMOURED.some(slot => {
        const itemId = wornAt(player, slot);
        return itemId !== undefined && isArmour(slot, itemId);
    });
    return armed && armoured ? 'weapon and armour' : armed ? 'weapon' : armoured ? 'armour' : undefined;
};

/** The camp's men are after whoever comes armed, and after nobody any more once Ana is home; but for one. */
setHuntRule('the-tourist-trap', (npc, player) => {
    if (npc.key === ROWDY || !(GUARDS.includes(npc.key) || MERCENARIES.includes(npc.key))) {
        return true;
    }
    return !isDone(player) && givesAway(player) !== undefined;
});

// --- Who is there ---

export const nearest = (player: Player, keys: readonly string[], within: number): Npc | undefined =>
    activeWorld
        .findNearbyNpcs(player.position, within * 2 + 1, player.instance.instanceId)
        .filter(npc => keys.includes(npc.key) && npc.exists && !isDying(npc) && npc.position.level === player.position.level)
        .sort((one, other) => one.position.distanceBetween(player.position) - other.position.distanceBetween(player.position))[0];

/** Over the head and into the chatbox both, as the remake has it. */
export const shouts = (npc: Npc | undefined, player: Player, line: string, as = 'Guard'): void => {
    npc?.say(line);
    player.sendMessage(`${as}: ${line}`);
};
export const himOrHer = (player: Player): string => (player.appearance.gender === 0 ? 'him' : 'her');

const pause = (ticks: number): Promise<void> => activeWorld.ticks(ticks);
/** Whether they are still to be dealt with, the script having waited: not once dead, gone, or taken elsewhere. */
export const isHere = (player: Player): boolean => player.inWorld && !isDying(player);

// --- The cell ---

const FINDS_KEY = 5;
/** Lost City's odds: one in five for each. UNVERIFIED (MF-201 c). */
const findsKeys = (player: Player): void => {
    for (const [key, called] of [
        [CELL_KEY, 'cell door key'],
        [METAL_KEY, 'main gate key'],
    ]) {
        if (player.inventory.has(key) && randomBetween(1, FINDS_KEY) === 1) {
            takeItems(player, gameId(key), 1);
            player.sendMessage(`The guards find the ${called} and remove it!`);
        }
    }
};
/** An empty barrel in place of her. */
export const anaIsTaken = (player: Player): void => {
    if (takeItems(player, gameId(ANA_IN_BARREL), 1)) {
        player.giveItem(gameId(BARREL));
    }
    losesAna(player);
};

/**
 * Searched, and into a cell: the one above, or for whoever has got past the guards of the cave the prison below. The player is held from the first word on.
 * After the quest nobody is locked up any more. UNVERIFIED (MF-201 d): the ticks, which are Lost City's of the quest before.
 */
export const locksUp = async (player: Player, guard = nearest(player, GUARDS, 15)): Promise<void> => {
    if (isDone(player)) {
        return;
    }
    await onObstacle(player, async () => {
        if (holdsAna(player)) {
            guard?.say(`Hey, what's in this barrel?`);
            await pause(2);
            guard?.say(`Right... we'll take that off your hands.`);
            anaIsTaken(player);
            await pause(2);
            player.sendMessage('The guards drag Ana off into the distance.');
            await pause(4);
        }
        player.sendMessage('The guards search you!');
        await pause(2);
        findsKeys(player);
        await pause(4);
        player.sendMessage('You are roughed up by the guards and manhandled into a cell.');
        await pause(2);
        guard?.say('Into the cell you go! I hope this teaches you a lesson.');
        await pause(2);
        if (isHere(player)) {
            player.teleport((isBelow(player.position) && stageOf(player) >= Stage.gavePineapple ? PRISON : CELL).copy());
        }
    });
};

/** Seen in clothes no slave has. */
export const isSeenThrough = async (player: Player, guard = nearest(player, GUARDS, 10)): Promise<void> => {
    if (isDone(player)) {
        return;
    }
    await onObstacle(player, async () => {
        for (const line of [`Hey, they're interesting clothes!`, `You're no slave.`, 'What are you doing in here?']) {
            shouts(guard, player, line);
            await pause(4);
        }
    });
    await locksUp(player, guard);
};

const LOOKS_EVERY = [25, 100] as const;
const SEES_WITHIN = 4;
const underArrest = new WeakSet<Player>();
/**
 * Weapons and armour, called out and then arrested. The first two shouts, three ticks apart, and the second line in the chatbox three later still, are
 * recording 3792's (t14953 to t14959), whose player walked away from them.
 */
export const looksOver = async (player: Player): Promise<void> => {
    const what = givesAway(player);
    const guard = nearest(player, GUARDS, SEES_WITHIN);
    if (!what || !guard || underArrest.has(player) || !isInCamp(player.position)) {
        return;
    }
    underArrest.add(player);
    try {
        guard.face(player);
        shouts(guard, player, `Hey - you with the ${what}!`);
        await pause(3);
        guard.say(`You're not allowed in here!`);
        await pause(3);
        if (!isHere(player)) {
            return;
        }
        player.sendMessage(`Guard: You're not allowed in here!`);
        if (!isDone(player) && isInCamp(player.position)) {
            shouts(guard, player, `Quick, men, get ${himOrHer(player)}!!`);
            await locksUp(player, guard);
        }
    } finally {
        guard.clearFaceActor();
        underArrest.delete(player);
    }
};

const watched = new WeakSet<Player>();
/** Now and then, for as long as one is in the camp or under it (Lost City's timer, measured in Old School). */
const watches = async (player: Player): Promise<void> => {
    if (watched.has(player)) {
        return;
    }
    watched.add(player);
    while (player.inWorld && isInCamp(player.position)) {
        await pause(randomBetween(...LOOKS_EVERY));
        if (isHere(player) && isInCamp(player.position) && !player.lock.has('cutscene')) {
            await looksOver(player);
        }
    }
    watched.delete(player);
};
export const CAMP_WATCH: AreaEnterActionHook = { type: 'area_enter', areas: [CAMP, MINE], handler: ({ player }) => void watches(player) };
export const watchesAtLogin = ({ player }: { player: Player }): void => {
    if (isInCamp(player.position)) {
        void watches(player);
    }
};

// --- Out into the desert ---

const STRANDED_AT = [new Position(3238, 3091, 0), new Position(3209, 3119, 0), new Position(3229, 3046, 0)];
const FULL_SKINS = [1, 2, 3, 4].map(drinks => gameId(`rs:waterskin_${drinks}`));
const EMPTY_SKIN = gameId('rs:waterskin_0');
/** Left somewhere to the north-west, with nothing to drink. */
export const strands = (player: Player): void => {
    player.teleport(STRANDED_AT[randomBetween(0, STRANDED_AT.length - 1)].copy());
    let poured = 0;
    for (const skin of FULL_SKINS) {
        poured += takeItems(player, skin, player.inventory.items.length);
    }
    if (poured) {
        player.sendMessage(`Guard: You won't be needing that water anymore!`);
        player.sendMessage('The guards throw your water away.');
        if (!player.inventory.has(EMPTY_SKIN)) {
            player.giveItem(EMPTY_SKIN);
        }
    }
    player.sendMessage('The guards move off leaving you stranded in the desert.');
};

const MEN = 2;
/** The mercenaries outside, set on somebody: blows for eight ticks, and off into the desert. */
export const setsMenOn = async (player: Player, caller?: Npc): Promise<void> => {
    if (isDone(player)) {
        return;
    }
    await onObstacle(player, async () => {
        const men = activeWorld
            .findNearbyNpcs(player.position, 21, player.instance.instanceId)
            .filter(npc => MERCENARIES.includes(npc.key) && npc.exists && !isDying(npc))
            .slice(0, MEN);
        const speaker = caller ?? men[0];
        shouts(speaker, player, 'Guards!! Guards!');
        men.forEach(npc => turnOn(npc, player, { besideOthers: true }));
        await pause(3);
        shouts(speaker, player, `Let's see how good you are with Desert Survival techniques.`);
        await pause(4);
        men.forEach(npc => standDown(npc, player));
        if (!isHere(player)) {
            return;
        }
        player.sendMessage(`You're bundled into the back of a cart and blindfolded...`);
        await pause(4);
        if (isHere(player)) {
            player.sendMessage('Sometime later you wake up in the desert.');
            strands(player);
        }
    });
};
