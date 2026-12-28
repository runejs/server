import type { PluginHook } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { isDying } from '@plugins/combat/core/combat-state';
import { asItFalls } from '@plugins/combat/core/death';
import { freeTileAround } from '@plugins/combat/core/squares';
import { turnOn } from '@plugins/combat/core/turn-on';

/**
 * The wizard who guards what level 3's coordinates lead to: a follower of Zamorak in the Wilderness, of Saradomin elsewhere (Jagex's manual,
 * article 1989, 5 November 2006). The first dig brings him in a puff of smoke, and once he is dead the next finds the casket (Lost City 377's
 * spade.rs2 and zamorak_wizard.rs2).
 */
export type Guardian = 'zamorak' | 'saradomin';
const GUARDIANS: Record<Guardian, { npc: string; says: string }> = {
    // On film without the comma it has in Lost City 377: Yb53SKVt7z8, 16 August 2006, at 5:26, and YT_tGdVMjGs, 26 November 2006, at 1:48
    zamorak: { npc: 'rs:zamorak_wizard', says: 'Die human!' },
    // On film: JU6DlEsgv5Q, 23 February 2007, at 1:07
    saradomin: { npc: 'rs:saradomin_wizard', says: 'For Saradomin!' },
};
/** smokepuff_large, and the height Lost City plays it at. */
const SMOKE = 188;
const SMOKE_HEIGHT = 124;
/** He is gone once his player is further off than this (Lost City: "not 100% sure on this"), or 500 ticks after he came. */
// UNVERIFIED (MF-107): both are Lost City's alone. A film of somebody running from one would settle the first
const LEASH = 17;
const STAYS_TICKS = 500;

const BEATEN = 'treasureTrailGuardianBeaten';
/** Each player's guardian while he is about, and whose each guardian is. */
const guardians = new WeakMap<Player, Npc>();
const wards = new WeakMap<Npc, Player>();

const isAbout = (npc: Npc | undefined): npc is Npc => npc !== undefined && npc.exists && !isDying(npc);
const isOnline = (player: Player): boolean => activeWorld.findPlayer(player.username) === player;
const apart = (one: Player, other: Npc): number =>
    Math.max(Math.abs(one.position.x - other.position.x), Math.abs(one.position.y - other.position.y));

/** He goes when his player has, or has run off, or he has waited long enough. */
const watch = async (guardian: Npc, player: Player): Promise<void> => {
    for (let ticks = 0; isAbout(guardian); ticks++) {
        await activeWorld.ticks(1);
        const alone = !isOnline(player) || player.position.level !== guardian.position.level || apart(player, guardian) > LEASH;
        if ((alone || ticks >= STAYS_TICKS) && isAbout(guardian)) {
            guardian.despawn();
        }
    }
};

const comes = async (player: Player, kind: Guardian): Promise<void> => {
    const { npc, says } = GUARDIANS[kind];
    const where = freeTileAround(player, player.position, 1, 1, 'sight') ?? player.position.copy();
    const guardian = await activeWorld.spawnNpc(npc, where, 'SOUTH', 0, player.personalInstance, { respawn: false });
    guardians.set(player, guardian);
    wards.set(guardian, player);
    player.instance.playGraphic(where, SMOKE, SMOKE_HEIGHT);
    guardian.say(says);
    turnOn(guardian, player, { leash: LEASH });
    void watch(guardian, player);
};

/** Whether a dig for this scroll is stopped by its guardian: one who is beaten stops nobody, one who has not come yet does so now. */
export const guarded = (player: Player, scroll: number, kind: Guardian): boolean => {
    if (player.savedMetadata[BEATEN] === scroll) {
        return false;
    }
    // Nor a second one while the first has still to fall
    if (!guardians.get(player)?.exists) {
        void comes(player, kind);
    }
    return true;
};

export const forgetGuardian = (player: Player): void => void delete player.savedMetadata[BEATEN];

/** Marks the guardian beaten, as he falls, for the scroll its player has, whom alone he can fall by: `scrollOf` gives that. */
export const guardianHook = (scrollOf: (player: Player) => number | undefined): PluginHook => ({
    type: 'npc_dying',
    npcs: Object.values(GUARDIANS).map(({ npc }) => npc),
    handler: action =>
        asItFalls(action, () => {
            const ward = wards.get(action.npc);
            if (ward && !ward.hasLeft) {
                ward.savedMetadata[BEATEN] = scrollOf(ward);
            }
        }),
});

setAttackRule('trail-guardians', (player, target) => {
    const ward = isPlayer(target) ? undefined : wards.get(target as Npc);
    return ward && ward !== player ? `It's not after you...` : undefined;
});
