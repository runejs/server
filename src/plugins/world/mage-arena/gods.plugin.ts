import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem, findShop, widgets } from '@engine/config/config-handler';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import { setEquipRule } from '@engine/world/actor/player/equip-rules';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { setDeathLine, setDropRule, setPickupRule } from '@plugins/items/item-rules';
import { directionOf, onObstacle, pDelay, walkOverTo } from '@plugins/skills/agility/obstacles';
import type { LandscapeObject } from '@runejs/filestore';
import { ArenaStage, arenaStageOf, setArenaStage } from './state';

/**
 * The gods' chamber under the arena, from 2004scape's `mage_arena.rs2`, `chamber.rs2`, `chamber_guardian.rs2` and
 * `god_gear.rs2`, the pool timed as a live OSRS recording has it: the sparkling pools between the cave and the
 * chamber, the three statues that each give their god's cape, the Chamber Guardian who gives the matching staff and
 * then sells more, and the rules of the sacred capes: one at a time, never with another god's staff, and gone if
 * dropped.
 */
const GODS = [
    { name: 'Saradomin', statue: 2873, cape: 'rs:saradomin_cape', staff: 'rs:saradomin_staff' },
    { name: 'Zamorak', statue: 2874, cape: 'rs:zamorak_cape', staff: 'rs:zamorak_staff' },
    { name: 'Guthix', statue: 2875, cape: 'rs:guthix_cape', staff: 'rs:guthix_staff' },
] as const;

const POOLS: Record<number, Position> = {
    // magearena_waterportal1, in the cave, to the chamber
    2878: new Position(2509, 4689, 0),
    // magearena_waterportal2, in the chamber, back
    2879: new Position(2542, 4718, 0),
};

const SMOKEPUFF_DISAPPEAR = 804;
const WATER_SPLASH = 68;
const POOL_PLOP = 1658;
const PRAY = 645;
const SMOKE = 188;
const SMOKE_SOUND = 1930;
const PUT_DOWN = 2739;
// How long a cape the statue gives lies on the ground (2004scape: 50 ticks, as OSRS)
const CAPE_LIES_TICKS = 50;
const SHOP = 'rs:mage_arena_staffs';

const gameId = (key: string): number => findItem(key)!.gameId;
const godOfCape = (itemId: number) => GODS.find(god => gameId(god.cape) === itemId);
const godOfStaff = (itemId: number) => GODS.find(god => gameId(god.staff) === itemId);

/** How many of the item the player has, carried, worn and banked (2004scape's ~obj_gettotal). */
const heldAnywhere = (player: Player, key: string): number => {
    const itemId = gameId(key);
    return [player.inventory, player.equipment, player.bank].reduce(
        (total, container) => total + container.items.reduce((sum, item) => sum + (item?.itemId === itemId ? item.amount : 0), 0),
        0,
    );
};

const hasSacredCape = (player: Player): boolean => GODS.some(god => heldAnywhere(player, god.cape) > 0);

const held = async (player: Player, ticks: number): Promise<boolean> => {
    try {
        await player.delayManager.applyDelay(ticks);
        return true;
    } catch {
        return false;
    }
};

/** The pool's side at which the player is: the middle of it outside, and in the water; and the pool's own middle. It is three tiles by three. */
const sidesOf = (player: Player, { x, y, level }: LandscapeObject): Record<'outside' | 'inside' | 'middle', Position> => {
    const middle = new Position(x + 1, y + 1, level);
    const side = (at: number, from: number): number => (at < from ? -1 : at > from + 2 ? 1 : 0);
    const dx = side(player.position.x, x);
    const dy = dx === 0 ? side(player.position.y, y) : 0;
    const from = (tiles: number): Position => new Position(middle.x + dx * tiles, middle.y + dy * tiles, level);
    return { outside: from(2), inside: from(1), middle };
};
const wayFrom = (from: Position, to: Position) => directionOf(to.x - from.x, to.y - from.y);

const LEAPS_IN = { animation: { id: 741, delay: 5 }, from: 20, to: 35 };
const WADES = { animation: 819, from: 20, to: 40 };

/**
 * A sparkling pool: before the duel is won it only wets the player's boots; after, it carries them between the cave and the chamber, as
 * recorded four times (OSRS 4155 t1693 to t1701, 3344 t3887, t3973 and t4029): a box, a step to the middle of the pool's side as it is clicked
 * away, two ticks on the leap, two more the splash, and two more they are there.
 *
 * UNVERIFIED (SQ-14): when in its tick the leap goes, and all of the wading before the duel is won: Lost City 377's (mage_arena.rs2). The recordings
 * have the player in the middle in the tick of the leap and no more. A film of 2006 or 2007 would settle both.
 */
