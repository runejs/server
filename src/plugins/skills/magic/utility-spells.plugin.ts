import type { buttonActionHandler } from '@engine/action/pipe/button.action';
import type { MagicOnItemAction } from '@engine/action/pipe/magic-on-item.action';
import type { MagicOnObjectAction } from '@engine/action/pipe/magic-on-object.action';
import type { MagicOnWorldItemAction } from '@engine/action/pipe/magic-on-world-item.action';
import { skillTurnTaken } from '@engine/action/pipe/skill-turn.action';
import { findItem, widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { tabIndex } from '@engine/interface/interface-state';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import type { Position } from '@engine/world/position';
import { type CombatSpell, canCast, consumeRunes, runesSpent } from '@plugins/combat/core/spells';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { pickupRefused, staysWithPlayer } from '@plugins/items/item-rules';
import { isTrailItem } from '@plugins/minigames/treasure-trails/scrolls';
import { displayTeaGuarded } from '@plugins/npcs/varrock/display-tea';
import * as data from '../../../../data/config/utility-spells.json';
import { type CastAs, type ItemSpell, bonesSpellTakenOver, itemSpellTakenOver } from './item-spell-rules';
import { type Grab, grabTakenOver } from './telegrab-rules';

/**
 * The standard spellbook's spells that are not for fighting: alchemy, enchanting jewellery, Superheat Item,
 * Telekinetic Grab, charging orbs and Bones to Bananas (data/config/utility-spells.json, from Lost City 377). Each
 * checks its level and runes as a combat spell does (a staff supplying its element), and spends them as one.
 */

interface Convert {
    from: string | null;
    to: string;
    animation: number;
    graphic: number;
    sound: string;
}

interface UtilitySpell {
    key: string;
    button: number;
    level: number;
    runes: Record<string, number>;
    experience: number;
    converts?: Convert[];
    obelisk?: string;
    wrongItem?: string;
    unstrung?: { item: string; message: string };
}

const spells = data.spells as unknown as Record<string, UtilitySpell>;
const SPELLBOOK = data.widget;
const show = data.presentation;
/** The height of a cast graphic over the caster (2004Scape's spotanim_pl(…, 92, 0)). */
const CAST_HEIGHT = 92;

/** The spell as the combat code's rune and level checks read one. */
const asCast = (spell: UtilitySpell): CombatSpell =>
    ({
        key: spell.key,
        name: spell.key,
        button: spell.button,
        level: spell.level,
        runes: spell.runes,
        experience: spell.experience,
        graphics: { impact: -1 },
    }) as CombatSpell;

/** The cast as it shows: the caster's animation, the graphic over them, the sound. */
const castLook = (player: Player, animation: number, graphic: number, sound: string | number, soundDelay = 0): void => {
    player.playAnimation(animation);
    player.playGraphics({ id: graphic, height: CAST_HEIGHT });
    player.playSound(sound, 1, soundDelay);
};

/** A spell cast: its runes spent, its XP given, and its look. */
const cast = (player: Player, spell: UtilitySpell, animation: number, graphic: number, sound: string | number, soundDelay = 0): void => {
    consumeRunes(player, asCast(spell));
    player.skills.addExp('magic', spell.experience);
    castLook(player, animation, graphic, sound, soundDelay);
};

/**
 * Back to the spellbook, the open interface closed: Lost City's if_settabactive(^tab_magic) at the start of the
 * cast ("osrs sets tab back no matter what") and its if_close.
 */
const backToSpellbook = (player: Player): void => {
    player.interfaceState.closeAllSlots();
    player.outgoingPackets.setCurrentTab(tabIndex.spells);
};

/**
 * The cast's p_delay(n): the caster is held, and a click while held is dropped. From a click (between ticks) that is
 * n + 2 ticks to the next cast: 3 for p_delay(1), 5 for High Alchemy's p_delay(3), as recorded.
 */
const pause = (player: Player, pDelay: number): void => {
    void player.delayManager.scriptDelay(pDelay);
};

/** The spell as a rule has it cast. */
const castAs = (spell: UtilitySpell, { experience = spell.experience, runeless = false }: CastAs = {}): UtilitySpell => ({
    ...spell,
    experience,
    runes: runeless ? {} : spell.runes,
});

/** What is seen and heard of a cast; `soundDelay` is how many client cycles into it. */
interface Look {
    animation: number;
    graphic: number;
    sound: string | number;
    soundDelay?: number;
}

/** The spell as a rule is given it: to ask for, and to cast with its look. */
const forRule = (player: Player, spell: UtilitySpell, look: Look, pDelay: number): Pick<ItemSpell, 'spell' | 'canCast' | 'cast'> => ({
    spell: spell.key,
    canCast: as => canCast(player, asCast(castAs(spell, as))),
    cast: as => {
        cast(player, castAs(spell, as), look.animation, look.graphic, look.sound, look.soundDelay);
        skillTurnTaken(player, { work: 'spells' });
        pause(player, pDelay);
    },
});

/** Whether content deals with the spell on this item itself. */
const takenOver = ({ player, item, itemSlot }: MagicOnItemAction, spell: UtilitySpell, look: Look, pDelay: number): boolean =>
    itemSpellTakenOver(player, { ...forRule(player, spell, look, pDelay), item, slot: itemSlot });

const keyOf = (itemId: number): string => findItem(itemId)?.key ?? '';

/** What the game says to a spell cast on an item it is not for, or undefined: the quests' things, a pet. */
const refusalOf = (refusals: { items: string[]; line: string }[], itemId: number): string | undefined =>
    refusals.find(({ items }) => items.some(key => gameId(key) === itemId))?.line;

/** The runes a spell needs, counted with the one being spent on it (alchemy on the very runes it takes). */
const enoughLeftWith = (player: Player, spell: UtilitySpell, itemId: number): boolean => {
    const rune = findItem(itemId);
    const spent = runesSpent(player, asCast(spell)).get(itemId) ?? 0;
    if (rune && spent > 0 && player.inventory.amount(itemId) - spent < 1) {
        player.sendMessage(`You do not have enough ${rune.name.replace(/ rune$/, '')} Runes to cast this spell.`);
        return false;
    }
    return true;
};

/** Low and High Level Alchemy: the item into four or six tenths of its value in coins. */
const alchemy =
    (spell: UtilitySpell, share: number, look: Look, pDelay: number) =>
    (action: MagicOnItemAction): void => {
        const { player, item, itemSlot } = action;
        backToSpellbook(player);
        if (takenOver(action, spell, look, pDelay) || !canCast(player, asCast(spell)) || !enoughLeftWith(player, spell, item.itemId)) {
            return;
        }
        if (item.itemId === gameId('rs:coins')) {
            player.sendMessage('Coins are already made of gold.');
            return;
        }
        const refusal = refusalOf(data.refusals.alchemy, item.itemId);
        if (refusal) {
            player.sendMessage(refusal);
            return;
        }
        if (staysWithPlayer(player, item.itemId)) {
            return;
        }
        const value = findItem(item.itemId)?.value ?? 0;
        const coins = Math.max(Math.floor((value * share) / 10), 1);
        cast(player, spell, look.animation, look.graphic, look.sound, look.soundDelay);
        if (item.amount > 1) {
            player.inventory.set(itemSlot, { ...item, amount: item.amount - 1 });
        } else {
            player.removeItem(itemSlot);
        }
        giveOrDrop(player, { itemId: gameId('rs:coins'), amount: coins });
        // An event comes beside a spell that has been cast, and stops none
        skillTurnTaken(player, { work: 'spells' });
        pause(player, pDelay);
    };

/** An enchantment's p_delay: three ticks from cast to cast, as recorded (OSRS 1757). */
const ENCHANT_DELAY = 1;

/** The enchantments: a ring or strung amulet of the spell's gem into its enchanted kind. */
const enchant =
    (spell: UtilitySpell) =>
    (action: MagicOnItemAction): void => {
        const { player, item, itemSlot } = action;
        backToSpellbook(player);
        // Its ring's look, for what else content has it cast on
        if (takenOver(action, spell, spell.converts![0], ENCHANT_DELAY) || !canCast(player, asCast(spell))) {
            return;
        }
        const key = keyOf(item.itemId);
        const convert = spell.converts?.find(each => each.from === key);
        if (!convert) {
            if (spell.unstrung && spell.unstrung.item === key) {
                player.sendMessage(spell.unstrung.message);
            }
            if (spell.wrongItem) {
                player.sendMessage(spell.wrongItem);
            }
            return;
        }
        const name = (findItem(item.itemId)?.name ?? '').toLowerCase();
        player.inventory.set(itemSlot, { itemId: gameId(convert.to), amount: 1 });
        cast(player, spell, convert.animation, convert.graphic, convert.sound);
        player.sendMessage(
            key === 'rs:dragonstone_ammy:1702'
                ? 'You successfully enchant the dragonstone amulet.'
                : `You successfully enchant the ${name}.`,
        );
        skillTurnTaken(player, { work: 'spells' });
        pause(player, ENCHANT_DELAY);
    };

type SuperheatBar = { level: number; xp: number; ingredients: [string, number][]; missing?: string };
const superheatBars = show.superheat.bars as unknown as Record<string, SuperheatBar>;
const smeltsTo = show.superheat.smeltsTo as Record<string, string>;
/** What the heat only changes: bones. */
const heats = show.superheat.heats as unknown as Record<string, { to: string; skill: SkillName; xp: number } | undefined>;

/**
 * Superheat Item (Lost City 377's superheat.rs2): an ore, with its coal, into a bar on the spot, with the Smithing XP.
 *
 * UNVERIFIED (QE-5): that it does nothing to blurite, which Lost City's list cannot have: its game of May 2006 had no blurite bar. A film of
 * 2006-07 of the spell cast on the ore would settle it.
 */
const superheat =
    (spell: UtilitySpell) =>
    ({ player, item, itemSlot }: MagicOnItemAction): void => {
        backToSpellbook(player);
        if (!canCast(player, asCast(spell))) {
            return;
        }
        const ore = keyOf(item.itemId);
        if (ore === show.superheat.elementalOre.item) {
            player.sendMessage(show.superheat.elementalOre.message);
            return;
        }
        const heated = heats[ore];
        if (heated) {
            cast(player, spell, show.superheat.animation, show.superheat.graphic, show.superheat.sound);
            player.inventory.set(itemSlot, { itemId: gameId(heated.to), amount: 1 });
            player.skills.addExp(heated.skill, heated.xp);
            pause(player, 1);
            return;
        }
        let barKey = smeltsTo[ore];
        if (!barKey) {
            player.playSound(show.superheat.failSound);
            player.playGraphics({ id: show.superheat.failGraphic, height: CAST_HEIGHT });
            player.sendMessage('You need to cast superheat item on ore.');
            return;
        }
        // Iron with more than one coal to hand, and Smithing 30, goes to steel
        const { steel } = show.superheat;
        if (
            ore === 'rs:iron_ore' &&
            player.inventory.amount(gameId('rs:coal')) > steel.coalMoreThan &&
            player.skills.getLevel('smithing') >= steel.level
        ) {
            barKey = 'rs:steel_bar';
        }
        const bar = superheatBars[barKey];
        // The bar's name without " bar", as the game names it: "Mithril"
        const metal = (findItem(barKey)?.name ?? '').replace(/ bar$/, '');
        if (player.skills.getLevel('smithing') < bar.level) {
            player.sendMessage(`You need a smithing level of at least ${bar.level} to smelt ${metal}.`);
            return;
        }
        if (bar.ingredients.some(([key, count]) => player.inventory.amount(gameId(key)) < count)) {
            if (bar.missing) {
                player.sendMessage(bar.missing);
            }
            return;
        }
        cast(player, spell, show.superheat.animation, show.superheat.graphic, show.superheat.sound);
        const { goldsmithing } = show.superheat;
        const xp =
            barKey === goldsmithing.bar && player.isItemEquipped(gameId(goldsmithing.gauntlets)) ? bar.xp * goldsmithing.times : bar.xp;
        player.skills.addExp('smithing', xp);
        for (const [key, count] of bar.ingredients) {
            for (let taken = 0; taken < count; taken++) {
                player.removeFirstItem(gameId(key));
            }
        }
        player.giveItem(barKey);
        skillTurnTaken(player, { work: 'spells' });
        pause(player, 1);
    };

/**
 * How far Telekinetic Grab reaches, with the item in sight (Lost City's approach to an op on a ground item): from farther the
 * player walks nearer first.
 */
const TELEGRAB_RANGE = 10;

/**
 * How the grab is heard at the item, by everybody that near, in the tick of the cast: 16 of 16 recorded in OSRS (cap1108, cap1788 and
 * cap91), with `telegrab_cast_and_fire` to the caster. Lost City 377 has `telegrab_all` instead, which no recording has.
 */
const GRAB_HEARD = { radius: 10, delay: 3 };

/** Casts the grab at a tile, for its runes; gives how many client cycles it is on its way there. It is heard there after `heardAfter` ticks. */
const sendGrab = (player: Player, spell: UtilitySpell, to: Position, heardAfter?: (cycles: number) => number): number => {
    const look = show.telegrab;
    // The cast stops the walk the client set out on towards the item (2004Scape's p_stopaction)
    player.walkingQueue.clear();
    consumeRunes(player, asCast(spell));
    castLook(player, look.animation, look.graphic, look.sound);
    // 2004Scape's coord_projectile(…, 35, 0, 48, 16, -2, 64, 10): leaves after 48 cycles, ten a tile in flight
    const distance = Math.max(Math.abs(to.x - player.position.x), Math.abs(to.y - player.position.y));
    const duration = 48 + (-2 + distance * 10);
    const { radius, delay } = GRAB_HEARD;
    activeWorld.playLocationSound(to, player.instance.instanceId, look.hitSound, 1, radius, radius, heardAfter?.(duration) ?? delay);
    for (const viewer of activeWorld.findNearbyPlayers(player.position, 32, player.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            player.position,
            to.x - player.position.x,
            to.y - player.position.y,
            look.projectile,
            35,
            0,
            duration,
            0,
            48,
            16,
            64,
        );
        viewer.outgoingPackets.sendStationaryGraphic(to, look.impact, 0, duration);
    }
    return duration;
};

/** Telekinetic Grab: the spell flies to the item and brings it back, if it is still there when it lands. */
const telegrab =
    (spell: UtilitySpell) =>
    async ({ player, worldItem }: MagicOnWorldItemAction): Promise<void> => {
        if (!canCast(player, asCast(spell)) || skillTurnTaken(player, { work: 'spells' })) {
            return;
        }
        if (displayTeaGuarded(player, worldItem.itemId)) {
            return;
        }
        const refusal = refusalOf(data.refusals.telegrab, worldItem.itemId);
        if (refusal) {
            player.sendMessage(refusal);
            return;
        }
        // Lost City 377's telegrab.rs2 has the same line for a second clue scroll as its pick-up
        if (isTrailItem(worldItem.itemId) && pickupRefused(player, worldItem)) {
            return;
        }
        const cast: Grab['cast'] = heardAfter => sendGrab(player, spell, worldItem.position, heardAfter);
        if (grabTakenOver(player, worldItem, { cast, experience: spell.experience })) {
            return;
        }
        const details = findItem(worldItem.itemId);
        if (player.inventory.isFull() && !(details?.stackable && player.inventory.has(worldItem.itemId))) {
            player.sendMessage("You don't have enough inventory space to hold that item.");
            return;
        }
        // The runes go now, the XP when the spell lands (2004Scape's give_spell_xp after the p_delay)
        sendGrab(player, spell, worldItem.position);
        try {
            await player.delayManager.scriptDelay(2);
        } catch {
            // Left the world: the item stays where it is
            return;
        }
        player.skills.addExp('magic', spell.experience);
        if (!worldItem.instance || worldItem.removed) {
            player.sendMessage("Too late - it's gone!");
            pause(player, 1);
            return;
        }
        const added = player.inventory.add({
            itemId: worldItem.itemId,
            amount: worldItem.amount,
            ...(worldItem.data ? { data: worldItem.data } : {}),
        });
        // UNVERIFIED (MR-22): that it stays where it lies when the pack has filled while the spell flew. Lost City's engine would
        // lose it; a recording of it would settle what the game did
        if (added) {
            worldItem.instance.despawnWorldItem(worldItem);
            player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, added.slot, added.item);
            worldItem.onTaken?.(player);
        }
        pause(player, 1);
    };

