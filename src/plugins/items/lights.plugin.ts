import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type Area, areaContains } from '@engine/world/map/area';
import { isOnlyLight, lightChanged } from '@plugins/world/darkness/darkness';
import { setDropRule } from './item-rules';
import { LIGHT_SOURCES, litLight } from './light-sources';

/**
 * Candles, torches, lamps and lanterns (light-sources.ts) lit with a tinderbox and put out again, for no experience (Jagex's
 * Knowledge Base, article 2192, 2 November 2006). The lines and the sound of a lantern and of the helmet's lamp are recorded in OSRS (captures 75, 101, 1108, 1698,
 * 1843, 3015, 3308 and 4053); a torch is lit without a sound.
 */
const TINDERBOX = 'rs:tinderbox';
const TORCH = 'rs:unlit_torch';
const LAMP_LIT = 'rs:sound/skill_light_candle';
/** The Fishing Platform, whose crossing wets the tinderbox (Lost City 377's light_source.rs2). */
const PLATFORM: Area = { x: 2760, y: 3271, w: 45, h: 57 };

const light: itemOnItemActionHandler = ({ player, usedItem, usedWithItem, usedSlot, usedWithSlot }) => {
    const source = LIGHT_SOURCES.find(({ unlit }) => [usedItem.itemId, usedWithItem.itemId].includes(gameId(unlit)));
    if (!source) {
        return;
    }
    if (source.unlit === TORCH && areaContains(PLATFORM, player.position)) {
        player.sendMessage("Your tinderbox is damp from the sea crossing. It won't light here.");
        return;
    }
    if (player.skills.getLevel('firemaking') < source.level) {
        // UNVERIFIED (CW-80): the line, 2009scape's. A recording, or a film before 2007, of one refused would settle it
        player.sendMessage(`You need a Firemaking level of at least ${source.level} to light this.`);
        return;
    }
    const slot = usedItem.itemId === gameId(source.unlit) ? usedSlot : usedWithSlot;
    player.inventory.set(slot, { itemId: gameId(source.lit), amount: 1 });
    if (source.lights) {
        player.sendMessage(source.lights);
    }
    if (['lantern', 'helmet'].includes(source.called)) {
        player.playSound(LAMP_LIT);
    }
    lightChanged(player);
};

/**
 * Nobody puts out, or drops, the one light they have in the dark: "at any time, unless it is the only light source in a dark area" (the
 * OSRS wiki's Light sources).
 *
 * Both lines are recorded, the drop's of a lantern, which it does not name (OSRS 3199 t10362, 3016 t4542).
 *
 * UNVERIFIED (CW-81): the candle's line and the lamp's as they are put out, after the torch's and the lantern's, which are recorded. A
 * recording of each would settle it.
 */
const WITHOUT = 'would leave you without a light source.';

const extinguish: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    const source = litLight(itemId);
    if (!source || player.inventory.items[itemSlot]?.itemId !== itemId) {
        return;
    }
    if (source.brightness > 0 && isOnlyLight(player)) {
        player.sendMessage(`Extinguishing the ${source.called} ${WITHOUT}`);
        return;
    }
    player.inventory.set(itemSlot, { itemId: gameId(source.unlit), amount: 1 });
    player.sendMessage(`You extinguish the ${source.called}.`);
    lightChanged(player);
};

setDropRule('only-light', (player, item) => {
    const source = litLight(item.itemId);
    if (!source?.brightness || !isOnlyLight(player)) {
        return false;
    }
    player.sendMessage(`Dropping that ${WITHOUT}`);
    return true;
});

const unlit = [...new Set(LIGHT_SOURCES.map(source => source.unlit))];

const plugin: ContentPlugin = {
    pluginId: 'rs:lights',
    hooks: [
        {
            type: 'item_on_item',
            items: unlit.map(key => ({ item1: gameId(TINDERBOX), item2: gameId(key) })),
            handler: light,
        },
        {
            type: 'item_interaction',
            widgets: widgets.inventory,
            itemIds: LIGHT_SOURCES.map(({ lit }) => lit),
            options: 'extinguish',
            handler: extinguish,
        },
    ],
};

export default plugin;
