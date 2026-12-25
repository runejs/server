import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { itemSelectionDialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { QueueType } from '@engine/world/actor/tick-queue';
import * as data from '../../../../data/config/churning.json';
import { box, give, take } from './by-hand';

/** The dairy churn: milk into cream, butter or cheese, cream into the last two, butter into cheese (data/config/churning.json). */
interface Dairy {
    called: string;
    /** What it was in, given back. */
    emptied?: string;
    into: Record<string, { ticks: number; experience: number }>;
}

const { churns, animation } = data;
const dairies = data.from as unknown as Record<string, Dairy>;
const products = data.makes as Record<string, { called: string; level: number }>;

const wait = async (player: Player, ticks: number): Promise<boolean> => {
    try {
        await player.tickQueue.requestTicks({ ticks, type: QueueType.WEAK });
        return true;
    } catch {
        return false;
    }
};

/**
 * The churn's strokes, in client cycles: where OSRS's cache hangs `churn` on player_churns_milk_medium (2794, frame 7), which goes round
 * its last five frames of five cycles each. The 435's sequences carry no sounds, so the server sends them.
 */
const FIRST_STROKE = 35;
const STROKE_EVERY = 25;
const TICK_CYCLES = 30;

/** Churns for so many ticks, a tick's strokes at a time, so that whoever goes away takes the sound with them. */
const churnFor = async (player: Player, ticks: number): Promise<boolean> => {
    let stroke = FIRST_STROKE;
    for (let tick = 1; tick <= ticks; tick++) {
        const from = (tick - 1) * TICK_CYCLES;
        for (; stroke < from + TICK_CYCLES; stroke += STROKE_EVERY) {
            player.playSound(data.sound, 1, stroke - from);
        }
        if (!(await wait(player, 1))) {
            return false;
        }
    }
    return true;
};

/** Asks what to make of a dairy, then churns until the number asked for, or the dairy, runs out. */
const churn = async (player: Player, from: string): Promise<void> => {
    const { called, emptied, into } = dairies[from];
    const choices = Object.keys(into).map(key => ({ itemId: gameId(key), itemName: findItem(key)!.name }));
    let choice: { itemId: number; amount: number };
    try {
        choice = await itemSelectionDialogue(player, 'MAKING', choices);
    } catch {
        // The box was closed, or the player did something else
        return;
    }
    const to = Object.keys(into).find(key => gameId(key) === choice.itemId)!;
    const { called: product, level } = products[to];
    if (player.skills.getLevel(Skill.COOKING) < level) {
        await box(player, `You need a Cooking level of ${level} to make ${product}.`);
        return;
    }
    const { ticks, experience } = into[to];
    for (let made = 0; made < choice.amount && player.inventory.has(from); made++) {
        player.playAnimation(animation);
        // The first is done a tick sooner than those after it: 18 ticks from the choice's own tick, then 19 (OSRS recording
        // cap90, 8648 to 8666 to 8685)
        if (!(await churnFor(player, made === 0 ? ticks - 1 : ticks)) || !take(player, [from])) {
            return;
        }
        // With a full pack the bucket takes the milk's place and the product is dropped (the OSRS wiki)
        give(player, emptied ? [emptied, to] : [to]);
        player.skills.addExp(Skill.COOKING, experience);
        player.sendMessage(`You churn your ${called} to make ${product}.`);
    }
};

const useOnChurn: itemOnObjectActionHandler = ({ player, item }) => churn(player, findItem(item.itemId)!.key);

/** The churn's own option takes the first dairy carried, milk before cream before butter. */
const clickChurn: objectInteractionActionHandler = async ({ player }) => {
    const from = Object.keys(dairies).find(key => player.inventory.has(key));
    if (from) {
        await churn(player, from);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:cooking_churning',
    hooks: [
        { type: 'item_on_object', objectIds: churns, itemIds: Object.keys(dairies), walkTo: true, handler: useOnChurn },
        { type: 'object_interaction', objectIds: churns, options: ['churn'], walkTo: true, handler: clickChurn },
    ],
};

export default plugin;
