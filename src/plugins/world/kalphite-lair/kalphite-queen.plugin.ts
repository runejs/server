import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import type { ProjectileProfile } from '@engine/config/projectile-profiles';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Actor } from '@engine/world/actor/actor';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc, isPlayer, projectileLockOn } from '@engine/world/actor/util';
import type { WorldInstance } from '@engine/world/instances';
import { hasLineOfSight } from '@engine/world/map/line-of-sight';
import type { Position } from '@engine/world/position';
import { FARTHEST_HEARD } from '@engine/world/sound/placed-sound';
import { schedule } from '@engine/world/task';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { setPhase } from '@plugins/combat/core/boss';
import { endFightsWith } from '@plugins/combat/core/call-off';
import { combatStateOf, isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { queueHit, showBlock } from '@plugins/combat/core/hits';
import { flightDistance, flightTicks, projectileOrigin } from '@plugins/combat/core/projectiles';
import { withinMeleeReach } from '@plugins/combat/core/reach';
import { npcMeleeRoll, resolveMelee } from '@plugins/combat/core/rolls';
import { npcSoundsOf, playFightSound } from '@plugins/combat/core/sounds';
import { protectsFrom, takePrayerPoints } from '@plugins/combat/prayer/prayers';

/**
 * The Kalphite Queen (plans/server/review/combat-npcs.md NF-KQ; recording #3276; LC 377 kalphite_queen.rs2; research's
 * NS-61). Her stats, bonuses, sequences and sounds are in her two configs; this is her fight:
 *
 * - Each turn, with the player in her reach, lightning, spines or a blow at even odds; out of reach, lightning or
 *   spines (LC 377; the recording's counts agree).
 * - Spines (ranged) strike her target and every player within five tiles of them, five at most; lightning (magic)
 *   leaps from her target to every player within ten tiles of them in turn. Both always strike (OSRS), for up to 31,
 *   and a player praying against the style takes nothing (LC 377). A spine that does damage takes a prayer point.
 * - Her first form's death is no death: she lets go of who she fights, it plays four ticks after the last blow
 *   (FALLS_AFTER), and four ticks on its shell
 *   cracks open (1159 with 1187) and she rises from it (1181) in her second form, whole again. While she rises she takes no
 *   step and cannot be attacked; fourteen ticks after the crack both sides may strike (RISES_FOR). The second form dies as
 *   any NPC does, and she comes back in her first.
 *
 * Her head icons are the cache's; they show her defence bonuses, not an immunity (NS-61). What bursts out of the
 * cocoons near her is in cocoons.plugin.ts.
 *
 * UNVERIFIED (NS-61): that her prayers only raise her defence is OSRS's; the wiki of 2006 can be read as blocking. A
 * 2006 video of her struck by the style she prays against would settle it. The even odds between her
 * attacks are recorded: 121 lightnings to 136 spines out of reach, 39, 33 and 35 blows beside her (OSRS 1511, 1757 and
 * 3276). UNVERIFIED (CB-9): nothing for a player praying against one, which is Lost City 377's.
 */
const FORM_1 = 'rs:kalphite_queen';
const FORM_2 = 'rs:kalphite_queen:1160';
const SHELL = 'rs:kalphite_queen:1159';
const MAX_HIT = 31;
const SPINE_REACH = 5;
const SPINES_AT_MOST = 5;
const CHAIN_REACH = 10;

const profile = (
    startHeight: number,
    endHeight: number,
    delay: number,
    slope: number,
    length: number,
    offset: number,
    step: number,
): ProjectileProfile => ({ startHeight, endHeight, delay, slope, length, offset, step });

interface Blow {
    animation: number;
    sound?: number;
}

interface Form {
    /** Her two blows, at even odds; `sound` where it is not her `sounds.attack`. */
    blows: [Blow, Blow];
    spinesAnimation: number;
    lightningAnimation: number;
    /** On her as she casts. */
    glow: number;
    spine: number;
    /** From the recording, heights ÷ 4: the end cycle is the profile's delay, length and step per tile. */
    spineProfile: ProjectileProfile;
    lightningProfile: ProjectileProfile;
    /** Her cast's sound: heard by everyone within the radius (the first form), or by her target alone. */
    castSound: { id: number; radius?: number };
}

export const FORMS = new Map<string, Form>([
    [
        FORM_1,
        {
            // Her jaws, and her claws with a sound of their own (57 of 57 in recording #96)
            blows: [{ animation: 1184 }, { animation: 1185, sound: 574 }],
            spinesAnimation: 1251,
            lightningAnimation: 1172,
            glow: 278,
            spine: 288,
            // 120→124, start 30, angle 20, progress 255, ending 26 + 8 per tile from her edge (107 shots)
            spineProfile: profile(30, 31, 30, 20, -4, 255, 8),
            // 260→175, start 45, angle 10, progress 144, ending 40 + 15 per tile (99)
            lightningProfile: profile(65, 44, 45, 10, -5, 144, 15),
            castSound: { id: 557, radius: 16 },
        },
    ],
    [
        FORM_2,
        {
            blows: [{ animation: 1177 }, { animation: 1178 }],
            spinesAnimation: 1250,
            lightningAnimation: 1170,
            glow: 279,
            spine: 289,
            // 200→124, start 10, angle 10, progress 170, ending 26 + 8 per tile (65)
            spineProfile: profile(50, 31, 10, 10, 16, 170, 8),
            // 255→124, start 10, angle 10, progress 170, ending 16 + 3 per tile (63)
            lightningProfile: profile(64, 31, 10, 10, 6, 170, 3),
            castSound: { id: 558 },
        },
    ],
]);

/** The lightning's flight. */
const LIGHTNING = 280;
/** Its impact, on the ground under each player it strikes (the recording's height 0). */
const LIGHTNING_IMPACT = 281;
const LIGHTNING_IMPACT_SOUND = 559;
const LIGHTNING_IMPACT_SOUND_RADIUS = 10;
/** The spines' sound, to each player struck. */
const SPINES_SOUND = 555;
/**
 * A leap of the lightning from one player to the next, which no recording shows (one player only in #3276): LC 377's,
 * leaving as the last one lands.
 *
 * UNVERIFIED (CB-9): its flight, its timing and the ten tiles it reaches are Lost City's. A recording of her with two
 * players would settle them.
 */
const LEAP = profile(36, 36, 0, 0, 0, 11, 5);

const FIRST_FORM_DEATH = 1190;
const FIRST_FORM_DEATH_SOUND = 564;
// Three more than her second form, by any weapon: struck with a crossbow, 4 and 1 (19 of 20 and 19 of 20, recording 96); with a blowpipe or
// a special of OSRS's own, whose victims fall in the blow's tick, 3 and 0 (31 of 31 and 30 of 31, 1757 and 3276).
// UNVERIFIED (CB-65): that it was so in 2006. The film of 9 December 2006 (ZHaxxMq3nVI) would settle it.
const FALLS_AFTER = 4;
const CRACKS_AT = 4;
const CRACK_OPEN = 1187;
const CRACK_OPEN_SOUND = 552;
const RISING = 1181;
const SHELL_TICKS = 3;
/**
 * From the crack to her first blow, left alone: 14 ticks in 20 of 20 changes of form (OSRS, recording 96, revision 227). No player's shot
 * left sooner in the 50 of 96 and 1757 (227), clicked on as she was from the ninth tick on, and she took no step. The one change recorded
 * after June 2025 (3276, revision 234) has 13.
 */
const RISES_FOR = 14;
const CHANGE_SOUND_RADIUS = 20;

const chebyshev = (a: Position, b: Position): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

/**
 * Plays a sound at a tile, as a location sound, to every player within the radius of it on its level. The recording's
 * radii of 16 and 20 go out as 15, the most the 435's packet carries.
 */
const soundAround = (at: Position, instance: WorldInstance, sound: number, radius: number, delay = 0): void => {
    for (const player of activeWorld.findNearbyPlayers(at, radius * 2 + 1, instance.instanceId)) {
        if (player.position.level === at.level && chebyshev(player.position, at) <= radius) {
            player.outgoingPackets.playSoundAtPosition(sound, at.x, at.y, 1, Math.min(radius, FARTHEST_HEARD), delay);
        }
    }
};

/** The target and the players within reach of them that they can see, the target first. */
const around = (target: Player, reach: number): Player[] => [
    target,
    ...activeWorld
        .findNearbyPlayers(target.position, reach * 2 + 1, target.instance.instanceId)
        .filter(
            player =>
                player !== target &&
                player.position.level === target.position.level &&
                !isDying(player) &&
                chebyshev(player.position, target.position) <= reach &&
                hasLineOfSight(target.position, player.position, 1, 1, target.instance),
        ),
];

/** Sends a projectile from a tile to a player, as everyone near sees it; returns the cycles until it lands. */
const launch = (from: Position, to: Player, graphic: number, shape: ProjectileProfile, distance: number): number => {
    const landing = shape.delay + shape.length + distance * shape.step;
    const lockon = projectileLockOn(to);
    for (const viewer of activeWorld.findNearbyPlayers(from, 31, to.instance.instanceId)) {
        viewer.outgoingPackets.sendProjectile(
            from,
            to.position.x - from.x,
            to.position.y - from.y,
            graphic,
            shape.startHeight,
            shape.endHeight,
            landing,
            lockon,
            shape.delay,
            shape.slope as number,
            shape.offset,
        );
    }
    return landing;
};

/** Up to 31, or nothing to a player praying against the style. */
const damageTo = (player: Player, style: 'ranged' | 'magic'): number => (protectsFrom(player, style) ? 0 : randomBetween(0, MAX_HIT));

const strike = (npc: Npc, player: Player, damage: number, style: 'ranged' | 'magic', delay: number): void => {
    queueHit(player, {
        source: npc,
        damage,
        kind: damage > 0 ? 'hit' : 'miss',
        combatType: style,
        attackType: style,
        accurate: true,
        delay,
    });
};

const spines = (npc: Npc, target: Player, form: Form): void => {
    npc.playAnimation(form.spinesAnimation);
    for (const player of around(target, SPINE_REACH).slice(0, SPINES_AT_MOST)) {
        const damage = damageTo(player, 'ranged');
        if (damage > 0) {
            takePrayerPoints(player, 1);
        }
        const landing = launch(projectileOrigin(npc, player), player, form.spine, form.spineProfile, flightDistance(npc, player));
        player.playSound(SPINES_SOUND);
        strike(npc, player, damage, 'ranged', flightTicks(landing));
    }
};

const lightning = (npc: Npc, target: Player, form: Form): void => {
    npc.playAnimation(form.lightningAnimation);
    npc.playGraphics({ id: form.glow, delay: 0, height: 0 });
    if (form.castSound.radius !== undefined) {
        soundAround(npc.position, npc.instance, form.castSound.id, form.castSound.radius);
    } else {
        target.playSound(form.castSound.id);
    }
    let from = projectileOrigin(npc, target);
    let landed = 0;
    around(target, CHAIN_REACH).forEach((player, leap) => {
        const damage = damageTo(player, 'magic');
        landed =
            leap === 0
                ? launch(from, player, LIGHTNING, form.lightningProfile, flightDistance(npc, player))
                : launch(from, player, LIGHTNING, { ...LEAP, delay: landed }, chebyshev(from, player.position));
        player.playGraphics({ id: LIGHTNING_IMPACT, delay: landed, height: 0 });
        soundAround(player.position, player.instance, LIGHTNING_IMPACT_SOUND, LIGHTNING_IMPACT_SOUND_RADIUS, landed);
        showBlock(player, landed);
        strike(npc, player, damage, 'magic', flightTicks(landed));
        from = player.position.copy();
    });
};

const blow = async (npc: Npc, target: Player, form: Form): Promise<void> => {
    const { animation, sound } = form.blows[random() < 0.5 ? 0 : 1];
    npc.playAnimation(animation);
    playFightSound([target], sound ?? npcSoundsOf(npc).attack);
    queueHit(target, await resolveMelee(npc, target, npcMeleeRoll(npc, 'stab')));
    showBlock(target);
};

/** Queens between forms: neither attacking nor to be attacked. */
const changing = new WeakSet<Npc>();

const turn: npcAttackActionHandler = ({ npc, target, replace }) => {
    const form = FORMS.get(npc.key);
    if (!form) {
        return;
    }
    replace(async () => {
        if (changing.has(npc) || !isPlayer(target)) {
            return;
        }
        const choice = Math.floor(random() * (withinMeleeReach(npc, target) ? 3 : 2));
        if (choice === 0) {
            lightning(npc, target, form);
        } else if (choice === 1) {
            spines(npc, target, form);
        } else {
            await blow(npc, target, form);
        }
    });
};

const change = async (npc: Npc): Promise<void> => {
    await schedule(FALLS_AFTER);
    if (!npc.exists) {
        return;
    }
    npc.playAnimation(FIRST_FORM_DEATH);
    soundAround(npc.position, npc.instance, FIRST_FORM_DEATH_SOUND, CHANGE_SOUND_RADIUS);
    await schedule(CRACKS_AT);
    if (!npc.exists) {
        return;
    }
    const shell = await activeWorld.spawnNpc(SHELL, npc.position.copy(), 'SOUTH', 0, npc.instance, { respawn: false });
    shell.playAnimation(CRACK_OPEN);
    soundAround(npc.position, npc.instance, CRACK_OPEN_SOUND, CHANGE_SOUND_RADIUS);
    setPhase(npc, FORM_2);
    setHitpoints(npc, maxHitpointsOf(npc));
    // UNVERIFIED (SQ-13): how the client was brought to draw her rising, over a death that outranks it and holds its last picture for half a
    // minute. Today she is the same NPC and no end is sent (51 changes: OSRS 96, 1757, 3276), but both movements are redrawn, and rank alike.
    // A film of 2005 to 2007 with her change in it would settle it
    npc.comesAnew();
    npc.playAnimation(RISING);
    // This runs as a world tick completes, so she shows rising on the next one
    const risesAt = npc.tickQueue.currentTick + 1;
    combatStateOf(npc).nextAttackTick = risesAt + RISES_FOR;
    npc.freeze(RISES_FOR + 1);
    await schedule(SHELL_TICKS);
    if (shell.exists) {
        shell.despawn();
    }
    await schedule(RISES_FOR - SHELL_TICKS);
    changing.delete(npc);
};

const defeated: npcDefeatActionHandler = ({ npc, spare }) => {
    if (changing.has(npc)) {
        spare();
        return;
    }
    if (npc.key !== FORM_1) {
        return;
    }
    spare();
    // Nobody who fought her strikes again by themselves, not when she has risen either: all clicked on her anew (50 of 50 in OSRS, revision 227)
    endFightsWith(npc);
    changing.add(npc);
    void change(npc);
};

setAttackRule('kalphite-queen-changing', (_player, target: Actor) => (isNpc(target) && changing.has(target) ? '' : undefined));

const plugin: ContentPlugin = {
    pluginId: 'rs:kalphite_queen',
    hooks: [
        { type: 'npc_attack', npcs: [FORM_1, FORM_2], handler: turn },
        { type: 'npc_defeat', npcs: [FORM_1, FORM_2], handler: defeated },
    ],
};

export default plugin;
