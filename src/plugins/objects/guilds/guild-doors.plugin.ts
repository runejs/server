import { type ObjectRef, objectNumber } from '@engine/action/hook/hook-refs';
import type { ObjectInteractionActionHook, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { Emote, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { soundIds } from '@engine/world/config/sound-ids';
import { Position } from '@engine/world/position';
import { doorCloseOffset, doorOpenOffset, onDoorAxis, swingDoor, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';

/**
 * The guilds' doors, as 2004Scape's scripts have them (crafting_guild.rs2, cooking_guild.rs2, fishing_guild.rs2,
 * champions_guild.rs2, mining_guild.rs2, ranging_guild_door.rs2, magic_guild.rs2): each lets a player through who meets the guild's requirement, and has its
 * guild's keeper say why not otherwise. None waits the arrive delay, so each answers the tick after the player's last
 * step, as live OSRS's walk-through guild doors do (+1, rune-js-research's ARRIVE-TIMING.md).
 */

/** The leaves the doors swing open to (2004Scape's next_loc_stage): desertdoor_inactive and poordoor. */
const DESERT_DOOR_LEAF = 1532;
const POOR_DOOR_LEAF = 1535;

const CRAFTING_GUILD_DOOR = 'rs:object/2647';
const COOKS_GUILD_DOOR = 'rs:object/2712';
const FISHING_GUILD_DOOR = 'rs:object/2025';
const CHAMPIONS_GUILD_DOOR = 'rs:object/1805';
const MINING_GUILD_DOOR = 'rs:object/2112';
const MINING_GUILD_LADDER = 'rs:object/2113';
const RANGING_GUILD_DOOR = 'rs:object/2514';
/** The Magic Guild's double doors, and the leaves they swing open to (opencastledoubledoorl, doubledoorhingel). */
const MAGIC_GUILD_LEFT = 'rs:object/1600';
const MAGIC_GUILD_RIGHT = 'rs:object/1601';
const MAGIC_GUILD_LEAVES: Record<string, number> = { [MAGIC_GUILD_LEFT]: 1522, [MAGIC_GUILD_RIGHT]: 1523 };

const MASTER_CRAFTER = 805;
const HEAD_CHEF = 847;
const MASTER_FISHER = 308;
const GUILD_MASTER = 198;
const MINING_GUILD_DWARF = 382;
const RANGING_GUILD_DOORMAN = 679;
const GUILD_WIZARD = 462;

/** How far away a guild wizard still answers for the Magic Guild's doors (2004Scape's npc_find, 14). */
const GUILD_WIZARD_REACH = 14;
/** A player entering from off the doorway is put in it and held there p_delay(1), two ticks, first. */
const ONTO_DOOR_TICKS = 2;

/** How far away the doorman still answers for his door (2004Scape's npc_find, 5). */
const DOORMAN_REACH = 5;

/** How far away the Master Fisher still answers for his door (2004Scape's npc_find, 10). */
const MASTER_FISHER_REACH = 10;

/** The climb down the Mining Guild's ladder: the reach for it, held a tick (2004Scape's ~climb_ladder). */
const REACH_FOR_LADDER = 828;
const CLIMB_TICKS = 1;
/** The guild lies 6400 tiles north of the ladder down to it. */
const UNDERGROUND_OFFSET = 6400;

/** A keeper's line with their face, named as the script names them, wherever they stand (chatnpc_specific). */
const keeperSays = (player: Player, npc: number, name: string | undefined, emote: Emote, text: string) =>
    dialogue([player, { npc, key: 'keeper', name }], [keeper => [emote, text]]);

const nearby = (player: Player, npcId: number, distance: number): Npc | undefined =>
    activeWorld.npcList.find(
        npc =>
            npc?.id === npcId &&
            npc.instance === player.instance &&
            npc.position.level === player.position.level &&
            Math.max(Math.abs(npc.position.x - player.position.x), Math.abs(npc.position.y - player.position.y)) <= distance,
    );

const craftingGuild: objectInteractionActionHandler = async ({ player, object }) => {
    if (!onDoorAxis(player, object)) {
        await walkThroughDoor(player, object, DESERT_DOOR_LEAF, false);
        return;
    }
    if (player.skills.getLevel(Skill.CRAFTING) < 40) {
        await keeperSays(
            player,
            MASTER_CRAFTER,
            undefined,
            Emote.GENERIC,
            'Sorry only experienced craftsmen are allowed in here. You must be level 40 or above to enter.',
        );
        return;
    }
    const apron = gameId('rs:brown_apron');
    if (!player.isItemEquipped(apron)) {
        await dialogue(
            [player, { npc: MASTER_CRAFTER, key: 'keeper' }],
            [
                keeper => [Emote.GENERIC, "Where's your brown apron? You can't come in here unless you're wearing one."],
                ...(player.inventory.has(apron) ? [] : [(player: Player) => [Emote.GENERIC, "Err... I haven't got one."]]),
            ],
        );
        return;
    }
    await walkThroughDoor(player, object, DESERT_DOOR_LEAF, true);
    await keeperSays(player, MASTER_CRAFTER, undefined, Emote.GENERIC, 'Welcome to the Guild of Master Craftsmen.');
};

const cooksGuild: objectInteractionActionHandler = async ({ player, object }) => {
    const inside = onDoorAxis(player, object);
    if (!inside) {
        const hat = player.isItemEquipped(gameId('rs:chef_s_hat'));
        if (player.skills.getLevel(Skill.COOKING) < 32) {
            player.sendMessage("You need a cooking level of 32 to enter the Chef's Guild.");
            const comeBack = hat ? '' : " and come back wearing a chef's hat";
            await keeperSays(
                player,
                HEAD_CHEF,
                'Head chef',
                Emote.GENERIC,
                `Sorry. Only the finest chefs are allowed in here. Get your cooking level up to 32${comeBack}.`,
            );
            return;
        }
        if (!hat) {
            await keeperSays(
                player,
                HEAD_CHEF,
                'Head chef',
                Emote.GENERIC,
                "You can't come in here unless you're wearing a chef's hat, or something like that.",
            );
            return;
        }
    }
    await walkThroughDoor(player, object, POOR_DOOR_LEAF, inside);
};

const fishingGuild: objectInteractionActionHandler = async ({ player, object }) => {
    const inside = onDoorAxis(player, object);
    if (!inside && player.skills.getLevel(Skill.FISHING) < 68) {
        const fisher = nearby(player, MASTER_FISHER, MASTER_FISHER_REACH);
        if (fisher) {
            await dialogue(
                [player, { npc: fisher, key: 'fisher' }],
                [fisher => [Emote.HAPPY, 'Hello, only the top fishers are allowed in here, you need a fishing level of 68 to enter.']],
            );
        }
        return;
    }
    await walkThroughDoor(player, object, POOR_DOOR_LEAF, inside);
};

const championsGuild: objectInteractionActionHandler = async ({ player, object }) => {
    if (player.getQuestPoints() < 32) {
        player.sendMessage("The door won't open - you need at least 32 Quest Points.");
        await keeperSays(player, GUILD_MASTER, 'Guild master', Emote.ANGRY, 'You have not proved yourself worthy to enter here yet.');
        return;
    }
    const entering = onDoorAxis(player, object);
    await walkThroughDoor(player, object, POOR_DOOR_LEAF, entering);
    if (entering) {
        await keeperSays(
            player,
            GUILD_MASTER,
            'Guild master',
            Emote.HAPPY,
            'Greetings bold adventurer. Welcome to the guild of Champions.',
        );
    }
};

/** Whether the player may go into the Mining Guild, the dwarf saying why not if they may not. */
const mayMine = async (player: Player): Promise<boolean> => {
    if (player.skills.getLevel(Skill.MINING) >= 60) {
        return true;
    }
    await dialogue(
        [player, { npc: MINING_GUILD_DWARF, key: 'dwarf', name: 'Dwarf' }],
        [
            dwarf => [Emote.GENERIC, "Sorry, but you're not experienced enough to go in there."],
            text => 'You need a Mining level of 60 to access the Mining Guild.',
        ],
    );
    return false;
};

const miningGuildDoor: objectInteractionActionHandler = async ({ player, object }) => {
    if (await mayMine(player)) {
        await walkThroughDoor(player, object, DESERT_DOOR_LEAF, onDoorAxis(player, object));
    }
};

/** The level is checked before the arrive delay, the climb after it (2004Scape's loc_2113). */
const miningGuildLadder: objectInteractionActionHandler = async details => {
    const { player } = details;
    if (!(await mayMine(player))) {
        return;
    }
    await details.arriveDelay?.();
    player.playAnimation(REACH_FOR_LADDER);
    await player.delayManager.applyDelay(CLIMB_TICKS);
    const { x, y, level } = player.position;
    player.teleport(new Position(x, y + UNDERGROUND_OFFSET, level));
};

/**
 * 2004Scape's ~forcemove: the player stepped a tile a tick, straight or diagonally, until they stand on `to`.
 */
const stepTo = async (player: Player, to: Position): Promise<void> => {
    while (!player.position.equals(to)) {
        const { x, y, level } = player.position;
        player.teleport(new Position(x + Math.sign(to.x - x), y + Math.sign(to.y - y), level));
        await player.delayManager.applyDelay(1);
    }
};

/**
 * The Ranging Guild's diagonal door (2004Scape's loc_2514): the player is stepped to the door's corner on their
 * side, and goes two tiles across as it swings, leaving to the north-west, entering to the south-east. Only a ranger
 * of 40 goes in; the doorman says so when he is near.
 */
const rangingGuild: objectInteractionActionHandler = async ({ player, object }) => {
    const leaving = player.position.x > object.x || player.position.y < object.y;
    if (!leaving && player.skills.getLevel(Skill.RANGED) < 40) {
        const doorman = nearby(player, RANGING_GUILD_DOORMAN, DOORMAN_REACH);
        if (doorman) {
            await dialogue(
                [player, { npc: doorman, key: 'doorman' }],
                [doorman => [Emote.GENERIC, "Hey you can't come in here. You must be a level 40 ranger to enter."]],
            );
        }
        return;
    }
    const across = leaving ? -2 : 2;
    player.playSound(soundIds.openDoor, 7);
    await stepTo(player, new Position(object.x - across / 2, object.y + across / 2, object.level));
    void swingDoor(player.instance, object, DESERT_DOOR_LEAF);
    const { x, y, level } = player.position;
    player.teleport(new Position(x + across, y - across, level));
};

/**
 * The Magic Guild's double doors (2004Scape's open_mageguild_door and ~open_and_close_double_door2): only a mage of
 * 66 goes in, a guild wizard saying so when one is near, and both leaves swing as the player goes through.
 */
const magicGuild: objectInteractionActionHandler = async ({ player, object }) => {
    const entering = onDoorAxis(player, object);
    if (entering && player.skills.getLevel(Skill.MAGIC) < 66) {
        const wizard = nearby(player, GUILD_WIZARD, GUILD_WIZARD_REACH);
        if (wizard) {
            await dialogue(
                [player, { npc: wizard, key: 'wizard' }],
                [
                    wizard => [
                        Emote.GENERIC,
                        'You need a magic level of 66. The magical energy in here is unsafe for those below that level.',
                    ],
                ],
            );
        }
        return;
    }
    const left = object.objectId === objectNumber(MAGIC_GUILD_LEFT);
    const thisLeaf = left ? MAGIC_GUILD_LEFT : MAGIC_GUILD_RIGHT;
    const [cx, cy] = doorCloseOffset(object);
    const otherAt = new Position(object.x + (left ? cx : -cx), object.y + (left ? cy : -cy), object.level);
    const otherId = left ? MAGIC_GUILD_RIGHT : MAGIC_GUILD_LEFT;
    const { object: other } = activeWorld.findObjectAtLocation(player, objectNumber(otherId)!, otherAt);
    const doorway = new Position(object.x, object.y, object.level);

    player.playSound(soundIds.openDoor, 7);
    let destination = doorway;
    if (entering) {
        if (!player.position.equals(doorway) && !player.position.equals(otherAt)) {
            player.teleport(doorway);
            await player.delayManager.applyDelay(ONTO_DOOR_TICKS);
        }
        const [dx, dy] = doorOpenOffset(object);
        destination = new Position(object.x + dx, object.y + dy, object.level);
    }
    player.teleport(destination);

    // The left leaf turns back a quarter and the right on a quarter, each the other way for the other leaf
    const turn = (door: { orientation: number }, quarters: number) => (door.orientation + quarters) & 3;
    void swingDoor(player.instance, object, MAGIC_GUILD_LEAVES[thisLeaf], turn(object, left ? 3 : 1));
    if (other) {
        void swingDoor(player.instance, other, MAGIC_GUILD_LEAVES[otherId], turn(object, left ? 1 : 3));
    }
};

const hook = (objectIds: ObjectRef, options: string, handler: objectInteractionActionHandler): ObjectInteractionActionHook => ({
    type: 'object_interaction',
    objectIds,
    options,
    walkTo: true,
    handler,
});

export default {
    pluginId: 'rs:guild_doors',
    hooks: [
        hook(CRAFTING_GUILD_DOOR, 'open', craftingGuild),
        hook(COOKS_GUILD_DOOR, 'open', cooksGuild),
        hook(FISHING_GUILD_DOOR, 'open', fishingGuild),
        hook(CHAMPIONS_GUILD_DOOR, 'open', championsGuild),
        hook(MINING_GUILD_DOOR, 'open', miningGuildDoor),
        hook(MINING_GUILD_LADDER, 'climb-down', miningGuildLadder),
        hook(RANGING_GUILD_DOOR, 'open', rangingGuild),
        hook(MAGIC_GUILD_LEFT, 'open', magicGuild),
        hook(MAGIC_GUILD_RIGHT, 'open', magicGuild),
    ],
};
