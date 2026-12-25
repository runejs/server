import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { farmOf, rolls, showsBin, swaps, swings, takes } from './acts';
import { BIN_HOLDS, type Contents, ROTS, binOf, bins, hasRotted, open, putInto, shut, takeOut, takesMore } from './bins';

/**
 * The compost bins beside the allotments. How a bin is filled, shut, opened and emptied, with its lines, sounds and ticks, is recorded in
 * OSRS (1858), where one use goes on until the pack or the bin is empty: that came in 2013 (the OSRS wiki), so here each use is of one thing.
 *
 * What is said of a bucket filled is on a film of 26 January 2007 (t8KBBpVzOP4, 0:59).
 *
 * UNVERIFIED (MR-79): what is said of a bin that is full, is shut too soon or has not rotted yet. A film of a bin before 2008 would settle it.
 */
const BINS = [...bins.keys()];
const Seq = { REACHES: 832, LID: 810 };

/** For each bucket, or each tomato (Jagex's manual, 1875). */
const EXPERIENCE = 4.5;
const YIELDS: Record<Contents, string> = {
    compost: 'rs:compost',
    supercompost: 'rs:super_compost',
    tomatoes: 'rs:rotten_tomato',
};

const binAt = (objectId: number): string => `rs:object/${objectId}`;

const throwsIn: itemOnObjectActionHandler = async ({ player, object, item }) => {
    const bin = binAt(object.objectId);
    const farm = farmOf(player);
    if (!takesMore(binOf(farm, bin))) {
        const { amount, isOpened } = binOf(farm, bin)!;
        player.sendMessage(
            isOpened ? 'The compost bin has to be emptied first.' : amount < BIN_HOLDS ? 'The lid is shut.' : 'The compost bin is full.',
        );
        return;
    }
    // UNVERIFIED (MT-64), heard in no recording and on no film: compost_close, compost_open, farming_fillpot, farming_putin by Jagex's
    // name for the sound alone.
    swings(player, Seq.REACHES, 'farming_putin');
    if ((await takes(player, 1)) && takesMore(binOf(farm, bin)) && player.removeFirstItem(item.itemId) !== -1) {
        putInto(farm, bin, findItem(item.itemId)!.key);
        showsBin(player, bin);
    }
};

const shuts: objectInteractionActionHandler = async ({ player, object }) => {
    const bin = binAt(object.objectId);
    const farm = farmOf(player);
    if (binOf(farm, bin)?.amount !== BIN_HOLDS) {
        return;
    }
    player.sendMessage('You close the compost bin.');
    swings(player, Seq.LID, 'compost_close');
    if (await takes(player, 1)) {
        shut(farm, bin, Date.now(), rolls);
        showsBin(player, bin);
        player.sendMessage('The contents have begun to rot.');
    }
};

const opens: objectInteractionActionHandler = async ({ player, object }) => {
    const bin = binAt(object.objectId);
    const farm = farmOf(player);
    const rotting = binOf(farm, bin);
    if (!rotting || !hasRotted(rotting, Date.now())) {
        player.sendMessage("The vegetation hasn't finished rotting yet.");
        return;
    }
    player.sendMessage('You open the compost bin.');
    swings(player, Seq.LID, 'compost_open');
    if (await takes(player, 1)) {
        open(farm, bin);
        showsBin(player, bin);
    }
};

/** One out: `gets` has the player have it, unless they can't. */
const takesOne = async (player: Player, object: string, sound: string, gets: (what: string) => boolean): Promise<void> => {
    const farm = farmOf(player);
    swings(player, Seq.REACHES, sound);
    const bin = (await takes(player, 1)) ? binOf(farm, object) : undefined;
    if (!bin?.isOpened || !gets(YIELDS[bin.contents])) {
        return;
    }
    takeOut(farm, object);
    showsBin(player, object);
    player.skills.addExp('farming', EXPERIENCE);
    if (!binOf(farm, object)) {
        player.sendMessage('The compost bin is now empty.');
    }
};

const fillsBucket: itemOnObjectActionHandler = ({ player, object }) => {
    const at = binAt(object.objectId);
    const bin = binOf(farmOf(player), at);
    if (!bin?.isOpened || bin.contents === 'tomatoes') {
        player.sendMessage('There is no compost in it.');
        return;
    }
    void takesOne(player, at, 'farming_fillpot', what => {
        const isFilled = swaps(player, 'rs:bucket', what);
        if (isFilled) {
            player.sendMessage(`You fill a bucket with ${bin.contents}.`);
        }
        return isFilled;
    });
};

const takesTomato: objectInteractionActionHandler = ({ player, object }) =>
    takesOne(player, binAt(object.objectId), 'pick', what => {
        giveOrDrop(player, { itemId: findItem(what)!.gameId, amount: 1 });
        return true;
    });

export default {
    pluginId: 'rs:compost_bins',
    hooks: [
        { type: 'item_on_object', objectIds: BINS, itemIds: ROTS, walkTo: true, scriptArriveDelay: true, handler: throwsIn },
        { type: 'item_on_object', objectIds: BINS, itemIds: 'rs:bucket', walkTo: true, scriptArriveDelay: true, handler: fillsBucket },
        { type: 'object_interaction', objectIds: BINS, options: 'close', walkTo: true, handler: shuts },
        { type: 'object_interaction', objectIds: BINS, options: 'open', walkTo: true, handler: opens },
        { type: 'object_interaction', objectIds: BINS, options: 'take-tomato', walkTo: true, handler: takesTomato },
    ],
} satisfies ContentPlugin;
