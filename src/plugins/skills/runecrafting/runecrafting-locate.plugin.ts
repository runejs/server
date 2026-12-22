import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { altars, runes, talismans } from '@plugins/skills/runecrafting/runecrafting-constants';
import type { RunecraftingRune } from '@plugins/skills/runecrafting/runecrafting-types';

/**
 * A talisman's Locate (its fourth option in the 435 cache): "The talisman pulls towards the south-west." and the
 * like, towards its ruins (OSRS recording stats/83). How the direction is judged, and the lines for the temple itself,
 * for underground and for the Cosmic talisman in the Lost City's shed, are 2004scape's (runecraft.rs2; Lost City 289 and
 * 377 have them too). The elemental talisman points to the nearest of the four elements' ruins, and the wiki quotes its
 * line for a tie (OSRS wiki: Elemental talisman). The Death talisman's line is marked below.
 */

/** The Lost City's shed, where the Cosmic talisman stirs, and Zanaris, where it points to its own ruins. */
const SHED = { minX: 3202, minY: 3167, maxX: 3205, maxY: 3170 };
const SHED_CENTRE = new Position(3203, 3169, 0);
const ZANARIS = { minX: 3136, minY: 9472, maxX: 3264, maxY: 9600 };
/** Underground and the temples, where no talisman can find its ruins. */
const UNDERGROUND_FROM_Y = 4800;

const inside = (position: Position, area: { minX: number; minY: number; maxX: number; maxY: number }): boolean =>
    position.x >= area.minX && position.x <= area.maxX && position.y >= area.minY && position.y <= area.maxY;

const sameSquare = (a: Position, b: Position): boolean => a.x >> 6 === b.x >> 6 && a.y >> 6 === b.y >> 6 && a.level === b.level;

const direction = (from: Position, to: Position): string | null => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const ns = dy > 0 ? 'north' : dy < 0 ? 'south' : '';
    const ew = dx > 0 ? 'east' : dx < 0 ? 'west' : '';
    if (ns && ew) {
        return `${ns}-${ew}`;
    }
    return ns || ew || null;
};

const pull = (player: Player, ruins: Position): void => {
    const towards = direction(player.position, ruins);
    if (towards) {
        player.sendMessage(`The talisman pulls towards the ${towards}.`);
    }
};

const runeOfTalisman = (itemId: number): [string, RunecraftingRune] | undefined =>
    [...runes.entries()].find(([, rune]) => rune.talisman?.id === itemId);

const capitalised = (name: string): string => name.charAt(0).toUpperCase() + name.slice(1);

const locate = ({ player, itemId }: ItemInteractionAction): void => {
    const here = player.position;

    if (itemId === gameId('rs:death_talisman')) {
        // UNVERIFIED (RC-14): recorded for the Blood talisman (OSRS 1636), whose altar is underground too, not for Death
        player.sendMessage("The talisman doesn't seem to work. Maybe the ruins are deep underground.");
        return;
    }

    if (itemId === gameId('rs:elemental_talisman')) {
        if (here.y > UNDERGROUND_FROM_Y) {
            player.sendMessage("The talisman doesn't seem to work here...");
            return;
        }
        const distances = ['air', 'water', 'earth', 'fire']
            .map(name => altars.get(name)!.ruins!)
            .map(ruins => ({ ruins, distance: Math.hypot(ruins.x - here.x, ruins.y - here.y) }))
            .sort((a, b) => a.distance - b.distance);
        if (distances[0].distance === distances[1].distance) {
            player.sendMessage('You cannot tell which direction the Talisman is pulling...');
            return;
        }
        pull(player, distances[0].ruins);
        return;
    }

    const found = runeOfTalisman(itemId);
    if (!found) {
        return;
    }
    const [name, rune] = found;
    const altar = rune.altar;
    if (altar.entrances.some(entrance => sameSquare(entrance, here))) {
        player.sendMessage(`You are standing in the ${capitalised(name)} temple.`);
        return;
    }
    if (name === 'cosmic') {
        if (inside(here, SHED)) {
            player.sendMessage('You can feel the power flowing through the talisman.');
            player.sendMessage('There must be something special about this place.');
            return;
        }
        if (inside(here, ZANARIS)) {
            pull(player, altar.ruins!);
            return;
        }
        if (here.y > UNDERGROUND_FROM_Y) {
            player.sendMessage("The talisman doesn't seem to work here...");
            return;
        }
        pull(player, SHED_CENTRE);
        return;
    }
    if (here.y > UNDERGROUND_FROM_Y || !altar.ruins) {
        player.sendMessage("The talisman doesn't seem to work here...");
        return;
    }
    pull(player, altar.ruins);
};

export default {
    pluginId: 'rs:runecrafting_locate',
    hooks: [
        {
            type: 'item_interaction',
            itemIds: [...talismans.values()].map(talisman => talisman.id),
            options: 'locate',
            handler: locate,
        },
    ],
};
