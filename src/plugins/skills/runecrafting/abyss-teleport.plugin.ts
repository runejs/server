import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { playerInitActionHandler } from '@engine/action/pipe/player-init.action';
import type { Player } from '@engine/world/actor/player/player';
import { Skill } from '@engine/world/actor/skills';
import { Position } from '@engine/world/position';
import { randomBetween } from '@engine/util/rng';
import { setVarbit } from '@engine/util/varbits';
import { skull } from '@plugins/combat/core/skull';
import { deactivateAllPrayers } from '@plugins/combat/prayer/prayers';

/**
 * The Mage of Zamorak's Teleport into the Abyss, from the Wilderness north of Edgeville. The 435 cache gates it: the
 * mage there (2257) shows himself by varp 492, Jagex's `abyssal_miniquest`, and only at 4 as the one (2259) with a
 * Teleport option, so the Enter the Abyss miniquest opens it by setting that varp.
 *
 * One of twelve layouts is picked as the player enters, and they arrive in front of its blockage (OSRS wiki: Abyss).
 * Their prayer is drained to nothing and they are skulled for ten minutes (RuneScape wiki, August 2007), even under a
 * teleport block (OSRS wiki: Mage of Zamorak). A longer skull already worn is not cut short.
 *
 * NEEDS-SOURCE (plans/server/review/operator-rulings.md): what the teleport looks and sounds like, so there is only his
 * incantation; and how long after it the player goes, given one tick here so that it is seen.
 */
const LAYOUT = 625;
const LAYOUT_KEY = 'abyssLayout';
const SKULL_TICKS = 1000;
const INCANTATION = 'Veniens! Sallakar! Rinnesset!';

/** For each layout, the tile in front of its blockage: layout n closes the 435's object 7142 + n. */
const BEFORE_THE_BLOCKAGE: Position[] = [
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

const enterTheAbyss = (player: Player): void => {
    const layout = randomBetween(0, BEFORE_THE_BLOCKAGE.length - 1);
    player.savedMetadata[LAYOUT_KEY] = layout;
    setVarbit(player, LAYOUT, layout);
    player.teleport(BEFORE_THE_BLOCKAGE[layout]);

    player.skills.setLevel(Skill.PRAYER, 0);
    player.outgoingPackets.updateSkill(Skill.PRAYER, 0, player.skills.prayer.exp);
    deactivateAllPrayers(player);
    skull(player, Math.max(player.savedMetadata.skullTicks ?? 0, SKULL_TICKS));
};

const teleport: npcInteractionActionHandler = async ({ player, npc }) => {
    npc.say(INCANTATION);
    await player.delayManager.applyDelay(1);
    enterTheAbyss(player);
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
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:mage_of_zamorak:2259', options: 'teleport', walkTo: true, handler: teleport },
        { type: 'player_init', handler: showLayout },
    ],
};
