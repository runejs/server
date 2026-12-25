import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setVarbit } from '@engine/util/varbits';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from './give-or-drop';

/**
 * How a lantern is put together and filled (Jagex's Knowledge Base, article 1708, 2 November 2006): a candle into a candle lantern, for
 * good; an oil lamp into an iron frame; a lens, or a cut sapphire, into a bullseye lantern's frame; and oil, from swamp tar put
 * through the chemist's still in Rimmington, once. The still's lines and the lens changed for a sapphire are recorded (OSRS, captures
 * 3308 and 1698).
 *
 * UNVERIFIED (CW-82): the lines of the lanterns put together, "There is no oil in the still." and "There is already lamp oil in the
 * still.", which are 2009scape's, and the lens put back for the sapphire and the oil in the lamp, after the recorded ones. The levels for
 * the lens and the gem are the OSRS wiki's. A recording, or a film before 2007, of each would settle it.
 */
interface Fitting {
    into: string;
    part: string;
    makes: string;
    says: string;
    crafting?: number;
    /** What comes out for the part that goes in. */
    out?: string;
}

const LENS = { part: 'rs:lantern_lens', crafting: 49 };
const GEM = { part: 'rs:sapphire', crafting: 20 };
const GEM_FOR_LENS = { ...GEM, says: 'You replace the lantern lens with a sapphire.', out: LENS.part };
const LENS_FOR_GEM = { ...LENS, says: 'You replace the sapphire with a lantern lens.', out: GEM.part };
const CANDLE = { into: 'rs:candle_lanterns', says: 'You place the unlit candle inside the lantern.' };

const FITTINGS: readonly Fitting[] = [
    { ...CANDLE, part: 'rs:candle', makes: 'rs:candle_lantern' },
    { ...CANDLE, part: 'rs:black_candle', makes: 'rs:candle_lantern:4532' },
    {
        into: 'rs:oil_lantern_frame',
        part: 'rs:oil_lamp:4525',
        makes: 'rs:empty_oil_lantern',
        says: 'You place the oil lamp inside its metal frame.',
    },
    { ...LENS, into: 'rs:bullseye_lanterns', makes: 'rs:bullseye_lantern', says: 'You fashion the lens onto the lantern.' },
    {
        ...GEM,
        into: 'rs:bullseye_lanterns',
        makes: 'rs:sapphire_lanterns',
        says: 'You fashion the gem into a lens and fit it onto the lantern.',
    },
    { ...GEM_FOR_LENS, into: 'rs:bullseye_lantern', makes: 'rs:sapphire_lanterns' },
    { ...GEM_FOR_LENS, into: 'rs:bullseye_lantern:4548', makes: 'rs:sapphire_lantern' },
    { ...LENS_FOR_GEM, into: 'rs:sapphire_lanterns', makes: 'rs:bullseye_lantern' },
    { ...LENS_FOR_GEM, into: 'rs:sapphire_lantern', makes: 'rs:bullseye_lantern:4548' },
];

const fit: itemOnItemActionHandler = ({ player, usedItem, usedWithItem, usedSlot, usedWithSlot }) => {
    const ids = [usedItem.itemId, usedWithItem.itemId];
    const fitting = FITTINGS.find(({ into, part }) => ids.includes(gameId(into)) && ids.includes(gameId(part)));
    if (!fitting) {
        return;
    }
    if (fitting.crafting && player.skills.getLevel('crafting') < fitting.crafting) {
        player.sendMessage(
            fitting.part === GEM.part
                ? `You require a crafting level of ${fitting.crafting} to use a gem as a lens.`
                : `You require a crafting level of ${fitting.crafting} to use a lens.`,
        );
        return;
    }
    const [intoSlot, partSlot] = usedItem.itemId === gameId(fitting.into) ? [usedSlot, usedWithSlot] : [usedWithSlot, usedSlot];
    player.inventory.set(intoSlot, { itemId: gameId(fitting.makes), amount: 1 });
    player.inventory.set(partSlot, fitting.out ? { itemId: gameId(fitting.out), amount: 1 } : null);
    player.sendMessage(fitting.says);
};

/** The still as each player has it: varbit 281 shows the oil in it. */
const STILL = 'rs:object/5908';
const OIL_IN_STILL = 281;
const HAS_OIL = 'oilInStill';
const TAR = 'rs:swamp_tar';
const LANTERN_FILLED = 'You put some oil in the lantern.';
const FILLED: Record<string, { by: string; says: string }> = {
    'rs:oil_lamp:4525': { by: 'rs:oil_lamps', says: 'You put some oil in the lamp.' },
    'rs:empty_oil_lantern': { by: 'rs:oil_lantern', says: LANTERN_FILLED },
    'rs:bullseye_lantern': { by: 'rs:bullseye_lantern:4548', says: LANTERN_FILLED },
    'rs:sapphire_lanterns': { by: 'rs:sapphire_lantern', says: LANTERN_FILLED },
};

const setOil = (player: Player, oil: boolean): void => {
    player.savedMetadata[HAS_OIL] = oil;
    setVarbit(player, OIL_IN_STILL, oil ? 1 : 0);
};

const useOnStill: itemOnObjectActionHandler = ({ player, item }) => {
    const slot = player.inventory.findIndex(item.itemId);
    const held = player.inventory.items[slot];
    if (!held) {
        return;
    }
    const oil = !!player.savedMetadata[HAS_OIL];
    if (item.itemId === gameId(TAR)) {
        if (oil) {
            player.sendMessage('There is already lamp oil in the still.');
            return;
        }
        player.inventory.set(slot, held.amount > 1 ? { ...held, amount: held.amount - 1 } : null);
        setOil(player, true);
        player.sendMessage('You refine some swamp tar into lamp oil.');
        return;
    }
    const filled = Object.entries(FILLED).find(([empty]) => gameId(empty) === item.itemId)?.[1];
    if (!filled) {
        return;
    }
    if (!oil) {
        player.sendMessage('There is no oil in the still.');
        return;
    }
    setOil(player, false);
    if (held.amount > 1) {
        player.inventory.set(slot, { ...held, amount: held.amount - 1 });
        giveOrDrop(player, { itemId: gameId(filled.by), amount: 1 });
    } else {
        player.inventory.set(slot, { itemId: gameId(filled.by), amount: 1 });
    }
    player.sendMessage(filled.says);
};

const showStill: playerInitActionHandler = ({ player }) => {
    if (player.savedMetadata[HAS_OIL]) {
        setVarbit(player, OIL_IN_STILL, 1);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:lanterns',
    hooks: [
        {
            type: 'item_on_item',
            items: FITTINGS.map(({ into, part }) => ({ item1: gameId(part), item2: gameId(into) })),
            handler: fit,
        },
        { type: 'item_on_object', objectIds: STILL, itemIds: [TAR, ...Object.keys(FILLED)], walkTo: true, handler: useOnStill },
        { type: 'player_init', handler: showStill },
    ],
};

export default plugin;