/** Charging an orb: cast on the obelisk of its element, an unpowered orb in the pack. */
const chargeOrb =
    (spell: UtilitySpell) =>
    ({ player, object }: MagicOnObjectAction): void => {
        if (!player.hasItemInInventory('rs:unpowered_orb')) {
            player.sendMessage('You must be holding an orb to enchant it.');
            return;
        }
        if (!canCast(player, asCast(spell))) {
            return;
        }
        if (spell.obelisk !== `rs:object/${object.objectId}`) {
            const element = spell.key.replace('rs:charge_', '').replace('_orb', '');
            player.sendMessage(`This spell needs to be cast on ${/^[ae]/.test(element) ? 'an' : 'a'} ${element} obelisk.`);
            return;
        }
        if (skillTurnTaken(player, { work: 'spells' })) {
            return;
        }
        const convert = spell.converts![0];
        player.removeFirstItem('rs:unpowered_orb');
        player.giveItem(convert.to);
        cast(player, spell, convert.animation, convert.graphic, convert.sound);
        pause(player, 2);
    };

/** Bones to Bananas' p_delay. */
const BONES_DELAY = 2;

/** Whether there are bones to turn; told so when there are none. */
const holdsBones = (player: Player): boolean => {
    const holds = player.inventory.has(gameId('rs:bones'));
    if (!holds) {
        player.sendMessage("You aren't holding any bones!");
    }
    return holds;
};

