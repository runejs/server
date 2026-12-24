import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { takeItems } from '@plugins/travel/fare';
import { nailsHeld } from './nails';
import type { Piece, Spot } from './rooms';

/** What a piece takes: the materials that go into it, and the tools to be at hand. */

const TOOLS = ['rs:hammer', 'rs:saw'];
/** The watering cans with water in them, the fullest last; each pours into the one before it. */
const CANS = ['rs:watering_can', ...Array.from({ length: 8 }, (_, doses) => `rs:watering_can_${doses + 1}`)];

const nameOf = (key: string): string => findItem(key)?.name ?? key;
const holds = (player: Player, key: string): boolean => player.inventory.has(gameId(key));
const filledCan = (player: Player): number => CANS.findIndex((can, doses) => doses > 0 && holds(player, can));

export const pieceName = ({ icon }: Piece): string => nameOf(icon);

/** The lines under a piece on the menu, as a menu of the kind is recorded ("Air rune: 500", OSRS cap75 tick 15534). */
export const materialLines = ({ way }: Spot, { materials, nails }: Piece): string[] => [
    ...Object.entries(materials).map(([key, amount]) => `${nameOf(key)}: ${amount}`),
    ...(nails ? [`Nails: ${nails}`] : []),
    ...(way === 'plant' ? ['Watering can'] : []),
];

export const hasMaterials = (player: Player, { materials }: Piece): boolean =>
    Object.entries(materials).every(([key, amount]) => player.inventory.amount(gameId(key)) >= amount);

/** What keeps the player from building a piece, or null: a hammer and a saw are "always" needed (article 2556), for a plant a filled watering can. */
export const hindrance = (player: Player, { way }: Spot, piece: Piece): string | null => {
    // UNVERIFIED (MF-114): these lines are 2009scape's. A film of 2006-07 of each refusal would settle them.
    if (!player.skills.hasLevel('construction', piece.level)) {
        return `You need to have a Construction level of ${piece.level} to build that.`;
    }
    const lacking = Object.entries(piece.needs ?? {}).find(([skill, level]) => !player.skills.hasLevel(skill as SkillName, level));
    if (lacking) {
        const [skill, level] = lacking;
        return `You need to have a ${skill[0].toUpperCase()}${skill.slice(1)} level of ${level} to build that.`;
    }
    if (!hasMaterials(player, piece) || nailsHeld(player) < (piece.nails ?? 0)) {
        return "You don't have the right materials.";
    }
    if (way === 'plant') {
        return filledCan(player) < 0 ? 'You need a watering can to plant this.' : null;
    }
    const missing = TOOLS.find(tool => !holds(player, tool));
    return missing ? `You need a ${nameOf(missing)} to build this.` : null;
};

/** Takes the materials, but for the nails, which are hammered in one by one; the caller has looked that they are all there. */
export const takeMaterials = (player: Player, { way }: Spot, { materials }: Piece): void => {
    for (const [key, amount] of Object.entries(materials)) {
        takeItems(player, gameId(key), amount);
    }
    if (way === 'plant') {
        const doses = filledCan(player);
        player.inventory.set(player.inventory.findIndex(gameId(CANS[doses])), { itemId: gameId(CANS[doses - 1]), amount: 1 });
    }
};

/** Whether these things on show would fit in the pack again. */
export const canTakeBack = (player: Player, pieces: Piece[]): boolean =>
    player.inventory.getOpenSlotCount() >= pieces.reduce((count, { returned = [] }) => count + returned.length, 0);

export const takeBack = (player: Player, { returned = [] }: Piece): void => returned.forEach(item => void player.giveItem(item));
