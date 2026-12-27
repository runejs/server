import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { random, randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { getItemOptions } from '@engine/world/items/item';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import { setPhase } from '@plugins/combat/core/boss';
import { endFightsWith } from '@plugins/combat/core/call-off';
import { combatStateOf, inCombat, isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage, showBlock } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeFromStack } from '@plugins/npcs/al-kharid/shantay.plugin';
import { type Star, flies } from '@plugins/quests/nature-spirit/stars';

/**
 * Mort Myre's ghasts, unseen until a druid pouch shows one. A ghast sets upon a player within five tiles and in sight who
 * is not fighting, and three times in ten (Lost City 377's ghast.rs2, and Mod Ash of OSRS, 2022) it rots a piece of the
 * food they carry, or takes 1 to 3 hitpoints from one with none; else it just misses. Then it lets go, and no ghast touches
 * that player for 26 ticks. One who carries a filled druid pouch it cannot harm: the pouch makes it be seen, and it may be fought (OSRS 1638,
 * t4387 and t4472; the quest Nature Spirit teaches it).
 *
 * UNVERIFIED (GH-3): that they go round water, and turn away for a while when it holds them up. Lost City lets them cross
 * blocked ground, which no NPC here can yet.
 */
const GHAST = 'rs:ghast';
const SIGHT = 5;
/** How far from its place it follows anybody (Lost City's maxrange). */
const ROAMS = 7;
const PEACE_TICKS = 26;
/** Held up this long on the way to somebody, it wanders off for a while before it looks again. */
const HELD_UP_TICKS = 5;
const TURNED_AWAY_TICKS = 10;
const ROT_CHANCE = 3 / 10;
const HURTS_AFTER = 1;
const ATTACK = 1093;
/** Both the player's own, in the tick of the blow, the rot's with its line: all 111 blows and 20 rotten foods in 16 of OSRS's recordings (rsprox 1149, 1638, 1875). */
const ATTACK_SOUND = 'rs:sound/ghast_attack';
const ROT_SOUND = 'rs:sound/food_rot';
const ROTTEN_FOOD = 'rs:rotten_food';
const PIE_DISH = 'rs:pie_dish';

const POUCH = 'rs:druid_pouch:2958';
const EMPTY_POUCH = 'rs:druid_pouch';
const SEEN = 'rs:ghast:1053';
const SHOWN_AFTER = 2;
/** UNVERIFIED (CB-92): that it is unseen again after so long is Lost City's; neither of the two recorded lived so long. */
const SEEN_FOR = 500;
const DRAWN_OUT = { id: 269, height: 124, delay: 90 };
const STAR: Star = { height: 43, landsAt: 31, delay: 51, slope: 16, flight: { lands: 90 }, offset: 64 };
const APPEARS_SOUND = 'rs:sound/ghast_appear';

/**
 * What rots: all that can be eaten, and two of Lost City's list that cannot. UNVERIFIED (GH-1): Lost City names 134 foods,
 * without cakes, karambwans or what came after its month; that 2006 spared those is nowhere said. A video of a cake lost or
 * kept in the swamp would settle it.
 */
const ALSO_ROTS = ['rs:chocolatey_milk', 'rs:chocolate_dust'];
const rots = (itemId: number): boolean =>
    getItemOptions(itemId, widgets.inventory).some(option => option?.toLowerCase() === 'eat') ||
    ALSO_ROTS.some(key => gameId(key) === itemId);
/** A pie, whole or half, leaves its dish. */
const isPie = (itemId: number): boolean => /_pie(:\d)?$/.test(findItem(itemId)?.key ?? '');

/** When each player was last set upon, by their own count of ticks. */
const lastAttacked = new WeakMap<Player, number>();

const leftInPeace = (player: Player): boolean =>
    player.tickQueue.currentTick < (lastAttacked.get(player) ?? Number.NEGATIVE_INFINITY) + PEACE_TICKS;

const prey = (ghast: Npc): Player | undefined => {
    const found = activeWorld
        .findNearbyPlayers(ghast.position, SIGHT * 2 + 1, ghast.instance.instanceId)
        .filter(
            player =>
                player.position.level === ghast.position.level &&
                !isDying(player) &&
                !player.lock.untouchable &&
                !inCombat(player) &&
                !leftInPeace(player) &&
                near(ghast, player, SIGHT) &&
                hasLineOfSight(ghast.position, player.position, ghast.size, 1, ghast.instance),
        );
    return found[Math.floor(random() * found.length)];
};

const near = (ghast: Npc, player: Player, tiles: number): boolean =>
    Math.max(Math.abs(player.position.x - ghast.position.x), Math.abs(player.position.y - ghast.position.y)) <= tiles;

