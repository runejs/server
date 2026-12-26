import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { furnacesToUse } from '@plugins/skills/smithing/furnaces';
import { take } from 'rxjs/operators';
import * as data from '../../../../data/config/crafting.json';
import { makeInBatches } from './batch';

/**
 * Gold jewellery at a furnace (data/config/crafting.json, from Lost City 377, on the 435's own screen 446): a gold bar
 * on a furnace opens the screen, a row of seven for each mould held (gold, then sapphire to onyx, each shown when its
 * gem is held), and a link makes X, ten, five or one. A silver bar opens the silver casting screen (438): symbols, sickle,
 * lightning rod, tiara, silvthrill rod, demonic sigil and bolts, by mould.
 *
 * Both go at the rhythm of Crafting's other batches: the furnace's animation and sound on the tick of the choice, again two
 * ticks on, then every three (OSRS: gold cap1150 t17598 and twelve more, silver cap1846 t8851). A piece comes with each
 * from the second on, as the wheel's and the needle's do. Lost City 377 has the first at three (`p_delay(2)`), and tells of levels after
 * the last, which is followed.
 */

const screen = data.jewellery;
type Row = (typeof screen.rows)[number];
type Piece = Row['items'][number];

const MODEL_ZOOM = 110;
const level = (player: Player): number => player.skills.getLevel('crafting');
const holds = (player: Player, key: string | null): boolean => key === null || player.inventory.has(gameId(key));
const article = (name: string): string => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;

/**
 * Fills the screen for what the player holds, as Lost City 377 does: a row or the word that its mould is missing, never both,
 * and links only on the pieces whose gem is held. The client hides layers alone: a text or a picture told to hide stays.
 */
