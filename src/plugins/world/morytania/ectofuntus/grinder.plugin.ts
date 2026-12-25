import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { BONEMEALS, BONEMEAL_OF, BONES, boneName, bonesIn, bonesOf } from './bones';

/**
 * The bone grinder over the Ectofuntus, in three parts since 23 January 2006: a loader the bones are used on, a handle and a
 * bin (the OSRS wiki's Bone grinder, rev 14862658). Lines, animations, sounds and ticks are OSRS recordings 376's and 377's.
 * One click does one part, as films of 2006 show it (YouTube, UK6rFZ_TLrc, 25 June, and GinniTwHcog, 24 September): that the player goes on to the next by themselves, and on to the next bones, came on 20 August 2015.
 * The bones in the machine are the player's own, and stay there.
 */
const LOADER = 'rs:object/11162';
const GRINDER = 'rs:object/11163';
const BIN = 'rs:object/11164';
const POT = 'rs:pot';

const LOAD = { animation: { id: 1649, delay: 5 }, sound: 'rs:sound/fill_grinder', soundDelay: 5 };
const WIND = { animation: { id: 1648, delay: 10 }, sound: 'rs:sound/grinder_grinding', soundDelay: 10 };
const SCOOP = { animation: { id: 1650, delay: 5 }, sound: 'rs:sound/grinder_empty', soundDelay: 5 };
const POURED_OUT = 'rs:sound/sand_bucket';
/** The player winds this long, and the bones are ground. */
const WIND_TICKS = 3;

const KEY = 'boneGrinder';

/** The bones in the player's grinder: whole in the hopper, or ground in the bin. */
interface Load {
    bones: string;
    ground: boolean;
}

const loadOf = (player: Player): Load | undefined => player.savedMetadata[KEY] as Load | undefined;

const perform = (player: Player, { animation, sound, soundDelay }: typeof LOAD): void => {
    player.playAnimation(animation);
    player.playSound(sound, 1, soundDelay);
};

const inHopper = (bones: string): string => `There are some ${boneName(bones)} in the hopper.`;

const loadBones: itemOnObjectActionHandler = ({ player, item }) => {
    const bones = bonesOf(item.itemId);
    if (!bones) {
        return;
    }
    const load = loadOf(player);
    if (load?.ground) {
        player.sendMessage(`You need to empty the grinder's bin before you put more bones in it.`);
        return;
    }
    if (load) {
        // UNVERIFIED (MT-39): what it says of bones put on top of others: here, its own status. A recording would settle it
        player.sendMessage(inHopper(load.bones));
        return;
    }
    if (player.removeFirstItem(item.itemId) === -1) {
        return;
    }
    player.savedMetadata[KEY] = { bones, ground: false } satisfies Load;
    perform(player, LOAD);
    player.sendMessage(`You put some ${boneName(bones)} in the grinder's hopper.`);
};

const wind: objectInteractionActionHandler = async ({ player }) => {
    perform(player, WIND);
    player.sendMessage('You wind the grinder handle.');
    await player.delayManager.applyDelay(WIND_TICKS);
    const load = loadOf(player);
    if (load && !load.ground) {
        player.savedMetadata[KEY] = { ...load, ground: true } satisfies Load;
        player.sendMessage(`Some crushed ${boneName(load.bones)} pour into the bin.`);
    }
};

const status: objectInteractionActionHandler = ({ player }) => {
    const load = loadOf(player);
    if (!load) {
        player.sendMessage('The grinder is empty.');
    } else if (load.ground) {
        player.sendMessage(`There are some crushed ${boneName(load.bones)} in the bin.`);
    } else {
        player.sendMessage(inHopper(load.bones));
    }
};

const emptyBin = ({ player }: { player: Player }): void => {
    const load = loadOf(player);
    if (!load) {
        player.sendMessage('The grinder is already empty.');
        return;
    }
    if (!load.ground) {
        player.sendMessage(`You need to wind the handle to grind the ${boneName(load.bones)}.`);
        return;
    }
    const slot = player.inventory.findIndex(gameId(POT));
    if (slot === -1) {
        player.sendMessage(`You need an empty pot to put the crushed ${boneName(load.bones)} into.`);
        return;
    }
    delete player.savedMetadata[KEY];
    player.inventory.set(slot, { itemId: gameId(BONEMEAL_OF[load.bones]), amount: 1 });
    perform(player, SCOOP);
    player.sendMessage(`You fill a pot with crushed ${boneName(load.bones)}.`);
};

/** Poured out over the ground: OSRS recording 377. */
const emptyPot: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    const bones = bonesIn(BONEMEALS.find(meal => gameId(meal) === itemId) ?? '');
    if (!bones || player.inventory.items[itemSlot]?.itemId !== itemId) {
        return;
    }
    player.inventory.set(itemSlot, { itemId: gameId(POT), amount: 1 });
    player.playSound(POURED_OUT);
    player.sendMessage(`You empty the pot of crushed ${boneName(bones)}.`);
};

const used = { walkTo: true, scriptArriveDelay: true };

export default {
    pluginId: 'rs:bone_grinder',
    hooks: [
        { type: 'item_on_object', objectIds: LOADER, itemIds: BONES, ...used, handler: loadBones },
        { type: 'object_interaction', objectIds: GRINDER, options: 'wind', ...used, handler: wind },
        { type: 'object_interaction', objectIds: GRINDER, options: 'status', ...used, handler: status },
        { type: 'object_interaction', objectIds: BIN, options: 'empty', ...used, handler: emptyBin },
        { type: 'item_on_object', objectIds: BIN, itemIds: POT, ...used, handler: emptyBin },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: BONEMEALS, options: 'empty', handler: emptyPot },
    ],
} as ContentPlugin;
