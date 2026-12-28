import { fadeIn, fadeOut } from '@engine/interface/fade';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { openArena } from '@engine/world/arena';
import { logger } from '@runejs/common';
import { startBossFight } from '../../bosses/boss-fight';
import { endFightsWith } from '../../combat/core/call-off';
import { IN_COMBAT_TICKS, combatStateOf, isDying } from '../../combat/core/combat-state';
import { loseBlowsOnTheWay } from '../../combat/core/departure';
import { standDown, turnOn } from '../../combat/core/turn-on';
import { type TurnedCastMember, forgetTurned, markTurned, turnedCastMember } from './turned';

/**
 * Quest fights: a beat's `fight` effect starts one, and the cast member's defeat ends it. See
 * docs/DYNAMIC-QUESTS.md#fights.
 *
 * In an arena (the default) the player fades out, is held (no walking, teleporting or logging out until the fight is
 * over), finds themselves in a private copy of the place (the builder's
 * arenas: a world instance at the real coordinates, which nobody else sees and where nobody else's NPCs are) facing
 * a copy of the cast member as the fighter, and fades back in. The shared cast member never changes, so every other
 * player still finds him where he was, talking. Without an arena the cast member itself turns, in the shared world, and is
 * itself again as soon as the fight is over, won or not.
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
        turnInTheWorld(player, party.npc, member, options.as);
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

/** Turns the shared cast member itself on the player, beside whoever else it is turned on already. */
const turnInTheWorld = (player: Player, npc: Npc, member: TurnedCastMember, as: string | undefined): void => {
    const already = turnedCastMember(npc);
    const turned = already ?? { ...member, foes: new Map<Player, number>() };
    markTurned(npc, turned);
    if (!turnOn(npc, player, { as })) {
        logger.warn(`[dynamic quests] ${member.castKey} in ${member.quest} could not fight${as ? ` as ${as}` : ''}`);
        if (!already) {
            turnBack(npc, player, turned);
        }
        return;
    }
    turned.foes?.set(player, 0);
    if (!already) {
        untilNobodyFightsIt(npc, turned).catch(error => logger.error(`[dynamic quests] watching ${member.castKey} fight`, error));
    }
};

/**
 * Whether one is after the other now. Whom they fight is not enough: somebody taken away by a ladder, a cave or a script has let go of the
 * fight without its being noted.
 */
const isAfter = (one: Actor, other: Actor): boolean => combatStateOf(one).target === other && one.interaction.active;

/** Whether the player will not win this fight any more: gone, dead, or neither of the two after the other for as long as combat lasts. */
const isOutOfIt = (npc: Npc, foe: Player, foes: Map<Player, number>): boolean => {
    if (foe.hasLeft || isDying(foe) || foe.instance !== npc.instance) {
        return true;
    }
    const isInIt = isAfter(npc, foe) || isAfter(foe, npc);
    const apart = isInIt ? 0 : (foes.get(foe) ?? 0) + 1;
    foes.set(foe, apart);
    return apart >= IN_COMBAT_TICKS;
};

/**
 * A fight in the shared world that nobody wins: whom it was turned on fled, died or logged out, and the cast member would stand there as
 * the fighter, for everybody, until the server starts again. Whoever else strikes it meanwhile does not keep it one.
 */
const untilNobodyFightsIt = async (npc: Npc, turned: TurnedCastMember): Promise<void> => {
    const { foes } = turned;
    let last: Player | undefined;
    while (foes?.size) {
        await activeWorld.ticks(1);
        if (npc.hasLeft) {
            // Killed after all, its quest gone meanwhile: it comes back as who it was spawned as
            forgetTurned(npc);
            return;
        }
        if (turnedCastMember(npc) !== turned) {
            return;
        }
        if (isDying(npc)) {
            continue;
        }
        for (const foe of [...foes.keys()]) {
            if (isOutOfIt(npc, foe, foes)) {
                foes.delete(foe);
                last = foe;
            }
        }
    }
    if (last) {
        turnBack(npc, last, turned);
    }
};

/** Has the cast member be itself again, unbeaten: nobody fights it, what is in the air at it is lost, and it goes back to its place. */
const turnBack = (npc: Npc, player: Player, turned: TurnedCastMember): void => {
    forgetTurned(npc);
    loseBlowsOnTheWay(npc);
    endFightsWith(npc);
    combatStateOf(npc).target = null;
    standDown(npc, player, { as: npc.key !== turned.castKey ? turned.castKey : undefined });
    goHome(npc);
};

/** Sends a cast member a fight led away back to its place. One that wanders nowhere would otherwise stay where the fight ended. */
export const goHome = (npc: Npc): void => {
    if (!npc.hasLeft && !npc.position.equals(npc.initialPosition)) {
        npc.wanderTowards(npc.initialPosition);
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
        // It may have been after another than the one who beat it
        combatStateOf(npc).target = null;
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
