import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { QueueType } from '@engine/world/actor/tick-queue';
import { isPlayer } from '@engine/world/actor/util';
import { isDying } from '@plugins/combat/core/combat-state';
import { queueHit, showBlock } from '@plugins/combat/core/hits';
import { npcAttacksOf } from '@plugins/combat/core/npc-attacks';
import { fireProjectile, flightDistance, flightTicks } from '@plugins/combat/core/projectiles';
import { npcMagicRoll, npcMeleeRoll, npcRangedRoll, resolveSwing } from '@plugins/combat/core/rolls';
import { freeTileAround } from '@plugins/combat/core/squares';

/**
 * The Chaos Elemental's three attacks (plans/server/review/combat-npcs.md NF-CE-3..7, needs-source NS-63). Each is the
 * same cast (3149) with graphics and sounds of its own, recorded for Discord and Madness (rsprox 3889, 3886) and named by
 * Jagex for Confusion:
 *
 * - Discord does damage, of a melee, ranged or magic kind at random (the OSRS wiki), so a prayer against one of them stops
 *   it only some of the time: in July 2006 it hit "even if players have activated protect from magic".
 * - Madness takes something the player wears off them as it lands, with no damage. A full pack prevents it (the RuneScape
 *   wiki, 2007).
 * - Confusion moves the player somewhere near.
 *
 * UNVERIFIED (CB-86): Discord's and Madness's graphics, heights and sounds, recorded after June 2025 alone (3886 and 3889, revision 235). A film
 * of 2005 to 2007 with sound would settle them.
 *
 * UNVERIFIED (NS-63a): how often each comes, Discord's three kinds, Madness and Confusion one turn in five each, is
 * 2009scape's. OSRS made Confusion rarer in 2018, without a number. A 2005-07 video of a long fight would settle it.
 */
const ELEMENTAL = 'rs:chaos_elemental';
const CAST = 3149;
const LAUNCH_HEIGHT = 320;
const IMPACT_HEIGHT = 128;
const CAST_SOUND_RADIUS = 10;
const IMPACT_SOUND_RADIUS = 5;
const DISCORD_MAX_HIT = 28;

interface Spell {
    launch: number;
    travel: number;
    impact: number;
    castSound: number;
    impactSound: number;
}
// UNVERIFIED (MT-64), heard in no recording and on no film: chaos_elemental_confusion_cast, chaos_elemental_confusion_impact by Jagex's
// name for the sound alone.
const DISCORD: Spell = { launch: 556, travel: 557, impact: 558, castSound: 349, impactSound: 350 };
const MADNESS: Spell = { launch: 550, travel: 551, impact: 552, castSound: 352, impactSound: 353 };
const CONFUSION: Spell = { launch: 553, travel: 554, impact: 555, castSound: 344, impactSound: 346 };

/** The player flinches as Madness lands (recorded). */
const FLINCH = 424;

/**
 * UNVERIFIED (NS-63b): that Confusion lands the player within ten tiles of the Elemental and at least three from it is
 * 2009scape's; the RuneScape wiki of July 2006 has "a short space to several screens away". A 2005-07 video would settle it.
 */
const CONFUSED_AT_LEAST = 3;
const CONFUSED_AT_MOST = 10;

/** Casts a spell of its own at the player; returns the ticks until it lands. */
const cast = (npc: Npc, player: Player, spell: Spell): number => {
    const profile = npcAttacksOf(npc)[0].projectile!.profile!;
    npc.playAnimation(CAST);
    npc.playGraphics({ id: spell.launch, delay: 0, height: LAUNCH_HEIGHT });
    activeWorld.playLocationSound(npc.position, npc.instance.instanceId, spell.castSound, 1, CAST_SOUND_RADIUS, CAST_SOUND_RADIUS);
    const landing = fireProjectile(npc, player, spell.travel, flightDistance(npc, player), profile);
    player.playGraphics({ id: spell.impact, delay: landing, height: IMPACT_HEIGHT });
    activeWorld.playLocationSound(
        player.position,
        player.instance.instanceId,
        spell.impactSound,
        1,
        IMPACT_SOUND_RADIUS,
        IMPACT_SOUND_RADIUS,
        landing,
    );
    return flightTicks(landing);
};

/** Does something to the player as a spell lands, unless they have died or gone by then. */
const asItLands = (player: Player, ticks: number, then: () => void): void => {
    player.tickQueue.requestTicks({ ticks, type: QueueType.SOFT }).then(
        () => {
            if (!isDying(player) && !player.lock.untouchable) then();
        },
        () => undefined,
    );
};

const discord = async (npc: Npc, player: Player): Promise<void> => {
    const ticks = cast(npc, player, DISCORD);
    const kind = (['melee', 'ranged', 'magic'] as const)[randomBetween(0, 2)];
    const roll = { melee: () => npcMeleeRoll(npc), ranged: () => npcRangedRoll(npc), magic: () => npcMagicRoll(npc, DISCORD_MAX_HIT) }[
        kind
    ]();
    queueHit(player, await resolveSwing(npc, player, { ...roll, maxHit: DISCORD_MAX_HIT }, kind, ticks));
    showBlock(player, ticks * 30);
};

/**
 * UNVERIFIED (NS-63c): that it takes one thing, any the player wears, is 2009scape's; OSRS takes up to four. The recording
 * shows one, from a player who wore only that. A 2005-07 video would settle it.
 */
const madness = (npc: Npc, player: Player): void => {
    asItLands(player, cast(npc, player, MADNESS), () => {
        player.playAnimation(FLINCH);
        const worn = player.equipment.items.flatMap((item, slot) => (item ? [slot] : []));
        if (worn.length > 0 && player.inventory.getFirstOpenSlot() !== -1) {
            player.unequipItem(worn[randomBetween(0, worn.length - 1)]);
        }
    });
};

const confusion = (npc: Npc, player: Player): void => {
    asItLands(player, cast(npc, player, CONFUSION), () => {
        const to = npc.exists ? freeTileAround(player, npc.position, CONFUSED_AT_LEAST, CONFUSED_AT_MOST, 'any') : null;
        if (to && player.lock.mayStandOn(to)) {
            player.teleport(to);
        }
    });
};

const turn: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (!isPlayer(target)) {
        return;
    }
    replace(async () => {
        const choice = randomBetween(1, 5);
        if (choice === 1) {
            madness(npc, target);
        } else if (choice === 2) {
            confusion(npc, target);
        } else {
            await discord(npc, target);
        }
    });
};

const plugin: ContentPlugin = {
    pluginId: 'rs:chaos_elemental',
    hooks: [{ type: 'npc_attack', npcs: ELEMENTAL, handler: turn }],
};

export default plugin;
