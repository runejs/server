import type { ItemOnObjectAction, itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
/**
 * @Author NickNick
 */
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import {
    altars,
    combinationRunes,
    getEntityByAttr,
    getEntityIds,
    runeMultiplier,
    runes,
} from '@plugins/skills/runecrafting/runecrafting-constants';
import type { RunecraftingCombinationRune } from '@plugins/skills/runecrafting/runecrafting-types';
import { logger } from '@runejs/common';

/** What a player sees and hears as they bind runes: OSRS recording 822 (r224), ticks 202-208. */
const CRAFT_ANIMATION = 791; // human_runecraft
const CRAFT_GRAPHIC = { id: 186, height: 92, delay: 0 }; // runecrafting
const CRAFT_SOUND = 2710; // bind_runes
/**
 * On film for nature and law runes: "You bind the temple's power into Nature Runes." (videos Zv7Wh3TIDOc, 22 October 2006, at
 * 1:25, and iGeSi69jCvI, 9 June 2006, at 2:53). Lost City 377 names every rune the same way; OSRS's plain "into runes." is later.
 */
const craftMessage = (runeName: string): string => `You bind the temple's power into ${runeName.replace(/ rune$/i, ' Runes')}.`;

/**
 * The essence a craft uses: an altar that takes rune essence uses it when the player has any, else pure essence;
 * never both in one craft (OSRS, as Lost City 377's `runecraft_count_essence` notes). Pure-only altars take pure.
 */
const essenceToBind = (player: Player, essence: number[]): { id: number; count: number } | null => {
    const rune = gameId('rs:rune_essence');
    const pure = gameId('rs:pure_essence');
    if (essence.includes(rune)) {
        const count = player.inventory.findAll(rune).length;
        if (count > 0) {
            return { id: rune, count };
        }
    }
    if (essence.includes(pure)) {
        const count = player.inventory.findAll(pure).length;
        if (count > 0) {
            return { id: pure, count };
        }
    }
    return null;
};

const craftRune = (player: Player, objectId: number): void => {
    const rune = getEntityByAttr(runes, 'altar.craftingId', objectId);

    if (!rune) {
        logger.error(`No rune [crafting] found for runecrafting plugin: ${objectId}`);
        return;
    }

    const runeDetails = findItem(rune.id);

    if (!runeDetails) {
        logger.warn(`Could not find rune details for rune id ${rune.id}`);
        return;
    }

    const level = player.skills.get(Skill.RUNECRAFTING).level;
    if (level < rune.level) {
        // UNVERIFIED (RC-28): Lost City 377's box; no recording or 2006 source has the line. A video of a low level would settle it
        void player.sendMessage(`You need a Runecrafting level of at least ${rune.level} to craft ${runeDetails.name}.`, true);
        return;
    }
    const essence = essenceToBind(player, rune.essence);
    if (!essence) {
        // Lost City 377's mesboxes, which name the essence the altar takes
        const pureOnly = !rune.essence.includes(gameId('rs:rune_essence'));
        // UNVERIFIED (RC-15): recorded for pure essence (OSRS 1636, 1840, 1850); "rune" is Lost City 377's. A recording at
        // one of the first six altars would settle it
        void player.sendMessage(`You do not have any ${pureOnly ? 'pure' : 'rune'} essences to bind.`, true);
        return;
    }

    player.playAnimation(CRAFT_ANIMATION);
    player.playGraphics(CRAFT_GRAPHIC);
    player.playSound(CRAFT_SOUND);
    player.inventory.findAll(essence.id).forEach(index => player.inventory.remove(index));
    player.skills.addExp(Skill.RUNECRAFTING, rune.xp * essence.count);
    player.sendMessage(craftMessage(runeDetails.name));
    giveOrDrop(player, { itemId: rune.id, amount: runeMultiplier(rune.id, level) * essence.count });
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
};

const craftRuneAtAltar: objectInteractionActionHandler = ({ player, object }: ObjectInteractionAction) =>
    craftRune(player, object.objectId);

/**
 * The combination rune an altar binds from what is used on it: the other element's rune or talisman (OSRS wiki:
 * Runecraft, combination runes; OSRS recordings 1858 and 1757 show both used), with the altar's index in the rune's pair.
 */
const combinationFor = (itemId: number, objectId: number): { rune: RunecraftingCombinationRune; here: number } | null => {
    for (const rune of combinationRunes.values()) {
        const here = rune.altar.findIndex(altar => altar.craftingId === objectId);
        if (here > -1 && (rune.talisman[here ^ 1].id === itemId || rune.runes[here ^ 1].id === itemId)) {
            return { rune, here };
        }
    }
    return null;
};

/** How OSRS's lines name an item: "lava runes", "a fire talisman" (recordings 1858, 1757). */
const plural = (itemId: number): string => `${(findItem(itemId)?.name ?? '').toLowerCase()}s`;
const withArticle = (itemId: number): string => {
    const name = (findItem(itemId)?.name ?? '').toLowerCase();
    return `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`;
};

/**
 * A Binding necklace binds every rune of a combination craft and lasts 15 crafts, then crumbles (OSRS wiki: Binding
 * necklace; its sixteenth came on 24 March 2016). The crafts left on the one worn are kept with the player.
 */
const BINDING_NECKLACE_CRAFTS = 15;
const NECKLACE_KEY = 'bindingNecklaceCrafts';

const wearsBindingNecklace = (player: Player): boolean => player.getEquippedItem('neck')?.itemId === gameId('rs:binding_necklace');

const useBindingNecklace = (player: Player): void => {
    const left = (player.savedMetadata[NECKLACE_KEY] as number | undefined) ?? BINDING_NECKLACE_CRAFTS;
    if (left <= 1) {
        // It crumbles where it is worn, into nothing
        player.equipment.remove(equipmentIndex('neck'));
        player.equipmentChanged();
        player.savedMetadata[NECKLACE_KEY] = BINDING_NECKLACE_CRAFTS;
        // UNVERIFIED (RC-18): Lost City 377's words; the wiki has the message without them. A recording would settle it
        player.sendMessage('Your Binding necklace has disintegrated.');
        return;
    }
    player.savedMetadata[NECKLACE_KEY] = left - 1;
};

/**
 * A tiara and the altar's own talisman, either used on the altar, become its tiara, for the tiara's XP (OSRS wiki:
 * Tiara). The binding line is OSRS's (recording 1636). Anything else used on an altar does nothing.
 */
const bindTiara = (player: Player, objectId: number, itemId: number): void => {
    const rune = getEntityByAttr(runes, 'altar.craftingId', objectId);
    const talisman = rune?.talisman?.id;
    const tiara = rune?.tiara;
    const plain = gameId('rs:tiara');
    if (!rune || talisman === undefined || !tiara || (itemId !== plain && itemId !== talisman)) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    if (itemId === plain && player.inventory.findIndex(talisman) < 0) {
        const name = findItem(talisman)?.name ?? '';
        // UNVERIFIED (RC-13): this and the next are Lost City 377's, unsourced. A recording would settle them
        player.sendMessage(`You need ${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name} to bind a Tiara here.`);
        return;
    }
    if (player.inventory.findIndex(plain) < 0) {
        player.sendMessage('You need a Tiara to bind your talisman.');
        return;
    }
    player.inventory.removeFirst(talisman);
    player.inventory.removeFirst(plain);
    player.inventory.add({ itemId: tiara.id, amount: 1 });
    player.skills.addExp(Skill.RUNECRAFTING, tiara.xp);
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    player.sendMessage('You bind the power of the talisman into your Tiara.');
};

const craftCombinationRune: itemOnObjectActionHandler = (details: ItemOnObjectAction) => {
    const { player, object, item } = details;
    // Essence used on an altar binds it, as the altar's Craft-rune does
    if (item.itemId === gameId('rs:rune_essence') || item.itemId === gameId('rs:pure_essence')) {
        craftRune(player, object.objectId);
        return;
    }
    const found = combinationFor(item.itemId, object.objectId);
    if (!found) {
        bindTiara(player, object.objectId, item.itemId);
        return;
    }
    const { rune, here } = found;
    const runeNeeded = rune.runes[here ^ 1].id;
    const talismanNeeded = rune.talisman[here ^ 1].id;
    const made = plural(rune.id);

    // Lost City 377's wording, in the recordings' way of naming the runes: the level line is not recorded
    if (player.skills.get(Skill.RUNECRAFTING).level < rune.level) {
        // UNVERIFIED (RC-16): Lost City 377's, naming the rune as the recorded lines do. A recording would settle it
        player.sendMessage(`You need a Runecrafting level of ${rune.level} to bind ${made}.`);
        return;
    }
    const pure = gameId('rs:pure_essence');
    const essence = player.inventory.findAll(pure).length;
    const runeSlot = player.inventory.findIndex(runeNeeded);
    const runesHeld = runeSlot < 0 ? 0 : player.inventory.amountInStack(runeSlot);
    const talismanSlot = player.inventory.findIndex(talismanNeeded);
    // What is missing, as Lost City 377 checks it. The talisman's line is recorded (1757); the rune's and the
    // essence's are not, and are worded as it is
    let missing: string | null = null;
    if (talismanSlot < 0) {
        missing = withArticle(talismanNeeded);
    } else if (runesHeld <= 0) {
        missing = plural(runeNeeded);
    } else if (essence <= 0) {
        missing = 'pure essence';
    }
    if (missing) {
        // UNVERIFIED (RC-17): recorded for the talisman (OSRS 1757); the rune's and the essence's follow it
        player.sendMessage(`You need ${missing} to bind ${made}.`);
        return;
    }

    const toCraft = Math.min(essence, runesHeld);
    const bound = wearsBindingNecklace(player);
    if (bound) {
        useBindingNecklace(player);
    }
    // Without the necklace each rune binds one time in two (OSRS wiki: Runecraft)
    let crafted = 0;
    for (let i = 0; i < toCraft; i++) {
        if (bound || randomBetween(0, 1) === 1) {
            crafted++;
        }
    }

    // Seen on every craft, whether it binds or fails (recording 1858)
    player.playAnimation(CRAFT_ANIMATION);
    player.playGraphics(CRAFT_GRAPHIC);
    player.playSound(CRAFT_SOUND);

    for (let i = 0; i < toCraft; i++) {
        player.inventory.removeFirst(pure);
    }
    if (toCraft === runesHeld) {
        player.inventory.remove(runeSlot, false);
    } else {
        player.inventory.set(runeSlot, { itemId: runeNeeded, amount: runesHeld - toCraft });
    }
    // One talisman a craft (OSRS wiki: Runecraft)
    player.inventory.remove(talismanSlot, false);
    if (crafted > 0) {
        giveOrDrop(player, { itemId: rune.id, amount: crafted });
        player.skills.addExp(Skill.RUNECRAFTING, rune.xp[here] * crafted);
    }
    player.outgoingPackets.sendUpdateAllWidgetItems(widgets.inventory, player.inventory);
    if (crafted === toCraft) {
        player.sendMessage(`You bind the temple's power into ${made}.`);
    } else if (crafted === 0) {
        player.sendMessage('You fail to bind the runes.');
    } else {
        player.sendMessage(`You partially succeed to bind the temple's power into ${made}.`);
    }
};

export default {
    pluginId: 'rs:runecrafting',
    hooks: [
        {
            type: 'object_interaction',
            objectIds: getEntityIds(altars, 'craftingId'),
            // The Astral altar has a Pray as well, which turns to the Lunar spells (OSRS wiki: Astral Altar); they are not built
            options: 'craft-rune',
            walkTo: true,
            handler: craftRuneAtAltar,
        },
        {
            type: 'item_on_object',
            objectIds: getEntityIds(altars, 'craftingId'),
            walkTo: true,
            handler: craftCombinationRune,
        },
    ],
};
