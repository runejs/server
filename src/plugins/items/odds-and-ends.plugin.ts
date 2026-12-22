import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { dialogue } from '@engine/world/actor/dialogue';
import { soundIds } from '@engine/world/config/sound-ids';
import { getItemFromContainer } from '@engine/world/items/item-container';
import { Mood } from '@plugins/quests/mesanim';

/** Small items whose one option does one small thing. */
const VIAL = 'rs:vial';
const BUCKET = 'rs:bucket';

/**
 * Vials of what is no drink, which empty as every potion does (Lost City 377's empty_vial.rs2; weapon poison is one of its
 * potions).
 */
const OTHER_VIALS = [
    'rs:weapon_poison',
    'rs:weapon_poison_plus',
    'rs:weapon_poison_plus_plus',
    ...[4, 3, 2, 1].flatMap(doses => [`rs:olive_oil_${doses}`, `rs:sacred_oil_${doses}`]),
    'rs:plant_cure',
];

const emptyVial: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    if (getItemFromContainer(itemId, itemSlot, player.inventory)) {
        player.inventory.set(itemSlot, { itemId: gameId(VIAL), amount: 1 });
        player.sendMessage('You empty the contents of the vial on the floor.');
    }
};

// UNVERIFIED (MF-46): the words and sound recorded in OSRS for other buckets; none is known to be of slime. A recording of one
// emptied would settle it.
const emptySlime: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    if (getItemFromContainer(itemId, itemSlot, player.inventory)) {
        player.inventory.set(itemSlot, { itemId: gameId(BUCKET), amount: 1 });
        player.playSound(soundIds.emptyBucket);
        player.sendMessage('You empty the contents of the bucket on the floor.');
    }
};

const EMPTY_FISHBOWL = 'rs:fishbowl';
const FILLED_FISHBOWLS = ['rs:fishbowl:6668', 'rs:fishbowl:6669'];

// UNVERIFIED (MF-49): the words follow the bucket's; none is known for a fishbowl. A recording would settle them.
const emptyFishbowl: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    if (getItemFromContainer(itemId, itemSlot, player.inventory)) {
        player.inventory.set(itemSlot, { itemId: gameId(EMPTY_FISHBOWL), amount: 1 });
        player.playSound(soundIds.emptyBucket);
        player.sendMessage('You empty the contents of the fishbowl on the floor.');
    }
};

const TABLET = 'rs:bones_to_bananas';
/** How every tablet breaks, as recorded for the teleports. */
const TABLET_BREAK = { animation: 4069, sound: 965, soundDelay: 15 };

// UNVERIFIED (MF-49): what the tablet does is our Bones to Bananas spell's, at once. A recording of one broken would settle it.
const breakTablet: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    const tablets = getItemFromContainer(itemId, itemSlot, player.inventory);
    if (!tablets) {
        return;
    }
    const bones = player.inventory.findAll(gameId('rs:bones'));
    if (bones.length === 0) {
        player.sendMessage("You aren't holding any bones!");
        return;
    }
    player.inventory.set(itemSlot, tablets.amount > 1 ? { itemId, amount: tablets.amount - 1 } : null);
    player.playAnimation(TABLET_BREAK.animation);
    player.playSound(TABLET_BREAK.sound, 1, TABLET_BREAK.soundDelay);
    for (const slot of bones) {
        player.inventory.set(slot, { itemId: gameId('rs:banana'), amount: 1 });
    }
};

/** Lost City 377's swamp_toad.rs2. */
const pullLegsOff: itemInteractionActionHandler = ({ player, itemId, itemSlot }) => {
    if (getItemFromContainer(itemId, itemSlot, player.inventory)) {
        player.inventory.set(itemSlot, { itemId: gameId('rs:toads_legs'), amount: 1 });
        player.sendMessage('You pull the legs off the toad.');
        player.sendMessage("Poor toad. At least they'll grow back.");
    }
};

/** Lost City 377's oily_fishing_rod.rs2, whose face is the confused one. */
const refuseOil: itemInteractionActionHandler = async ({ player }) => {
    await dialogue([player], [player => [Mood.confused, `You know... I'd really rather not.`]]);
};

/** The Fishing Trawler is not built, and nowhere else is there anything to bail (Lost City 377, the OSRS wiki). */
const bail: itemInteractionActionHandler = ({ player }) => {
    player.sendMessage("You don't really need to bail yet.");
};

const inInventory = { type: 'item_interaction', widgets: widgets.inventory } as const;

const plugin: ContentPlugin = {
    pluginId: 'rs:odds_and_ends',
    hooks: [
        { ...inInventory, itemIds: OTHER_VIALS, options: 'empty', handler: emptyVial },
        { ...inInventory, itemIds: 'rs:bucket_of_slime', options: 'empty', handler: emptySlime },
        { ...inInventory, itemIds: FILLED_FISHBOWLS, options: 'empty', handler: emptyFishbowl },
        { ...inInventory, itemIds: TABLET, options: 'break', handler: breakTablet },
        { ...inInventory, itemIds: 'rs:swamp_toad', options: 'remove-legs', handler: pullLegsOff },
        { ...inInventory, itemIds: 'rs:blamish_oil', options: 'drink', handler: refuseOil },
        { ...inInventory, itemIds: 'rs:bailing_bucket', options: 'bail-with', handler: bail },
    ],
};

export default plugin;
