import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import { randomBetween } from '@engine/util/rng';
import { setVarbit } from '@engine/util/varbits';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { skull } from '@plugins/combat/core/skull';
import { freeTileAround } from '@plugins/combat/core/squares';
import { deactivateAllPrayers } from '@plugins/combat/prayer/prayers';
import { landByTeleport } from '@plugins/items/teleports/crossing';

/**
 * The Mage of Zamorak's teleport into the Abyss, from the Wilderness north of Edgeville. Who may have it, and his Teleport option,
 * are the Enter the Abyss miniquest's (quests/enter-the-abyss).
 *
 * The teleport is as OSRS recordings 1636 (twice) and 1693 have it, and his words are in a video of 19 June 2006 too
 * (YouTube i6M9tXO5u9o): the mage casts Teleother with his incantation; two
 * ticks later it takes hold of the player; three after that they are in the Abyss, their prayer drained to nothing. They
 * are skulled for ten minutes (RuneScape wiki, August 2007), even under a teleport block (OSRS wiki: Mage of Zamorak). A
 * longer skull already worn is not cut short. One of twelve layouts is picked as they enter (OSRS wiki: Abyss).
 */
const LAYOUT = 625;
const LAYOUT_KEY = 'abyssLayout';
const SKULL_TICKS = 1000;
const INCANTATION = 'Veniens! Sallakar! Rinnesset!';
/** `human_teleport_other_casting` on the mage, `human_teleport_other_impact` on the player, with their graphics and sounds. */
const CAST = { animation: 1818, graphic: { id: 343, height: 0 }, sound: 'rs:sound/tele_other_cast' };
const TAKES_HOLD = { animation: 1816, graphic: { id: 342, height: 92 }, sound: 'rs:sound/teleport_all' };

/** For each layout, the tile in front of its blockage: layout n closes the 435's object 7142 + n. */
export const BEFORE_THE_BLOCKAGE: Position[] = [
    new Position(3042, 4810, 0),
    new Position(3027, 4812, 0),
    new Position(3017, 4822, 0),
    new Position(3017, 4834, 0),
    new Position(3020, 4843, 0),
    new Position(3029, 4852, 0),
    new Position(3039, 4856, 0),
    new Position(3050, 4852, 0),
    new Position(3061, 4840, 0),
    new Position(3063, 4831, 0),
    new Position(3060, 4822, 0),
    new Position(3050, 4812, 0),
];

/**
 * UNVERIFIED (RC-27): a player lands "directly in front of the blockage" (OSRS wiki: Abyss), and the three landings that can be
 * measured are three and four tiles from the nearest place (OSRS 1636) and five (film i6M9tXO5u9o, 19 June 2006, 2:26), so within
 * five; more of them would settle how far.
 */
export const LANDS_WITHIN = 5;

const enterTheAbyss = (player: Player): void => {
    const layout = randomBetween(0, BEFORE_THE_BLOCKAGE.length - 1);
    player.savedMetadata[LAYOUT_KEY] = layout;
    setVarbit(player, LAYOUT, layout);
    const before = BEFORE_THE_BLOCKAGE[layout];
    player.stopAnimation();
    // With a way to it: the ring's rock has open pockets no one could leave
    landByTeleport(player, freeTileAround(player, before, 0, LANDS_WITHIN) ?? before.copy());

    player.skills.setLevel(Skill.PRAYER, 0);
    player.outgoingPackets.updateSkill(Skill.PRAYER, 0, player.skills.prayer.exp);
    deactivateAllPrayers(player);
    skull(player, Math.max(player.savedMetadata.skullTicks ?? 0, SKULL_TICKS));
};

/** The mage teleports the player into the Abyss. */
export const teleportIntoTheAbyss = async (player: Player, npc: Npc): Promise<void> => {
    npc.say(INCANTATION);
    npc.playAnimation(CAST.animation);
    npc.playGraphics(CAST.graphic);
    player.playSound(CAST.sound);
    await player.delayManager.applyDelay(2);
    player.playAnimation(TAKES_HOLD.animation);
    player.playGraphics(TAKES_HOLD.graphic);
    player.playSound(TAKES_HOLD.sound);
    await player.delayManager.applyDelay(3);
    if (!isDying(player)) {
        enterTheAbyss(player);
    }
};

/** The client starts with its varps clear: a player who logs in is shown the layout they entered to. */
const showLayout: playerInitActionHandler = ({ player }) => {
    const layout = player.savedMetadata[LAYOUT_KEY] as number | undefined;
    if (layout !== undefined) {
        setVarbit(player, LAYOUT, layout);
    }
};

export default {
    pluginId: 'rs:abyss_teleport',
    hooks: [{ type: 'player_init', handler: showLayout }],
};