/** Every bone held into the spell's fruit, with its look: false when there is none. */
const turnBones = (player: Player, { converts }: UtilitySpell): boolean => {
    if (!holdsBones(player)) {
        return false;
    }
    const { to, animation, graphic, sound } = converts![0];
    for (const slot of player.inventory.findAll(gameId('rs:bones'))) {
        player.inventory.set(slot, { itemId: gameId(to), amount: 1 });
    }
    castLook(player, animation, graphic, sound);
    return true;
};

/** The first piece of jewellery held that the spell is for, enchanted, with the spell's look: false when there is none. */
const enchantOne = (player: Player, { converts }: UtilitySpell): boolean => {
    const convert = converts!.find(({ from }) => player.inventory.has(gameId(from!)));
    if (!convert) {
        return false;
    }
    player.inventory.set(player.inventory.findIndex(gameId(convert.from!)), { itemId: gameId(convert.to), amount: 1 });
    castLook(player, convert.animation, convert.graphic, convert.sound);
    return true;
};

/**
 * A spell out of a tablet: no level, no runes, no experience, and gone only if it did something.
 */
export const releaseSpell = (player: Player, key: string): boolean =>
    spells[key].converts![0].from === null ? turnBones(player, spells[key]) : enchantOne(player, spells[key]);

