import type { areaLeaveActionHandler } from '@engine/action/pipe/area-leave.action';
import type { combatModifierActionHandler } from '@engine/action/pipe/combat-modifier.action';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { LOOT_LIES_TICKS } from '@plugins/combat/core/drop-for';
import { onDoorAxis } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { ANIMATED } from './animator';
import { goThroughAnimationRoomDoors } from './entrance';
import { TOKEN } from './tokens';

/**
 * Kamfreena's floor: the cyclopes and the seven defenders (Jagex's manual, article 2626). She lets in whoever has a hundred tokens; ten
 * crumble at the door and ten every minute, and the cyclopes drop the defender after the last one she was shown. Recorded from the first
 * defender to the last (OSRS 3276, t1998 to t3297), and her words at the door on film C1_FkNso_UM, 28 June 2006.
 */
const METALS = ['bronze', 'iron', 'steel', 'black', 'mithril', 'adamant', 'rune'] as const;
export const DEFENDERS = METALS.map(metal => `rs:${metal}_defender`);
const BEST = DEFENDERS.length - 1;
export const CYCLOPES = ['rs:cyclops:4291', 'rs:cyclops:4292'];

const FLOOR = 2;
/** All of the floor but the front room with the stairs and Kamfreena. */
export const ENCLOSURE: Area[] = [
    { x: 2847, y: 3534, w: 30, h: 9, level: FLOOR },
    { x: 2838, y: 3543, w: 39, h: 14, level: FLOOR },
];
const isInside = (player: Player): boolean => ENCLOSURE.some(area => areaContains(area, player.position));
const BEFORE_THE_DOOR = new Position(2846, 3540, FLOOR);

const TO_GET_IN = 100;
const A_MINUTE_COSTS = 10;
const MINUTE = 100;

/** The best defender the player has on them, by its place among the seven; -1 for none. */
export const bestDefenderOf = (player: Player): number =>
    DEFENDERS.reduce(
        (best, key, place) => (player.hasItemInInventory(gameId(key)) || player.isItemEquipped(gameId(key)) ? place : best),
        -1,
    );
/** The one the cyclopes drop to somebody who has shown this one; after the best there is no better. */
export const nextDefender = (shown: number): number => Math.min(shown + 1, BEST);

/** Which defender the cyclopes she has let out for the player would drop: from her word at the door until they are in. */
const released = new WeakMap<Player, number>();
/** And for those who are inside. */
const inside = new WeakMap<Player, { drops: number }>();

const EARNED = 'warriorsGuildDefender';
const kamfreena = (player: Player) => [player, { npc: 'rs:kamfreena', key: 'kamfreena' }];

/**
 * What she says to somebody at the door she has let nobody out for.
 *
 * UNVERIFIED (WG-43, WG-O8): to those who have one, who have lost all, and to whom rune is not enough: the OSRS wiki's transcript and, for
 * the last, 2009scape's. The first of the four is recorded and on the film of 2006.
 */
const atTheDoor = (player: Player, best: number): DialogueTree => {
    if (best === BEST) {
        return [
            kamfreena => [Mood.happy, `Ahh I see that you have one of the defenders already! Well done.`],
            kamfreena => [
                Mood.happy,
                `I'll release some cyclopes which might drop the same rune defender for you as there isn't any higher! Have fun in there.`,
            ],
        ];
    }
    if (best >= 0) {
        return [
            kamfreena => [Mood.happy, `Ahh I see that you have one of the defenders already! Well done.`],
            kamfreena => [Mood.happy, `I'll release some cyclopes which might drop the next defender for you. Have fun in there.`],
        ];
    }
    if (player.savedMetadata[EARNED]) {
        return [
            kamfreena => [Mood.neutral, `I remember you....`],
            kamfreena => [Mood.neutral, `You don't have the defender you earned last time.`],
            player => [Mood.sad, `Err... no, don't have it on me. I kind of... lost it.`],
            kamfreena => [
                Mood.neutral,
                `Sorry, but as you've lost any that you earned before I can only let you in to kill the cyclopes that drop the bronze defenders. Go on in when you're ready.`,
            ],
        ];
    }
    return [
        kamfreena => [Mood.neutral, `Well, since you haven't shown me a defender to prove your prowess as a warrior,`],
        kamfreena => [
            Mood.happy,
            `I'll release some cyclopes which might drop bronze defenders for you to start off with, unless you show me another. Have fun in there.`,
        ],
    ];
};

/** Her word on each that she is shown: recorded, but for rune's, whose first sentence is all that can be of 2006 (WG-O8). */
const ON_SHOWN = [
    `Bronze eh? The next cyclopes are ready, toddle in when you're ready.`,
    `Wow, iron eh? The next cyclopes are ready, toddle in when you're ready.`,
    `Strong as steel eh? The next cyclopes are ready, toddle in when you're ready.`,
    `Black, hmmm, about half way to Rune then! Keep going! Cyclopes have been released. Enter when you're ready.`,
    `Mithril? Getting good at this aren't you! Okay, I've released those cyclopes that sometimes drop adamant defenders. Enter when you're ready.`,
    `An adamant defender eh? Trying for the Rune defender I'm betting. Okay, I've released those cyclopes. Enter when you're ready.`,
    `Well done, you truly are a brilliant warrior! I've released the cyclopes. Enter when you're ready.`,
];

