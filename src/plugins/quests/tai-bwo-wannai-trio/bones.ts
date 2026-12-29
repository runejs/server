import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import { standsFor } from '@engine/world/script-length';
import { dealDamage } from '@plugins/combat/core/hits';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { waitsThere } from '@plugins/quests/waits-there';
import { puffOfSmoke } from '@plugins/random-events/core/smoke';
import { give, take } from '@plugins/skills/cooking/by-hand';
import { TINDERBOX, lightWhereTheyStand, mayLight } from '@plugins/skills/firemaking/light-carried';
import type { Burnable } from '@plugins/skills/firemaking/types';
import { Bones } from './stages';

/**
 * A jogre's bones burnt, in the open or in a furnace, and what comes of them on a fire with the wrong paste on: tbwt_jogre_bones.rs2. The rest
 * of their cooking is the cook's (data/config/cooking.json), and Superheat Item's (utility-spells.json).
 */
/** In the open: OSRS 75, t3789 to 3837, which burnt for 44 ticks. */
const IN_THE_OPEN: Omit<Burnable, 'logItem'> = {
    requiredLevel: 30,
    experienceGained: 90,
    burnsAs: {
        name: 'Jogre bones',
        whatBurns: 'bones',
        fire: 3862,
        ticks: [standsFor(25), standsFor(49)],
        leaves: { item: Bones.burnt, ticks: 100 },
    },
};

export const lightBones: itemOnItemActionHandler = ({ player, usedItem, usedSlot, usedWithSlot }) => {
    if (player.skills.getLevel('firemaking') < IN_THE_OPEN.requiredLevel) {
        player.sendMessage('You need a firemaking level of 30 to burn Jogre bones.');
        player.sendMessage('You could find some other way of burning them.');
        return;
    }
    const bones = { ...IN_THE_OPEN, logItem: findItem(Bones.raw)! };
    if (mayLight(player, bones, player.position)) {
        lightWhereTheyStand(player, usedItem.itemId === gameId(TINDERBOX) ? usedWithSlot : usedSlot, bones);
    }
};

const FURNACE = { animation: 899, sound: 'rs:sound/furnace', ticks: 2, cookingXp: 25 } as const;

export const burnInFurnace: itemOnObjectActionHandler = async ({ player, item }) => {
    if (item.itemId === gameId(Bones.burnt)) {
        player.sendMessage('These Jogre bones are already burnt!');
        return;
    }
    if (!take(player, [Bones.raw])) {
        return;
    }
    player.sendMessage('You gingerly place the Jogre bones in the furnace.');
    player.playAnimation(FURNACE.animation);
    player.playSound(FURNACE.sound);
    // Whoever goes meanwhile has them all the same
    const comeOut = evenIfTheyLeave(player, () => give(player, [Bones.burnt]));
    const isThere = await waitsThere(player, FURNACE.ticks);
    comeOut();
    if (isThere) {
        player.sendMessage('You retrieve some burnt Jogre bones.');
        player.playAnimation(FURNACE.animation);
        player.skills.addExp('cooking', FURNACE.cookingXp);
    }
};

/** Bones in paste of cooked karambwanji, burnt or not, put over a fire. */
export const VOLATILE = [Bones.inCookedPaste, Bones.burntInCookedPaste];
// UNVERIFIED (CQ-109 g): Lost City 289 alone; a film of the mistake would settle its line, its ticks and its two of damage
const EXPLODES = {
    animation: 896,
    fries: 'rs:sound/fry',
    sound: 'rs:sound/explosion',
    ticks: 2,
    damage: 2,
    cookingLevel: 30,
    smokeHeight: 160,
} as const;

export const explode: itemOnObjectActionHandler = async ({ player, item }) => {
    if (player.skills.getLevel('cooking') < EXPLODES.cookingLevel) {
        // Of burnt ones too
        await dialogue([player], [text => `You need a Cooking level of 30 to cook jogre bones covered in cooked karambwanji paste.`]);
        return;
    }
    const bones = findItem(item.itemId)?.key;
    if (!bones || !take(player, [bones])) {
        return;
    }
    player.playAnimation(EXPLODES.animation);
    player.playSound(EXPLODES.fries);
    if (!(await waitsThere(player, EXPLODES.ticks))) {
        return;
    }
    player.sendMessage('The cooked karambwanji paste catches fire and explodes.');
    give(player, ['rs:ashes']);
    player.playSound(EXPLODES.sound);
    puffOfSmoke(player.instance, player.position, EXPLODES.smokeHeight);
    dealDamage(player, { damage: EXPLODES.damage, atOnce: true });
};
