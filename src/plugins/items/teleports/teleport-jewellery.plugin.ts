import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { animationIds } from '@engine/world/config/animation-ids';
import { gfxIds } from '@engine/world/config/gfx-ids';
import { soundIds } from '@engine/world/config/sound-ids';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { tooDeepInTheWilderness } from '@plugins/buttons/magic-teleports.plugin';
import { wildernessLevel } from '@plugins/combat/core/areas';
import { depart } from '@plugins/combat/core/departure';
import { freeTileAround } from '@plugins/combat/core/squares';
import { teleportBlocked } from '@plugins/combat/core/teleblock';
import { landByTeleport } from './crossing';

/**
 * Teleport jewellery rubbed from the inventory (435 objs have no worn options), as LC 377's enchanted_jewellry scripts
 * have it (plans/server/review/combat-hits.md TJ-1..TJ-5, TW-2, TW-3): "You rub the ...", a menu headed "Where would
 * you like to teleport to ?", "Nowhere." keeps the player where they are; the Wilderness is checked before a charge goes
 * (30 for the glory, with its own words; 20 for the ring and the necklace, with the spell's); then the standard
 * teleport (sound 200, 714, 111 at height 92) lands three ticks on (recorded for the ring and the necklace). The glory
 * says its charges before it goes and loses one as the player lands; the ring and the necklace lose theirs and say so
 * as the player lands. Their words are on film (TJ-4), and Lost City 377's: "Your Ring of Dueling has 2 uses left." (video
 * 0PO_74rYNZI, 26 July 2006, at 2:41), "Your Ring of Dueling crumbles to dust." (dTLr_7HhgXw, 4 July 2006, at 0:28), and "Your
 * Games Necklace has 3 uses left." (Um6gmCg91Do, 17 May 2006, at 0:01) and "7 uses" (yH6YaavzuMc, 26 November 2006, at 0:39).
 * Small letters came after our cache: the ring's by 12 December 2006 (YkJQDvB14-U), the necklace's in late 2007.
 * The ring's menu is on film too, with "Castle Wars Arena.", two ticks after the rub (video vGH1Nyp4IBU, 29 January 2007, at
 * 0:24): 1.4 seconds, and Lost City's p_delay(1). OSRS opens it at once.
 */
const MENU_TITLE = 'Where would you like to teleport to?';
const MENU_WAIT_TICKS = 2;
const NOWHERE = 'Nowhere.';
const TELEPORT_GRAPHIC_HEIGHT = 92;
const ARRIVE_AT = 3;
const GLORY_WILDERNESS_LIMIT = 30;

interface Destination {
    option: string;
    at: Position;
    /** How far from `at` the player may land (377's map_findsquare); 0 lands them on it. */
    spread: number;
}

interface Jewel {
    rub: string;
    /** Whether the menu waits after the rub (377's p_delay(1) for the ring and the necklace). */
    menuWaits: boolean;
    /** The menu's title, where it is spelt its own way. */
    title?: string;
    destinations: Destination[];
    /** The player stands too deep in the Wilderness for this jewel, told so. */
    tooDeep: (player: Player) => boolean;
    /** The charges this one has left before the rub. */
    charges: Map<number, number>;
    /** The item one charge less is, by charges left; absent when it is used up. */
    lessOne: (charges: number) => number | undefined;
    /** Said after the checks, before the teleport. */
    before?: (chargesLeft: number) => string;
    /** Said as the player lands. */
    after?: (chargesLeft: number) => string;
}

const ids = (keys: string[]) => keys.map(key => findItem(key)!.gameId);
const byCharges = (keys: string[]): Map<number, number> => new Map(ids(keys).map((id, index) => [id, keys.length - index]));

const GLORIES = [
    'rs:amulet_of_glory:charged_4',
    'rs:amulet_of_glory:charged_3',
    'rs:amulet_of_glory:charged_2',
    'rs:amulet_of_glory:charged_1',
];
const UNCHARGED_GLORY = findItem('rs:amulet_of_glory')!.gameId;
const RINGS = [8, 7, 6, 5, 4, 3, 2, 1].map(n => `rs:ring_of_dueling_${n}`);
const NECKLACES = [8, 7, 6, 5, 4, 3, 2, 1].map(n => `rs:games_necklace_${n}`);

const GLORY_CHARGES_LEFT = ['', 'one charge', 'two charges', 'three charges'];
const uses = (n: number): string => `${n} ${n === 1 ? 'use' : 'uses'}`;

const glory: Jewel = {
    rub: 'You rub the amulet...',
    menuWaits: false,
    // Lost City's, for the glory alone
    title: 'Where would you like to teleport to ?',
    destinations: [
        { option: 'Edgeville.', at: new Position(3087, 3496), spread: 0 },
        { option: 'Karamja.', at: new Position(2918, 3176), spread: 0 },
        { option: 'Draynor Village.', at: new Position(3105, 3251), spread: 0 },
        { option: 'Al Kharid.', at: new Position(3293, 3163), spread: 0 },
    ],
    tooDeep: player => {
        if (wildernessLevel(player.position) <= GLORY_WILDERNESS_LIMIT) {
            return false;
        }
        player.sendMessage('A mysterious force blocks your teleport.');
        player.sendMessage("You can't use this teleport after level 30 wilderness.");
        return true;
    },
    charges: byCharges(GLORIES),
    // The uncharged amulet is what a glory's last charge leaves
    lessOne: charges => (charges > 1 ? findItem(GLORIES[GLORIES.length - charges + 1])!.gameId : UNCHARGED_GLORY),
    before: charges => (charges > 1 ? `Your amulet has ${GLORY_CHARGES_LEFT[charges - 1]} left.` : "You use your amulet's last charge."),
};