const stepIntoPool = async (player: Player, pool: LandscapeObject): Promise<void> => {
    const isCarried = arenaStageOf(player) >= ArenaStage.Complete;
    if (
        isCarried &&
        !(await dialogue([player], [text => `You step into the pool of sparkling water. You feel energy rush through your veins.`]))
    ) {
        return;
    }
    const { outside, inside, middle } = sidesOf(player, pool);
    await onObstacle(player, async () => {
        if (!player.position.equals(outside)) {
            await walkOverTo(player, outside);
        }
        player.face(inside, false, false, false);
        if (!isCarried) {
            player.sendMessage('You step into the pool.');
            await pDelay(0);
            player.playAnimation(WADES.animation);
            player.exactMove(outside, WADES.to, wayFrom(outside, inside), false, WADES.from, inside);
            await pDelay(0);
            player.sendMessage('Your boots get wet.');
            await pDelay(0);
            return;
        }
        await pDelay(0);
        player.playAnimation(LEAPS_IN.animation);
        player.exactMove(middle, LEAPS_IN.to, wayFrom(outside, middle), false, LEAPS_IN.from);
        await pDelay(1);
        player.playAnimation(SMOKEPUFF_DISAPPEAR);
        player.playGraphics({ id: WATER_SPLASH, height: 0, delay: 20 });
        player.playSound(POOL_PLOP);
        await pDelay(1);
        player.teleport(POOLS[pool.objectId]);
        player.stopAnimation();
    });
};

/**
 * A god's statue: a player with no sacred cape kneels and chants, and the god's cape appears before them.
 */
const prayAtStatue = async (player: Player, statue: LandscapeObject): Promise<void> => {
    const god = GODS.find(candidate => candidate.statue === statue.objectId)!;
    player.face(new Position(statue.x, statue.y, statue.level));
    if (hasSacredCape(player)) {
        player.playAnimation(PRAY);
        if (await held(player, 2)) {
            await dialogue([player], [text => `You kneel and chant to ${god.name}... ... but there is no response.`]);
        }
        return;
    }
    await dialogue([player], [text => `You kneel and begin to chant to ${god.name}...`]);
    if (arenaStageOf(player) === ArenaStage.Complete) {
        setArenaStage(player, ArenaStage.PrayedAtStatue);
    }
    player.playAnimation(PRAY);
    if (!(await held(player, 2))) {
        return;
    }
    const before = new Position(statue.x, statue.y - 1, statue.level);
    player.instance.spawnWorldItem(gameId(god.cape), before, { owner: player, expires: CAPE_LIES_TICKS });
    player.instance.playGraphic(before, SMOKE, 60, 0);
    player.playSound(SMOKE_SOUND);
    await dialogue([player], [text => 'You feel a rush of energy charge through your veins. Suddenly a cape appears before you.']);
};

const openShop = (player: Player): void => findShop(SHOP)?.open(player);

const sentToTheStatues = [
    player => [Emote.HAPPY, 'Hello my friend, Kolodion sent me down.'],
    guardian => [Emote.ANGRY, 'Sssshhh... the gods are talking. I can hear their whispers.'],
    guardian => [Emote.WONDERING, "Can you hear them adventurer, they're calling you."],
    player => [Emote.WONDERING, 'Erm... ok!'],
    guardian => [Emote.GENERIC, 'Go chant at the statue of the god you most wish to represent in this world, you will be rewarded.'],
    guardian => [Emote.GENERIC, 'Once you are done, come back to me. I shall supply you with a mage staff ready for battle.'],
];

/**
 * The Chamber Guardian: sends a player to the statues, gives one with a god's cape that god's staff, and sells
 * staves to one who has had theirs.
 */