/** Shown a defender, she lets the next cyclopes out. */
export const showDefender: itemOnNpcActionHandler = async ({ player, item, npc }) => {
    const shown = DEFENDERS.findIndex(key => gameId(key) === item.itemId);
    const name = METALS[shown];
    released.set(player, nextDefender(shown));
    await dialogue(
        [player, { npc, key: 'kamfreena' }],
        [
            player => [
                Mood.happy,
                `I have ${name === 'adamant' ? 'an' : 'a'} ${name[0].toUpperCase()}${name.slice(1)} defender, please let me in to kill some more Cyclopes!`,
            ],
            kamfreena => [Mood.happy, ON_SHOWN[shown]],
        ],
    );
};

const pays = (player: Player): boolean => {
    const itemId = gameId(TOKEN);
    const left = player.inventory.amount(itemId) - A_MINUTE_COSTS;
    if (left < 0) {
        return false;
    }
    player.inventory.set(player.inventory.findIndex(itemId), left > 0 ? { itemId, amount: left } : null);
    player.sendMessage('10 of your tokens crumble away.');
    return true;
};

/**
 * The time of somebody inside, a minute at a time, and out with them when it is up.
 *
 * UNVERIFIED (WG-45): her words, the OSRS wiki's. That one is put out a minute after the last token the RuneScape wiki of 2008 has too.
 */
const spendsTime = async (player: Player, stay: { drops: number }): Promise<void> => {
    const isStill = (): boolean => !player.hasLeft && inside.get(player) === stay;
    do {
        await activeWorld.ticks(MINUTE);
        if (!isStill()) {
            return;
        }
    } while (pays(player));
    void dialogue(kamfreena(player), [kamfreena => [Mood.neutral, `Your time is up, please make your way to the exit.`]]);
    await activeWorld.ticks(MINUTE);
    if (isStill()) {
        player.teleport(BEFORE_THE_DOOR.copy());
        void dialogue(kamfreena(player), [kamfreena => [Mood.neutral, `Next time, please leave as soon as your time is up.`]]);
    }
};

export const goThroughCyclopesDoors: objectInteractionActionHandler = async details => {
    const { player, object } = details;
    if (onDoorAxis(player, object)) {
        await goThroughAnimationRoomDoors(details);
        return;
    }
    if (player.inventory.amount(gameId(TOKEN)) < TO_GET_IN) {
        // UNVERIFIED (WG-40): the words, 2009scape's. A film of somebody turned away here would settle them
        await dialogue(
            [player],
            [
                item => [
                    TOKEN,
                    `You don't have enough Warrior Guild Tokens to enter the cyclopes enclosure yet, collect at least 100 then come back.`,
                ],
            ],
        );
        return;
    }
    const drops = released.get(player);
    if (drops === undefined) {
        const best = bestDefenderOf(player);
        released.set(player, nextDefender(best));
        await dialogue(kamfreena(player), atTheDoor(player, best));
        return;
    }
    released.delete(player);
    pays(player);
    const stay = { drops };
    inside.set(player, stay);
    void spendsTime(player, stay);
    await goThroughAnimationRoomDoors(details);
};

/** Out again, whichever way: she has to be asked anew. */
export const leavesEnclosure: areaLeaveActionHandler = ({ player }) => {
    if (!isInside(player)) {
        inside.delete(player);
    }
};
/** Whoever left the world inside is before the door again. */
export const logsInAmongCyclopes: playerInitActionHandler = ({ player }) => {
    if (isInside(player)) {
        void activeWorld.ticks(1).then(() => player.teleport(BEFORE_THE_DOOR.copy()));
    }
};

/** UNVERIFIED (WG-O10): how often. "On the odd occasion" says the manual; 1 in 50 the OSRS wiki and 2009scape. */
const DROPPED_ONE_IN = 50;
export const cyclopsDied: npcDeathActionHandler = ({ npc, killer }) => {
    const stay = killer && isPlayer(killer) ? inside.get(killer) : undefined;
    if (!stay || randomBetween(1, DROPPED_ONE_IN) !== 1) {
        return;
    }
    const player = killer as Player;
    player.savedMetadata[EARNED] = true;
    npc.instance.spawnWorldItem({ itemId: gameId(DEFENDERS[stay.drops]), amount: 1 }, npc.position.clone(), {
        owner: player,
        expires: LOOT_LIES_TICKS,
    });
};

const GUILDS_MONSTERS = new Set([...CYCLOPES, ...ANIMATED]);
/** "As with all monsters inside the Warrior's Guild, mage and range attacks will not damage this monster" (tip.it, 12 October 2006). */
export const onlyMelee: combatModifierActionHandler = ({ attacker, defender, multipliers }) => {
    if (isPlayer(attacker) && isNpc(defender) && GUILDS_MONSTERS.has((defender as Npc).key)) {
        multipliers.push(0);
    }
};