/** Turns one of the player's foods, any of them alike, into rotten food; false when they carry none. */
const rotFood = (player: Player): boolean => {
    const foods = player.inventory.items.flatMap((item, slot) => (item && rots(item.itemId) ? [slot] : []));
    if (foods.length === 0) {
        return false;
    }
    const slot = foods[Math.floor(random() * foods.length)];
    const { itemId } = player.inventory.items[slot]!;
    player.removeItem(slot);
    if (isPie(itemId)) {
        player.inventory.set(slot, { itemId: gameId(PIE_DISH), amount: 1 });
    }
    giveOrDrop(player, { itemId: gameId(ROTTEN_FOOD), amount: 1 });
    player.playSound(ROT_SOUND);
    player.sendMessage('You feel something attacking your backpack, and smell a terrible stench.');
    return true;
};

const isStill = (ghast: Npc, key: string): boolean => ghast.exists && ghast.key === key && !isDying(ghast);

/** Seen two ticks after the pouch has drawn it out, whole, and at peace with everybody until it is struck. */
const isShown = async (ghast: Npc): Promise<void> => {
    await activeWorld.ticks(SHOWN_AFTER);
    if (!isStill(ghast, GHAST)) {
        return;
    }
    setPhase(ghast, SEEN);
    setHitpoints(ghast, maxHitpointsOf(ghast));
    await activeWorld.ticks(SEEN_FOR);
    if (isStill(ghast, SEEN)) {
        endFightsWith(ghast);
        combatStateOf(ghast).target = null;
        ghast.interaction.cancel();
        setPhase(ghast, GHAST);
    }
};

/** What a filled pouch does with one that sets upon its bearer: no blow is struck, and one of what it holds is gone. */
const isDrawnOut = (ghast: Npc, player: Player): void => {
    ghast.playGraphics(DRAWN_OUT);
    flies(STAR, player.position, ghast.position, ghast.instance, ghast);
    player.playSound(APPEARS_SOUND);
    player.sendMessage('The druid pouch makes the Ghast visible.');
    takeFromStack(player, POUCH, 1);
    if (!player.inventory.has(POUCH)) {
        player.sendMessage('You have nothing left in your druid pouch!');
        giveOrDrop(player, { itemId: gameId(EMPTY_POUCH), amount: 1 });
    }
    void isShown(ghast);
};

const setUpon = (ghast: Npc, player: Player): void => {
    lastAttacked.set(player, player.tickQueue.currentTick);
    player.interfaceState.closeAllSlots();
    ghast.playAnimation(ATTACK);
    // The player blocks each of its blows, that miss, rot or hurt: 91 of 93 in 23 of OSRS's recordings
    showBlock(player);
    if (player.inventory.has(POUCH)) {
        isDrawnOut(ghast, player);
        return;
    }
    player.playSound(ATTACK_SOUND);
    if (random() >= ROT_CHANCE) {
        ghast.say('OOooooohhh');
        player.sendMessage('An attacking Ghast just misses you.');
        return;
    }
    ghast.say('Oouuaarrr!');
    if (!rotFood(player)) {
        player.sendMessage('A supernatural force draws energy from you.');
        // Nobody's blow: it starts no fight. The hitpoints go a tick after it (20 of 20)
        dealDamage(player, { damage: randomBetween(1, 3), delay: HURTS_AFTER });
    }
};

const haunt: npcInitActionHandler = ({ npc: ghast }) => {
    let looksAgain = 0;
    const run = async (): Promise<void> => {
        while (ghast.exists) {
            try {
                await ghast.tickQueue.requestTicks({ ticks: 1, pausable: true });
            } catch {
                return;
            }
            if (ghast.key !== GHAST || ghast.interaction.active || ghast.tickQueue.currentTick < looksAgain) {
                continue;
            }
            const player = prey(ghast);
            if (!player) {
                continue;
            }
            ghast.haltRandomMovement();
            let at = ghast.position.key;
            let still = 0;
            const letGo = (): void => ghast.resumeWandering();
            ghast.interact({
                target: { kind: 'actor', actor: player },
                pursuit: 'direct',
                arriveDelay: false,
                holds: () => {
                    still = ghast.position.key === at ? still + 1 : 0;
                    at = ghast.position.key;
                    if (still > HELD_UP_TICKS) {
                        looksAgain = ghast.tickQueue.currentTick + TURNED_AWAY_TICKS;
                        letGo();
                        return false;
                    }
                    const held = !isDying(player) && !inCombat(player) && !leftInPeace(player) && withinRoam(ghast, player);
                    if (!held) {
                        letGo();
                    }
                    return held;
                },
                lost: letGo,
                run: () => {
                    setUpon(ghast, player);
                    letGo();
                },
            });
        }
    };
    void run();
};

const withinRoam = (ghast: Npc, player: Player): boolean => {
    const { x, y } = ghast.initialPosition;
    return Math.max(Math.abs(player.position.x - x), Math.abs(player.position.y - y)) <= ROAMS + 1;
};

export default {
    pluginId: 'rs:ghasts',
    hooks: [{ type: 'npc_init', npcs: GHAST, handler: haunt }],
};
