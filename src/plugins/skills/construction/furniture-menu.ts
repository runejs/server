import type { ItemInteractionActionHook } from '@engine/action/pipe/item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { materialLines, pieceName } from './materials';
import type { Piece, Spot } from './rooms';

/** The 435's Furniture Creation Menu: what may be built on a hotspot, or made at a workbench. */
export type Offer = Pick<Spot, 'way' | 'pieces'>;

/** The menu of seven pieces, and that of three. A picture's place is its row's: the wide one fills its two columns from the left, four rows deep. */
interface Menu {
    widget: number;
    pictures: number;
    places: number[];
    firstLine: number;
    firstLevel: number;
    /** Tells the client which rows are not crossed out. */
    light: (player: Player, rows: boolean[]) => void;
}
const LINES_A_ROW = 5;
const SCRATCH_VARP = 261;
const MENUS: Record<'wide' | 'small', Menu> = {
    wide: {
        widget: 396,
        pictures: 132,
        places: [0, 2, 4, 6, 1, 3, 5],
        firstLine: 97,
        firstLevel: 140,
        light: (player, rows) =>
            player.outgoingPackets.updateClientConfig(
                SCRATCH_VARP,
                rows.reduce((bits, lit, row) => bits | (lit ? 1 << (row + 1) : 0), 0),
            ),
    },
    // UNVERIFIED (MF-115): that a spot with three pieces has the menu of three: it is in the cache, and nothing else is known to use it.
    // A film of 2006-07 of a rug, a fireplace or curtains being built would settle it.
    small: {
        widget: 394,
        pictures: 106,
        places: [0, 1, 2],
        firstLine: 91,
        firstLevel: 110,
        light: (player, rows) => rows.forEach((lit, row) => player.outgoingPackets.updateClientConfig(SCRATCH_VARP + row, lit ? 1 : 0)),
    },
};
const menuFor = ({ pieces }: Offer): Menu => (pieces.length <= MENUS.small.places.length ? MENUS.small : MENUS.wide);

/** What each player has a menu open for. */
const choosing = new WeakMap<Player, { offer: Offer; chosen: (piece: Piece) => unknown }>();

/** Shows these pieces, those `mayBuild` says no to crossed out; `chosen` hears which one the player takes, once the menu has closed. */
export const openFurnitureMenu = (
    player: Player,
    offer: Offer,
    mayBuild: (piece: Piece) => boolean,
    chosen: (piece: Piece) => unknown,
): void => {
    const { widget, pictures, places, firstLine, firstLevel, light } = menuFor(offer);
    places.forEach((_, row) => {
        const piece = offer.pieces[row];
        const lines = piece ? [pieceName(piece), ...materialLines(offer, piece)] : [];
        for (let line = 0; line < LINES_A_ROW; line++) {
            player.modifyWidget(widget, { childId: firstLine + row * LINES_A_ROW + line, text: lines[line] ?? '' });
        }
        player.modifyWidget(widget, { childId: firstLevel + row, text: piece ? `Level ${piece.level}` : '' });
    });
    light(
        player,
        places.map((_, row) => !offer.pieces[row] || mayBuild(offer.pieces[row])),
    );
    player.interfaceState.openWidget(widget, { slot: 'screen' });
    choosing.set(player, { offer, chosen });
    const shown = Array.from({ length: Math.max(...places) + 1 }, (_, place) => offer.pieces[places.indexOf(place)]);
    player.outgoingPackets.sendUpdateAllWidgetItemsById(
        { widgetId: widget, containerId: pictures },
        shown.map(piece => (piece ? gameId(piece.icon) : null)),
    );
};

export const furnitureMenuHook: ItemInteractionActionHook = {
    type: 'item_interaction',
    widgets: Object.values(MENUS).map(({ widget, pictures }) => ({ widgetId: widget, containerId: pictures })),
    handler: ({ player, widgetId, itemSlot }) => {
        const choice = choosing.get(player);
        if (!choice || menuFor(choice.offer).widget !== widgetId || !player.interfaceState.widgetOpen('screen', widgetId)) {
            return;
        }
        const piece = choice.offer.pieces[menuFor(choice.offer).places.indexOf(itemSlot)];
        choosing.delete(player);
        player.interfaceState.closeAllSlots();
        if (piece) {
            choice.chosen(piece);
        }
    },
};
