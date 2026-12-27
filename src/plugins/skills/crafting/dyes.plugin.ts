import type { ItemOnItemActionHook, itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';

/**
 * Dyes, as Lost City 377's skill_crafting/scripts/dye_cape/dye_cape.rs2 has them. Mixing two: red and yellow make
 * orange, yellow and blue green, red and blue purple, each "You mix the two dyes and make … one." (dye_cape.struct's
 * processmessage). On a cape: the cape in the dye's colour, below.
 *
 * The player mixes them, by a movement of its own for each pair (4348 to 4350, `mixing_dyes`): recorded for orange and green (OSRS 90 t5349,
 * 3198 t6731), without a sound; so on a film of
 * 7 October 2006 too (CZ0g7pr1-9g, 221.4 seconds: the cauldron beside it bubbles on, and nothing more). The cache of May 2006 has none of the three; they came with Aggie's stirring (4352), of the same frames.
 */
const mix =
    (product: string, colour: string, animation: number): itemOnItemActionHandler =>
    ({ player, usedSlot, usedWithSlot }) => {
        player.removeItem(usedSlot);
        player.removeItem(usedWithSlot);
        player.giveItem(product);
        player.sendMessage(`You mix the two dyes and make ${colour} one.`);
        player.playAnimation(animation);
    };

const pair = (item1: string, item2: string, handler: itemOnItemActionHandler): ItemOnItemActionHook => ({
    type: 'item_on_item',
    items: [{ item1, item2 }],
    handler,
});

/** The plain capes by colour, each with its dye; no dye makes the black one. */
const CAPES: { colour: string; cape: string; dye?: string }[] = [
    { colour: 'black', cape: 'rs:cape:1019' },
    { colour: 'red', cape: 'rs:cape', dye: 'rs:red_dye' },
    { colour: 'blue', cape: 'rs:cape:1021', dye: 'rs:blue_dye' },
    { colour: 'yellow', cape: 'rs:cape:1023', dye: 'rs:yellow_dye' },
    { colour: 'green', cape: 'rs:cape:1027', dye: 'rs:green_dye' },
    { colour: 'purple', cape: 'rs:cape:1029', dye: 'rs:purple_dye' },
    { colour: 'orange', cape: 'rs:cape:1031', dye: 'rs:orange_dye' },
];

const DYE_CAPE_XP = 2.5;

/** A dye on a cape of another colour, either way round: `craft_capes`, no animation or sound. */
const dyeCapes: ItemOnItemActionHook[] = CAPES.flatMap(({ colour: to, cape: dyed, dye }) =>
    !dye
        ? []
        : CAPES.filter(({ colour }) => colour !== to).map(({ colour: from, cape }) =>
              pair(dye, cape, ({ player, usedSlot, usedWithSlot }) => {
                  player.removeItem(usedSlot);
                  player.removeItem(usedWithSlot);
                  player.giveItem(dyed);
                  player.skills.addExp('crafting', DYE_CAPE_XP);
                  player.sendMessage(`You dye the ${from} cape ${to}.`);
              }),
          ),
);

export default {
    pluginId: 'rs:dye_mixing',
    hooks: [
        pair('rs:red_dye', 'rs:yellow_dye', mix('rs:orange_dye', 'an orange', 4349)),
        pair('rs:blue_dye', 'rs:yellow_dye', mix('rs:green_dye', 'a green', 4350)),
        pair('rs:red_dye', 'rs:blue_dye', mix('rs:purple_dye', 'a purple', 4348)),
        ...dyeCapes,
    ],
};
