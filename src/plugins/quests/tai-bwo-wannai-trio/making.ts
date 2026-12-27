import type { ItemOnItemActionHook } from '@engine/action/pipe/item-on-item.action';
import { itemMap } from '@engine/config/config-handler';
import type { WeaponStyle } from '@engine/config/item-config';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { give, take } from '@plugins/skills/cooking/by-hand';
import * as poisonedWeapons from '../../../../data/config/poisoned-weapons.json';
import {
    BANANA_RUM,
    Bones,
    MONKEY_CORPSE,
    MONKEY_SKIN,
    RAW_KARAMBWAN,
    SANDWICH,
    SEAWEED,
    SLICED_BANANA_RUM,
    STUFFED_MONKEY,
} from './stages';

/**
 * What is put together by hand for the three sons: quest_tbwt.rs2, with the lines of OSRS 75 where they differ. Anybody may, in the quest or
 * out of it.
 */
const BANANA = 'rs:banana';
const SLICES = 'rs:sliced_banana';
const RUM = 'rs:karamjan_rum';
const KNIFE = 'rs:knife';
const RAW_PASTE = 'rs:karambwanji_paste';
const COOKED_PASTE = 'rs:karambwanji_paste:3156';
/** Of a karambwan cooked poorly: raw, or cooked through, it is no poison. */
const POISONOUS_PASTE = 'rs:karambwan_paste:3153';
const KARAMBWANS = [RAW_KARAMBWAN, 'rs:cooked_karambwan', 'rs:cooked_karambwan:3146'];

const Seq = { slicesBanana: 1192, stuffsBottle: 1195 };
/** Recorded with the slicing (OSRS 75, t1013). */
const BANANA_SLICED = 'rs:sound/banana_slicing';

/** What cuts a banana, and would skin a monkey: a knife, and every weapon that stabs or slashes. */
const BLADE_STYLES: WeaponStyle[] = ['dagger', 'slash_sword', 'halberd', 'spear'];
const BLADES = [
    KNIFE,
    // There are none yet where the plugin is only looked at, by a test
    ...Object.values(itemMap ?? {})
        .filter(({ equipmentData }) => BLADE_STYLES.includes(equipmentData?.weaponInfo?.style as WeaponStyle))
        .map(({ key }) => key),
];

/** Two things that become a third. */
interface Made {
    from: [string, string];
    into: string;
    says: string;
    animation?: number;
}
const MADE: Made[] = [
    { from: [SLICES, RUM], into: SLICED_BANANA_RUM, says: 'You add the banana slices to the Karamjan rum.' },
    {
        from: [BANANA, RUM],
        into: BANANA_RUM,
        says: 'You stuff the banana into the neck of the bottle. You begin to wonder why.',
        animation: Seq.stuffsBottle,
    },
    {
        from: [SEAWEED, MONKEY_CORPSE],
        into: STUFFED_MONKEY,
        says: 'You stuff the seaweed into the monkey corpse, creating a stuffed monkey.',
    },
    { from: [SEAWEED, MONKEY_SKIN], into: SANDWICH, says: 'You sandwich the seaweed in the monkey skin.' },
    { from: [RAW_PASTE, Bones.raw], into: Bones.inRawPaste, says: 'You smother the raw Karambwanji paste over the Jogre bones.' },
    {
        from: [RAW_PASTE, Bones.burnt],
        into: Bones.burntInRawPaste,
        says: 'You smother the raw Karambwanji paste over the burnt Jogre bones.',
    },
    { from: [COOKED_PASTE, Bones.raw], into: Bones.inCookedPaste, says: 'You smother the cooked Karambwanji paste over the Jogre bones.' },
    {
        from: [COOKED_PASTE, Bones.burnt],
        into: Bones.burntInCookedPaste,
        says: 'You smother the cooked Karambwanji paste over the burnt Jogre bones.',
    },
];

/** Every clean spear, and what the paste makes of it. */
const SPEARS = Object.entries(poisonedWeapons.forms)
    .filter(([clean]) => clean.endsWith('_spear'))
    .map(([clean, forms]) => ({ clean, poisoned: forms.find(form => form.endsWith('_kp'))! }));

const makes = (player: Player, { from, into, says, animation }: Made): void => {
    if (!take(player, from)) {
        return;
    }
    if (animation !== undefined) {
        player.playAnimation(animation);
    }
    give(player, [into]);
    player.sendMessage(says);
};

const slicesBanana = (player: Player): void => {
    if (take(player, [BANANA])) {
        player.playAnimation(Seq.slicesBanana);
        player.playSound(BANANA_SLICED);
        player.sendMessage('You deftly chop the bananas into slices.');
        give(player, [SLICES]);
    }
};

const onEach = (one: string, others: string[], handler: (player: Player) => unknown): ItemOnItemActionHook => ({
    type: 'item_on_item',
    items: others.map(other => ({ item1: one, item2: other })),
    handler: ({ player }) => {
        void handler(player);
    },
});

export const makingHooks: ItemOnItemActionHook[] = [
    ...MADE.map(made => onEach(made.from[0], [made.from[1]], player => makes(player, made))),
    onEach(BANANA, BLADES, slicesBanana),
    onEach(MONKEY_CORPSE, BLADES, player => player.sendMessage("You don't know how to skin a monkey ... yet.")),
    ...SPEARS.map(({ clean, poisoned }) =>
        onEach(POISONOUS_PASTE, [clean], player =>
            makes(player, {
                from: [POISONOUS_PASTE, clean],
                into: poisoned,
                says: 'You smear the poisonous Karambwan paste over the spear.',
            }),
        ),
    ),
    ...KARAMBWANS.map(karambwan =>
        onEach(
            karambwan,
            SPEARS.map(({ clean }) => clean),
            player =>
                dialogue(
                    [player],
                    [player => [Mood.neutral, `This blasted Karambwan just falls off the spear! My life is becoming such a grind...`]],
                ),
        ),
    ),
];