/** Such a spell as it is put into a tablet: what it asks for, and its experience. */
export const spellForTablet = (key: string): { cast: CombatSpell; experience: number; unlock?: string } => {
    const spell = spells[key] as UtilitySpell & { unlock?: string };
    return { cast: asCast(spell), experience: spell.experience, unlock: spell.unlock };
};

/** Bones to Bananas: every bone held into a banana. */
const bonesToBananas =
    (spell: UtilitySpell): buttonActionHandler =>
    ({ player }) => {
        // A held player's click is dropped, as for the spells cast on something
        if (player.delayManager.isDelayed()) {
            return;
        }
        // Bones to Peaches is bought at the Mage Training Arena.
        // UNVERIFIED (MF-17): until it is bought nothing is said; no source has the refusal
        const unlock = (spell as UtilitySpell & { unlock?: string }).unlock;
        if (unlock && !player.savedMetadata[unlock]) {
            return;
        }
        const convert = spell.converts![0];
        if (bonesSpellTakenOver(player, forRule(player, spell, convert, BONES_DELAY)) || !canCast(player, asCast(spell))) {
            return;
        }
        if (!holdsBones(player) || skillTurnTaken(player, { work: 'spells' })) {
            return;
        }
        turnBones(player, spell);
        consumeRunes(player, asCast(spell));
        player.skills.addExp('magic', spell.experience);
        pause(player, BONES_DELAY);
    };