const ring: Jewel = {
    rub: 'You rub the ring...',
    menuWaits: true,
    destinations: [
        { option: 'Al Kharid Duel Arena.', at: new Position(3315, 3235), spread: 2 },
        { option: 'Castle Wars Arena.', at: new Position(2441, 3090), spread: 2 },
    ],
    tooDeep: tooDeepInTheWilderness,
    charges: byCharges(RINGS),
    lessOne: charges => (charges > 1 ? findItem(RINGS[RINGS.length - charges + 1])!.gameId : undefined),
    after: charges => (charges > 1 ? `Your Ring of Dueling has ${uses(charges - 1)} left.` : 'Your Ring of Dueling crumbles to dust.'),
};

const necklace: Jewel = {
    rub: 'You rub the necklace...',
    menuWaits: true,
    destinations: [{ option: 'Burthorpe Games Rooms.', at: new Position(2207, 4940), spread: 2 }],
    tooDeep: tooDeepInTheWilderness,
    charges: byCharges(NECKLACES),
    lessOne: charges => (charges > 1 ? findItem(NECKLACES[NECKLACES.length - charges + 1])!.gameId : undefined),
    after: charges => (charges > 1 ? `Your Games Necklace has ${uses(charges - 1)} left.` : 'Your Games Necklace crumbles to dust.'),
};

const JEWELS = [glory, ring, necklace];
const jewelOf = (itemId: number): Jewel | undefined => JEWELS.find(jewel => jewel.charges.has(itemId));

const isOnline = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;

/**
 * Rubs a jewel and takes the player where they choose: whether they went. `inReach` says whether it is still there to be used, `charges` how many it had
 * before; one that never runs out has none.
 */
const travelBy = async (player: Player, jewel: Jewel, inReach: () => boolean, charges?: number): Promise<boolean> => {
    player.sendMessage(jewel.rub);
    if (jewel.menuWaits) {
        await schedule(MENU_WAIT_TICKS);
        if (!isOnline(player)) return false;
    }

    let chosen: Destination | 'nowhere' | undefined;
    const choices = jewel.destinations.flatMap(destination => [destination.option, [execute(() => (chosen = destination))]]);
    await dialogue([player], [options => titled(jewel.title ?? MENU_TITLE, [...choices, NOWHERE, [execute(() => (chosen = 'nowhere'))]])]);
    if (chosen === undefined || !isOnline(player)) {
        return false;
    }
    if (chosen === 'nowhere') {
        player.sendMessage('You remain where you were.');
        return false;
    }
    if (!inReach() || jewel.tooDeep(player) || teleportBlocked(player)) {
        return false;
    }
    const landing = (chosen.spread ? freeTileAround(player, chosen.at, 0, chosen.spread) : null) ?? chosen.at;
    if (!player.lock.mayStandOn(landing)) {
        player.sendMessage(player.lock.leaveRefusal);
        return false;
    }

    if (jewel.before && charges !== undefined) player.sendMessage(jewel.before(charges));
    player.playSound(soundIds.teleport);
    player.playAnimation(animationIds.teleport);
    player.playGraphics({ id: gfxIds.teleport, delay: 0, height: TELEPORT_GRAPHIC_HEIGHT });
    // Held until they land; counted in world ticks, as the choice is handled before its tick's queue runs
    const arrived = depart(player);
    player.delayManager.applyDelay(ARRIVE_AT + 1).catch(() => undefined);
    await schedule(ARRIVE_AT);
    if (!isOnline(player)) return false;
    landByTeleport(player, landing);
    arrived();
    player.playAnimation(animationIds.reset);
    return true;
};

/** The amulet of glory on the wall of a house's quest hall, which "can be used infinitely to teleport" (Jagex's manual, article 2567). */
export const rubMountedGlory = (player: Player, inReach: () => boolean): Promise<boolean> => travelBy(player, glory, inReach);

const rub: itemInteractionActionHandler = async ({ player, itemId, itemSlot }) => {
    if (itemId === UNCHARGED_GLORY) {
        player.sendMessage('The amulet has lost its charge.');
        return;
    }
    const jewel = jewelOf(itemId);
    if (!jewel || player.delayManager.isDelayed()) {
        return;
    }
    const charges = jewel.charges.get(itemId)!;
    // The jewel must still be where it was rubbed from
    if (!(await travelBy(player, jewel, () => player.inventory.items[itemSlot]?.itemId === itemId, charges))) {
        return;
    }
    const next = jewel.lessOne(charges);
    if (player.inventory.items[itemSlot]?.itemId === itemId) {
        if (next === undefined) {
            player.removeItem(itemSlot);
        } else {
            player.inventory.set(itemSlot, { itemId: next, amount: 1 });
        }
        player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    }
    if (jewel.after) player.sendMessage(jewel.after(charges));
};

const plugin: ContentPlugin = {
    pluginId: 'rs:teleport_jewellery',
    hooks: [
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            options: 'rub',
            itemIds: [UNCHARGED_GLORY, ...JEWELS.flatMap(jewel => [...jewel.charges.keys()])],
            handler: rub,
        },
    ],
};

export default plugin;