const openJewellery = ({ player }: ItemOnObjectAction): void => {
    const hide = (child: number, hidden: boolean) => player.outgoingPackets.toggleWidgetVisibility(screen.screen, child, hidden);
    for (const row of screen.rows) {
        const mould = holds(player, row.mould);
        hide(row.mouldLayer, mould);
        hide(row.layer, !mould);
        row.items.forEach((piece, index) => {
            const offered = mould && holds(player, piece.gem);
            const shown = offered ? piece.product : row.placeholder;
            // The four links of a piece lie in the layer before them
            hide(row.links.first + index * row.links.step - 1, !offered);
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

const atFurnace = (player: Player): void => {
    player.playAnimation(data.animations.oven);
    player.playSound(data.sounds.furnace);
};

const GOLD_BAR = 'rs:gold_bar';
/** Family Crest's gold, and the two pieces that are made of it. */
const PERFECT_GOLD_BAR = 'rs:perfect_gold_bar';
const OF_PERFECT_GOLD: Record<string, string> = { 'rs:ruby_ring': 'rs:perfect_ring', 'rs:ruby_necklace': 'rs:perfect_necklace' };

const canCast = (player: Player, row: Row, piece: Piece): boolean =>
    holds(player, row.mould) && holds(player, piece.gem) && (holds(player, GOLD_BAR) || holds(player, PERFECT_GOLD_BAR));

/**
 * One piece: a gold bar and its gem into it, or false when the bar, the gem or the mould has run out, and after one of perfect gold. A bar of
 * that goes before an ordinary one, whatever was clicked, and nothing is said of the piece (Lost City 377, crafting_gold, tried in Old School).
 */
const castOnce = (player: Player, row: Row, piece: Piece): boolean => {
    if (!canCast(player, row, piece)) {
        return false;
    }
    if (holds(player, PERFECT_GOLD_BAR)) {
        player.removeFirstItem(gameId(PERFECT_GOLD_BAR));
        if (piece.gem) {
            player.removeFirstItem(gameId(piece.gem));
        }
        player.giveItem(OF_PERFECT_GOLD[piece.product] ?? piece.product);
        player.skills.addExp('crafting', piece.xp);
        return false;
    }
    player.removeFirstItem(gameId(GOLD_BAR));
    if (piece.gem) {
        player.removeFirstItem(gameId(piece.gem));
    }
    player.giveItem(piece.product);
    player.skills.addExp('crafting', piece.xp);
    player.sendMessage(`You make ${article((findItem(gameId(piece.product))?.name ?? 'jewellery').toLowerCase())}.`);
    return true;
};

/** Lost City 377's jewellery.rs2: the bar first, then the gem; neither when it was something else that ended the batch. */
const saysWhatRanOut = (player: Player, piece: Piece): void => {
    const gone = ['rs:gold_bar', piece.gem].find(key => key !== null && !player.inventory.has(gameId(key)));
    const item = gone && findItem(gameId(gone));
    if (item) {
        void player.sendMessage(`You don't have enough ${item.name.toLowerCase()}s to make any more.`, true);
    }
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
    await player.tellsLevelsAfter(() =>
        makeInBatches(player, amount, {
            ready: () => canCast(player, row, piece) && !skillTurnTaken(player, { work: 'jewellery' }),
            start: () => atFurnace(player),
            make: () => castOnce(player, row, piece),
            ranOut: () => saysWhatRanOut(player, piece),
        }),
    );
};

const silver = data.silver;
type SilverPiece = (typeof silver.items)[number] & { with?: string[] };

/** Whether what a piece takes besides its silver bar is held: the silvthrill rod's mithril bar and sapphire. */
const holdsRest = (player: Player, piece: SilverPiece): boolean => (piece.with ?? []).every(key => holds(player, key));

/** A silver bar on a furnace: the silver casting screen (438), each piece in its place or the word that its mould is missing. */
const openSilver = ({ player }: ItemOnObjectAction): void => {
    for (const piece of silver.items) {
        const mould = holds(player, piece.mould);
        player.outgoingPackets.toggleWidgetVisibility(silver.screen, piece.layer, !mould);
        player.outgoingPackets.toggleWidgetVisibility(silver.screen, piece.mouldLayer, mould);
        player.outgoingPackets.setItemOnWidget(silver.screen, piece.model, gameId(piece.product), MODEL_ZOOM);
    }
    player.interfaceState.openWidget(silver.screen, { slot: 'screen' });
};

const canCastSilver = (player: Player, piece: SilverPiece): boolean =>
    holds(player, piece.mould) && player.inventory.has(gameId('rs:silver_bar')) && holdsRest(player, piece);

const castSilver = (player: Player, piece: SilverPiece): boolean => {
    if (!canCastSilver(player, piece)) {
        return false;
    }
    ['rs:silver_bar', ...(piece.with ?? [])].forEach(key => player.removeFirstItem(gameId(key)));
    player.giveItem({ itemId: gameId(piece.product), amount: piece.count });
    player.skills.addExp('crafting', piece.xp);
    player.sendMessage(`You make ${article(piece.name)}.`);
    return true;
};

const pickSilver = async ({ player, childId }: { player: Player; childId: number }): Promise<void> => {
    const piece: SilverPiece | undefined = silver.items.find(({ links }) => childId >= links && childId < links + silver.amounts.length);
    if (!piece) {
        return;
    }
    const asked = silver.amounts[childId - piece.links];
    player.interfaceState.closeAllSlots();
    if (!holds(player, piece.mould)) {
        void player.sendMessage('You require a mould to make that.', true);
        return;
    }
    if (level(player) < piece.level) {
        void player.sendMessage(`You need at least level ${piece.level} Crafting to make that.`, true);
        return;
    }
    if (!holdsRest(player, piece)) {
        // Silent: UNVERIFIED (CR-1), crafting.json
        return;
    }
    let amount: number;
    try {
        amount = asked === 'X' ? await askHowMany(player) : (asked as number);
    } catch {
        return;
    }
    await player.tellsLevelsAfter(() =>
        makeInBatches(player, amount, {
            ready: () => canCastSilver(player, piece) && !skillTurnTaken(player, { work: 'jewellery' }),
            start: () => atFurnace(player),
            make: () => castSilver(player, piece),
            // UNVERIFIED (MF-74): on film, WJ2gW6dx_vo at 1:58, but of 10 April 2007. One of 2006 would settle it
            ranOut: () => {
                if (!player.inventory.has(gameId('rs:silver_bar'))) {
                    player.sendMessage('You have run out of silver bars.');
                }
            },
        }),
    );
};

const silverLinks = silver.items.flatMap(piece => silver.amounts.map((_, offset) => piece.links + offset));

const links = screen.rows.flatMap(row =>
    row.items.flatMap((_, index) => screen.amounts.map((_, offset) => row.links.first + index * row.links.step + offset)),
);

export default {
    pluginId: 'rs:crafting_jewellery',
    hooks: [
        {
            type: 'item_on_object',
            objectIds: furnacesToUse,
            itemIds: [GOLD_BAR, PERFECT_GOLD_BAR],
            walkTo: true,
            handler: openJewellery,
        },
        { type: 'widget_interaction', widgetIds: screen.screen, childIds: links, handler: pickPiece },
        {
            type: 'item_on_object',
            objectIds: furnacesToUse,
            itemIds: 'rs:silver_bar',
            walkTo: true,
            handler: openSilver,
        },
        { type: 'widget_interaction', widgetIds: silver.screen, childIds: silverLinks, handler: pickSilver },
        {
            type: 'button',
            widgetId: silver.screen,
            buttonIds: silverLinks,
            handler: ({ player, buttonId }: { player: Player; buttonId: number }) => pickSilver({ player, childId: buttonId }),
        },
        {
            type: 'button',
            widgetId: screen.screen,
            buttonIds: links,
            handler: ({ player, buttonId }: { player: Player; buttonId: number }) => pickPiece({ player, childId: buttonId }),
        },
    ],
} as ContentPlugin;