type BoltEnchantment = (typeof data.enchantBolts.bolts)[number];
const bolts = data.enchantBolts;

/** The spell as combat's rune check reads one, for a bolt's enchantment. */
const boltSpell = (bolt: BoltEnchantment): UtilitySpell => ({
    key: `rs:enchant_bolt_${bolt.name}`,
    button: bolts.spellButton,
    level: bolt.level,
    runes: Object.fromEntries(Object.entries(bolt.runes).filter((entry): entry is [string, number] => entry[1] !== undefined)),
    experience: bolt.experience,
});

/** Enchant Crossbow Bolt: its screen (432), every bolt listed with its level (the 435's). */
const openBoltEnchanting: buttonActionHandler = ({ player }) => {
    player.interfaceState.openWidget(bolts.screen, { slot: 'screen' });
};

/**
 * A bolt on the screen: up to ten of them enchanted for the runes, 4462, 759 at the feet, enchanted_tipping and
 * 'The magic of the runes coaxes out the true nature of the gem tips.' (recorded), three ticks to the next cast.
 */
const enchantBolts =
    (bolt: BoltEnchantment): buttonActionHandler =>
    ({ player }) => {
        if (player.delayManager.isDelayed()) {
            return;
        }
        const spell = boltSpell(bolt);
        if (!canCast(player, asCast(spell))) {
            return;
        }
        const from = gameId(bolt.from);
        const held = player.inventory.amount(from);
        if (held < 1) {
            return;
        }
        const count = Math.min(held, bolts.perCast);
        consumeRunes(player, asCast(spell));
        let left = count;
        for (const slot of player.inventory.findAll(from)) {
            const stack = player.inventory.items[slot]!;
            const taken = Math.min(stack.amount, left);
            player.inventory.set(slot, stack.amount > taken ? { itemId: from, amount: stack.amount - taken } : null);
            left -= taken;
            if (left === 0) {
                break;
            }
        }
        // UNVERIFIED (FP-1): with no room they fall at the feet, Lost City's engine rule; it has no script for this spell. A
        // recording of a cast with a full pack would settle it.
        giveOrDrop(player, { itemId: gameId(bolt.to), amount: count });
        player.skills.addExp('magic', bolt.experience);
        player.playAnimation(bolts.animation);
        player.playGraphics({ id: bolts.graphic, delay: 0, height: bolts.graphicHeight });
        player.playSound(bolts.sound);
        player.sendMessage(bolts.message);
        pause(player, bolts.pDelay);
    };