const talkToGuardian: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'guardian' }];
    const stage = arenaStageOf(player);
    const chosen = GODS.find(god => heldAnywhere(player, god.cape) > 0);

    if (stage <= ArenaStage.Complete || (stage === ArenaStage.PrayedAtStatue && !chosen)) {
        await dialogue(participants, sentToTheStatues);
        return;
    }
    if (stage === ArenaStage.PrayedAtStatue && chosen) {
        await dialogue(participants, [
            player => [Emote.GENERIC, 'Hi.'],
            guardian => [Emote.WONDERING, 'Hello adventurer, have you made your choice?'],
            player => [Emote.GENERIC, 'I have.'],
            guardian => [
                Emote.GENERIC,
                'Good, good, I hope you have chosen well. I will now present you with a magic staff. This, along with the cape awarded to you by your chosen god, are all the weapons and armour you will need here.',
            ],
        ]);
        // Into the pack, or onto the floor when it is full
        giveOrDrop(player, { itemId: gameId(chosen.staff), amount: 1 });
        setArenaStage(player, ArenaStage.StaffGiven);
        await dialogue(participants, [item => [chosen.staff, 'The guardian hands you an ornate magic staff.']]);
        return;
    }

    let shop = false;
    await dialogue(participants, [
        player => [Emote.GENERIC, 'Hello again.'],
        guardian => [Emote.WONDERING, 'Hello adventurer, are you looking for another staff?'],
        options => [
            'What do you have to offer?',
            [execute(() => (shop = true))],
            'No thanks.',
            [player => [Emote.GENERIC, 'No thanks.'], guardian => [Emote.GENERIC, 'Well let me know if you need one.']],
            'Tell me what you know about the charge spell.',
            [
                player => [Emote.WONDERING, 'Tell me what you know about the charge spell.'],
                guardian => [
                    Emote.GENERIC,
                    'We believe the spells are gifts from the gods. The charge spell draws even more power from the cosmos.',
                ],
                guardian => [
                    Emote.GENERIC,
                    'While wearing a matching cape and staff it will add 50% more damage to that already caused by battle mage spells for several minutes.',
                ],
                player => [Emote.HAPPY, 'Good stuff.'],
            ],
        ],
    ]);
    if (shop) {
        openShop(player);
    }
};

const tradeWithGuardian: npcInteractionActionHandler = ({ player }) => {
    if (arenaStageOf(player) < ArenaStage.StaffGiven) {
        player.sendMessage('The guardian is deep in concentration.');
        return;
    }
    openShop(player);
};

const DRIVE_APART = 'The conflicting powers of staff and cape drive them apart.';

/**
 * A god's staff is not wielded with another god's cape, nor the cape worn with another god's staff.
 */
setEquipRule('god-capes', (player, item) => {
    const worn = (key: string) => player.equipment.items.some(equipped => equipped?.itemId === gameId(key));
    const staffGod = godOfStaff(item.gameId);
    if (staffGod && GODS.some(god => god !== staffGod && worn(god.cape))) {
        return ['You may not wield this staff whilst wearing the cape of another god.', DRIVE_APART];
    }
    const capeGod = godOfCape(item.gameId);
    if (capeGod && GODS.some(god => god !== capeGod && worn(god.staff))) {
        return ['You may not wear this cape whilst wielding the staff of another god.', DRIVE_APART];
    }
    return undefined;
});

const reclaimed = (god: { name: string }): string => `${god.name} reclaims the cape as it touches the ground.`;

/** Lost in death too (Lost City 377, player/scripts/death.rs2, lose_cape_message). */
setDeathLine('god-capes', item => {
    const god = godOfCape(item.itemId);
    return god ? reclaimed(god) : undefined;
});

/**
 * A sacred cape dropped is reclaimed by its god as it touches the ground.
 */
setDropRule('god-capes', (player, item, slot) => {
    const god = godOfCape(item.itemId);
    if (!god) {
        return false;
    }
    player.inventory.remove(slot);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, slot, null);
    player.playSound(PUT_DOWN);
    player.sendMessage(reclaimed(god));
    return true;
});

/**
 * One sacred cape at a time.
 */
setPickupRule('god-capes', (player, itemId) =>
    godOfCape(itemId) && hasSacredCape(player)
        ? ['You may only possess one sacred cape at a time.', 'The conflicting powers of the capes drive them apart.']
        : undefined,
);

const pool: objectInteractionActionHandler = ({ player, object }) => void stepIntoPool(player, object);
const statue: objectInteractionActionHandler = ({ player, object }) => void prayAtStatue(player, object);

const plugin: ContentPlugin = {
    pluginId: 'rs:mage_arena_gods',
    hooks: [
        { type: 'object_interaction', objectIds: ['rs:object/2878', 'rs:object/2879'], options: 'step-into', walkTo: true, handler: pool },
        { type: 'object_interaction', objectIds: GODS.map(god => god.statue), options: 'pray at', walkTo: true, handler: statue },
        {
            type: 'npc_interaction',
            npcs: 'rs:chamber_guardian',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToGuardian,
        },
        { type: 'npc_interaction', npcs: 'rs:chamber_guardian', options: 'trade', walkTo: true, handler: tradeWithGuardian },
    ],
};

export default plugin;
