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
 * Vials that herblore.plugin.ts does not empty with the potions of potions.json, and that empty as those do: all that Lost City
 * 377's empty_vial.rs2 has, the unfinished potions and weapon poison among its potions.
 */
const OTHER_VIALS = [
    'rs:weapon_poison',
    'rs:weapon_poison_plus',
    'rs:weapon_poison_plus_plus',
    ...[4, 3, 2, 1].flatMap(doses => [`rs:olive_oil_${doses}`, `rs:sacred_oil_${doses}`]),
    'rs:plant_cure',
    ...[4, 3, 2, 1].flatMap(doses =>
        ['relicym_s_balm', 'antidote_plus', 'antidote_plus_plus', 'compost_potion', 'guthix_balance', 'serum_207', 'serum_208'].map(
            vial => `rs:${vial}_${doses}`,
        ),
    ),
    'rs:cat_antipoison',
    'rs:coconut_milk',
    'rs:unfinished_potion',
    ...[93, 95, 97, 99, 101, 103, 105, 107, 109, 111, 2483, 3002, 3004, 4840, 5936, 5939, 5942, 5951, 7652, 7654, 7656, 7658].map(
        id => `rs:unfinished_potion:${id}`,
    ),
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

/*
 * Quest items that lie about in the world, in the hands of a player who has not done, or not begun, the quest: what Lost City 377
 * says then. The rest comes with each quest.
 */

/** Lost City's area_digsite.rs2. */
const searchTray: itemInteractionActionHandler = async ({ player }) => {
    await dialogue([player], [player => [Mood.confused, 'Err, why am I searching an empty tray?']]);
};

/** quest_itwatchtower.rs2: the crystal is there once the shamans are dealt with. */
const searchRobe: itemInteractionActionHandler = ({ player }) => {
    player.sendMessage('You search the robe.');
    player.sendMessage('You find nothing.');
};

/** quest_biohazard.rs2, anywhere but by the watchtower of West Ardougne. */
const openCage: itemInteractionActionHandler = ({ player }) => {
    player.sendMessage('You open the cage');
    player.sendMessage("The pigeons don't want to leave");
};

/** quest_druidspirit.rs2, before Nature Spirit. */
const fillPouch: itemInteractionActionHandler = async ({ player, itemId }) => {
    await dialogue([player], [item => [itemId, "You've not been told how to use this item yet."]]);
};
const castBloom: itemInteractionActionHandler = ({ player }) => {
    player.sendMessage('You need to be blessed before you can cast this spell.');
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
        { ...inInventory, itemIds: 'rs:panning_tray', options: 'search', handler: searchTray },
        { ...inInventory, itemIds: 'rs:shaman_robe', options: 'search', handler: searchRobe },
        { ...inInventory, itemIds: 'rs:pigeon_cage', options: 'open', handler: openCage },
        { ...inInventory, itemIds: 'rs:druid_pouch', options: 'fill', handler: fillPouch },
        { ...inInventory, itemIds: 'rs:silver_sickle_b', options: 'cast-bloom', handler: castBloom },
    ],
};

export default plugin;