const on = (spell: UtilitySpell, handler: (action: MagicOnItemAction) => void) => ({
    type: 'magic_on_item',
    widgetIds: [SPELLBOOK],
    buttonIds: [spell.button],
    handler,
});

const enchantments = [
    'rs:enchant_level1',
    'rs:enchant_level2',
    'rs:enchant_level3',
    'rs:enchant_level4',
    'rs:enchant_level5',
    'rs:enchant_level6',
];
const orbs = ['rs:charge_water_orb', 'rs:charge_earth_orb', 'rs:charge_fire_orb', 'rs:charge_air_orb'];

export default {
    pluginId: 'rs:utility_spells',
    hooks: [
        on(spells['rs:low_alch'], alchemy(spells['rs:low_alch'], 4, show.lowAlchemy, 1)),
        on(spells['rs:high_alch'], alchemy(spells['rs:high_alch'], 6, show.highAlchemy, 3)),
        on(spells['rs:superheat'], superheat(spells['rs:superheat'])),
        ...enchantments.map(key => on(spells[key], enchant(spells[key]))),
        {
            type: 'magic_on_world_item',
            widgetIds: [SPELLBOOK],
            buttonIds: [spells['rs:telegrab'].button],
            approachRange: TELEGRAB_RANGE,
            handler: telegrab(spells['rs:telegrab']),
        },
        ...orbs.map(key => ({
            type: 'magic_on_object',
            widgetIds: [SPELLBOOK],
            buttonIds: [spells[key].button],
            walkTo: true,
            handler: chargeOrb(spells[key]),
        })),
        {
            type: 'button',
            widgetId: SPELLBOOK,
            buttonIds: [spells['rs:bones_to_bananas'].button],
            handler: bonesToBananas(spells['rs:bones_to_bananas']),
        },
        {
            type: 'button',
            widgetId: SPELLBOOK,
            buttonIds: [spells['rs:bones_to_peaches'].button],
            handler: bonesToBananas(spells['rs:bones_to_peaches']),
        },
        { type: 'button', widgetId: SPELLBOOK, buttonIds: [bolts.spellButton], handler: openBoltEnchanting },
        ...bolts.bolts.map(bolt => ({ type: 'button', widgetId: bolts.screen, buttonIds: [bolt.button], handler: enchantBolts(bolt) })),
    ],
} as ContentPlugin;
