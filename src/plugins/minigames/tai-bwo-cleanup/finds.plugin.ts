import type { ItemOnItemAction } from '@engine/action/pipe/item-on-item.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { takeOne } from '@plugins/items/take-one';
import { showStage, stageStillThere } from '@plugins/objects/staged-object';
import { macheteAtHand } from './machetes';

/**
 * What is made of the jungle's finds: the plant dug up for its tuber, spars hacked into skewers, and a spider put on one. The dig and the
 * skewers are recorded with their ticks (OSRS, captures 1102 at 15386 and 1858 at 19608); a gem-rich rock is Mining's (rocks.ts).
 *
 * A spar makes three to six skewers (the OSRS wiki). "It's not yours to dig", as the wiki has it of a plant another has uncovered, waits for
 * something that remembers whose it is.
 */
const PLANT = 'rs:object/9033';
const STUMP = 9014;
const STUMP_STAYS = 150;
const TUBER = 'rs:gout_tuber';
const DIG = { spade: 830, last: 827, sound: 1470 };

const wait = async (player: Player, ticks: number): Promise<boolean> => {
    try {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });
        return true;
    } catch {
        return false;
    }
};

const digUp = async ({ player, object }: ItemOnObjectAction): Promise<void> => {
    for (const animation of [DIG.spade, DIG.spade, DIG.last]) {
        player.playAnimation(animation);
        if (animation === DIG.spade) {
            player.playSound(DIG.sound);
        }
        if (!(await wait(player, 2)) || !stageStillThere(player.instance, object)) {
            return;
        }
    }
    void showStage(player.instance, object, STUMP, STUMP_STAYS);
    player.sendMessage('You dig up the plant and find a tuber.');
    giveOrDrop(player, { itemId: gameId(TUBER), amount: 1 });
};

const SPARS = ['rs:thatch_spar_light', 'rs:thatch_spar_med', 'rs:thatch_spar_dense'];
const MACHETES = ['rs:machete', 'rs:opal_machete', 'rs:jade_machete', 'rs:red_topaz_machete'];
const SKEWER = 'rs:skewer_stick';
const SKEWERS: [least: number, most: number] = [3, 6];
const hackSkewers = ({ player, usedItem, usedWithItem }: ItemOnItemAction): void => {
    const spar = SPARS.find(key => [usedItem.itemId, usedWithItem.itemId].includes(gameId(key)));
    if (!spar || !takeOne(player, spar)) {
        return;
    }
    player.playAnimation({ id: macheteAtHand(player)?.prepare ?? 2389, delay: 30 });
    // UNVERIFIED (MT-64), heard in no recording and on no film: TBCU_prepare_wood, TBCU_spider_stick by Jagex's name for the sound alone.
    player.playSound('rs:sound/tbcu_prepare_wood', 1, 30);
    player.sendMessage('You hack the spar into skewers.');
    giveOrDrop(player, { itemId: gameId(SKEWER), amount: randomBetween(...SKEWERS) });
};

const CARCASS = 'rs:spider_carcass';
const ON: Record<string, string> = { [SKEWER]: 'rs:spider_on_stick', 'rs:arrow_shaft': 'rs:spider_on_shaft' };
const PUT_ON = 2393;
const skewer = ({ player, usedItem, usedWithItem }: ItemOnItemAction): void => {
    const stick = Object.keys(ON).find(key => [usedItem.itemId, usedWithItem.itemId].includes(gameId(key)));
    if (!stick || !player.inventory.has(gameId(CARCASS)) || !takeOne(player, stick)) {
        return;
    }
    takeOne(player, CARCASS);
    player.playAnimation(PUT_ON);
    player.playSound('rs:sound/tbcu_spider_stick');
    giveOrDrop(player, { itemId: gameId(ON[stick]), amount: 1 });
};
const pairs = (some: string[], others: string[]): { item1: number; item2: number }[] =>
    some.flatMap(one => others.map(other => ({ item1: gameId(one), item2: gameId(other) })));

const plugin: ContentPlugin = {
    pluginId: 'rs:tai_bwo_cleanup_finds',
    hooks: [
        { type: 'item_on_object', objectIds: PLANT, itemIds: 'rs:spade', walkTo: true, handler: digUp },
        { type: 'item_on_item', items: pairs(MACHETES, SPARS), handler: hackSkewers },
        { type: 'item_on_item', items: pairs([CARCASS], Object.keys(ON)), handler: skewer },
    ],
};

export default plugin;
