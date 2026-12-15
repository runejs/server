import { fadeIn, fadeOut } from '@engine/interface/fade';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { openArena } from '@engine/world/arena';
import { logger } from '@runejs/common';
import { startBossFight } from '../../bosses/boss-fight';
import { standDown, turnOn } from '../../combat/core/turn-on';
import { type TurnedCastMember, forgetTurned, markTurned } from './turned';

/**
 * Quest fights: a beat's `fight` effect starts one, and the cast member's defeat ends it. See RuneJS/DYNAMIC-QUESTS-
 * PLAN.md.
 *
 * In an arena (the default) the player fades out, is held (no walking, teleporting or logging out until the fight is
 * over), finds themselves in a private copy of the place (the builder's
 * arenas: a world instance at the real coordinates, which nobody else sees and where nobody else's NPCs are) facing
 * a copy of the cast member as the fighter, and fades back in. The shared cast member never changes, so every other
 * player still finds him where he was, talking. Without an arena the cast member itself turns, in the shared world.
 */

export interface FightParty {
    /** The cast member the player was dealing with, in the shared world. */
    npc: Npc;
    quest: string;
    role: string;
    castKey: string;
}

/** What plays when the player wins a boss fight a cast member sent them into: the quest plugin's defeat beat. */
type BossWon = (player: Player, party: FightParty, speaker: Npc | null) => Promise<void>;

let bossWon: BossWon = async () => undefined;

export const onBossWon = (handler: BossWon): void => {
    bossWon = handler;
};

export const startFight = async (
    player: Player,
    party: FightParty,
    options: { as?: string; arena: boolean; boss?: string },
): Promise<void> => {
    if (options.boss) {
        // The boss fight fades, opens its arena, plays its phases and brings the player back when they win.
        const fight = await startBossFight(player, options.boss, { around: player.position.clone() });
        if ((await fight.outcome) === 'won') {
            await bossWon(player, party, sharedCastMember(player, party.castKey));
        }
        return;
    }

    const member = { quest: party.quest, role: party.role, castKey: party.castKey };
    if (!options.arena) {
        markTurned(party.npc, member);
        if (!turnOn(party.npc, player, { as: options.as })) {
            forgetTurned(party.npc);
            logger.warn(`[dynamic quests] ${party.castKey} in ${party.quest} could not fight${options.as ? ` as ${options.as}` : ''}`);
        }
        return;
    }

    await fadeOut(player);
    const arena = openArena(player, { around: player.position, sealed: true });
    // Held until the fight is over: no walking, teleporting or logging out of the arena. The arena's closing lets go
    // before it takes the player back.
    const hold = player.lock.hold('encounter', { bounds: arena.bounds, message: "You can't leave until the fight is over." });
    arena.onClose(() => hold.release());
    const fighter = await activeWorld.spawnNpc(options.as ?? party.castKey, party.npc.position.clone(), 'SOUTH', 0, arena.instance, {
        respawn: false,
    });
    markTurned(fighter, { ...member, arena });
    // Death, logout, a teleport or walking out: the copy goes with the arena, and the quest is as it was.
    arena.onClose(() => forgetTurned(fighter));
    await fadeIn(player);

    if (!turnOn(fighter, player)) {
        logger.warn(`[dynamic quests] ${options.as ?? party.castKey} in ${party.quest} could not fight; closing the arena`);
        arena.close();
    }
};

/**
 * Ends a fight the player won, the beaten NPC already spared: the fight stops, and the cast member is itself again,
 * back in the shared world. Returns the NPC the defeat beat is spoken by: the shared cast member, or null when the
 * player is no longer near one.
 */
export const endFight = async (npc: Npc, player: Player, turned: TurnedCastMember): Promise<Npc | null> => {
    forgetTurned(npc);
    if (!turned.arena) {
        standDown(npc, player, { as: npc.key !== turned.castKey ? turned.castKey : undefined });
        return npc;
    }

    standDown(npc, player);
    await fadeOut(player);
    turned.arena.close();
    await fadeIn(player);
    return sharedCastMember(player, turned.castKey);
};

/** The nearest NPC of this key the player can see. */
const sharedCastMember = (player: Player, npcKey: string): Npc | null => {
    let nearest: Npc | null = null;
    let distance = Number.MAX_SAFE_INTEGER;
    for (const npc of activeWorld.npcList) {
        if (!npc || npc.key !== npcKey || !npc.visibleTo(player) || npc.position.level !== player.position.level) {
            continue;
        }
        const away = npc.position.distanceBetween(player.position);
        if (away < distance) {
            nearest = npc;
            distance = away;
        }
    }
    return distance <= 15 ? nearest : null;
};
