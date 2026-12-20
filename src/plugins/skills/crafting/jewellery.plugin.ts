import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { objectIds } from '@engine/world/config/object-ids';
import { take } from 'rxjs/operators';
import * as data from '../../../../data/config/crafting.json';

/**
 * Gold jewellery at a furnace (data/config/crafting.json, from Lost City 377, on the 435's own screen 446): a gold bar
 * on a furnace opens the screen, a row of seven for each mould held (gold, then sapphire to onyx, each shown when its
 * gem is held), and a link makes X, ten, five or one, three ticks at the furnace each.
 */

const screen = data.jewellery;
type Row = (typeof screen.rows)[number];
type Piece = Row['items'][number];

const MODEL_ZOOM = 110;
const level = (player: Player): number => player.skills.getLevel('crafting');
const holds = (player: Player, key: string | null): boolean => key === null || player.inventory.has(gameId(key));
const article = (name: string): string => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;

/** Fills the screen for what the player holds: a row's mould message hidden when it is held, each piece's model. */
const openJewellery = ({ player }: ItemOnObjectAction): void => {
    for (const row of screen.rows) {
        const mould = holds(player, row.mould);
        player.outgoingPackets.toggleWidgetVisibility(screen.screen, row.mouldText, mould);
        row.items.forEach((piece, index) => {
            const shown = mould && holds(player, piece.gem) ? piece.product : row.placeholder;
            player.outgoingPackets.setItemOnWidget(screen.screen, row.models.first + index * row.models.step, gameId(shown), MODEL_ZOOM);
        });
    }
    player.interfaceState.openWidget(screen.screen, { slot: 'screen' });
};

const askHowMany = (player: Player): Promise<number> =>
    new Promise<number>((resolve, reject) => {
        const answer = player.numericInputEvent.subscribe(number => {
            answer.unsubscribe();
            resolve(number);
        });
        player.interrupted$.pipe(take(1)).subscribe(() => {
            answer.unsubscribe();
            reject(new Error('cancelled'));
        });
        player.outgoingPackets.showNumberInputDialogue();
    });

/** One piece: a gold bar and its gem into it, or false when the bar, the gem or the mould has run out. */
const castOnce = (player: Player, row: Row, piece: Piece): boolean => {
    if (!holds(player, row.mould) || !holds(player, piece.gem) || !player.inventory.has(gameId('rs:gold_bar'))) {
        return false;
    }
    player.removeFirstItem(gameId('rs:gold_bar'));
    if (piece.gem) {
        player.removeFirstItem(gameId(piece.gem));
    }
    player.giveItem(piece.product);
    player.skills.addExp('crafting', piece.xp);
    player.sendMessage(`You make ${article((findItem(gameId(piece.product))?.name ?? 'jewellery').toLowerCase())}.`);
    return true;
};

/** A link on the screen: which row and piece, how many, then the casting at the furnace. */
const pickPiece = async ({ player, childId }: { player: Player; childId: number }): Promise<void> => {
    const row = screen.rows.find(each => childId >= each.links.first && childId < each.links.first + each.items.length * each.links.step);
    if (!row) {
        return;
    }
    const offset = childId - row.links.first;
    const piece = row.items[Math.floor(offset / row.links.step)];
    const asked = screen.amounts[offset % row.links.step];
    if (!piece || asked === undefined) {
        return;
    }
    if (level(player) < piece.level) {
        player.interfaceState.closeAllSlots();
        void player.sendMessage(`You need at least level ${piece.level} Crafting to make that.`, true);
        return;
    }
    player.interfaceState.closeAllSlots();
    let amount: number;
    try {
        amount = asked === 'X' ? await askHowMany(player) : (asked as number);
    } catch {
        return;
    }
    for (let made = 0; made < amount; made++) {
        player.playAnimation(data.animations.oven);
        player.playSound(data.sounds.furnace);
        try {
            await player.tickQueue.requestTicks({ ticks: screen.ticks, type: QueueType.WEAK });
        } catch {
            return;
        }
        if (!castOnce(player, row, piece)) {
            return;
        }
    }
};

const links = screen.rows.flatMap(row =>
    Array.from({ length: row.items.length * row.links.step }, (_, offset) => row.links.first + offset),
);

export default {
    pluginId: 'rs:crafting_jewellery',
    hooks: [
        {
            type: 'item_on_object',
            objectIds: [objectIds.furnace, 'rs:object/11666'],
            itemIds: 'rs:gold_bar',
            walkTo: true,
            handler: openJewellery,
        },
        { type: 'widget_interaction', widgetIds: screen.screen, childIds: links, handler: pickPiece },
        {
            type: 'button',
            widgetId: screen.screen,
            buttonIds: links,
            handler: ({ player, buttonId }: { player: Player; buttonId: number }) => pickPiece({ player, childId: buttonId }),
        },
    ],
} as ContentPlugin;
