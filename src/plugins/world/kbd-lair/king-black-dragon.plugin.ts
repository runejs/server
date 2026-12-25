import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { ProjectileProfile } from '@engine/config/projectile-profiles';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { random, randomBetween } from '@engine/util/rng';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { SkillName } from '@engine/world/actor/skills';
import { isPlayer } from '@engine/world/actor/util';
import { ANTI_DRAGON_SHIELD, antifireActive } from '@plugins/combat/core/dragonfire';
import { drainStat } from '@plugins/combat/core/effects';
import { FROZEN, STILL_FROZEN } from '@plugins/combat/core/frozen';
import { queueHit, showBlock } from '@plugins/combat/core/hits';
import { poison } from '@plugins/combat/core/poison';
import { fireProjectile, flightDistance, flightTicks } from '@plugins/combat/core/projectiles';
import { withinMeleeReach } from '@plugins/combat/core/reach';
import { npcMagicRoll, npcMeleeRoll, playerDefenceRoll, resolveMelee } from '@plugins/combat/core/rolls';
import { npcSoundsOf, playFightSound } from '@plugins/combat/core/sounds';
import { isPraying, takePrayerPoints } from '@plugins/combat/prayer/prayers';

/**
 * The King Black Dragon (plans/server/review/combat-npcs.md NF-KBD, needs-source NS-60). Beside a player he claws or bites a
 * third of the time and breathes otherwise; from afar he breathes. Half his breath is fire, half one of three others, each
 * as likely (the OSRS wiki, citing Mod Ash). All four fly as projectiles, red, green, white and blue, and fire and ice do so
 * at close range too (videos of March to October 2006). Protect from Magic lowers a breath and does not stop it (the same).
 *
 * What a breath can do at most, and what the three others do besides, half the times they get through, are the OSRS wiki's:
 * poison from 8, ten ticks frozen, and two off every stat. The lines are those videos' but for the scald and the chill,
 * which are the wiki's.
 *
 * UNVERIFIED (NS-60a): which head breathes poison and which ice is Lost City's (2009scape has them the other way round); how
 * the breaths fly is the metal dragons', recorded; and that poison and shock fly at close range is only by the other two. A
 * 2005-07 video that shows the heads and a recording of him would settle them.
 * UNVERIFIED (NS-60b): with an anti-dragon shield the three do nothing besides: Lost City's one time in eight is left out.
 */
const KING = 'rs:king_black_dragon';
const MELEE_CHANCE = 1 / 3;
const CLAW = 80;
const BITE = 91;
const MELEE_MAX_HIT = 25;
const EFFECT_CHANCE = 1 / 2;

/** The metal dragons' breath from afar (rsprox 4092). */
const FLIGHT: ProjectileProfile = { startHeight: 43, endHeight: 31, delay: 51, slope: 32, length: -5, offset: 127, step: 10 };

type Kind = 'fiery' | 'toxic' | 'icy' | 'shocking';
interface Breath {
    animation: number;
    travel: number;
    sound: number;
    /** What a player without protection is told. */
    unprotected: string;
}
const BREATHS: Record<Kind, Breath> = {
    fiery: { animation: 81, travel: 393, sound: 585, unprotected: "You're horribly burnt by the dragon's fiery breath!" },
    toxic: { animation: 83, travel: 394, sound: 587, unprotected: "You're badly scalded by the dragon's toxic breath!" },
    icy: { animation: 82, travel: 395, sound: 586, unprotected: "You're chilled to the bone by the dragon's icy breath!" },
    // UNVERIFIED (MT-64), heard in no recording and on no film: lightningbreath by Lost City 377 alone.
    shocking: { animation: 84, travel: 396, sound: 584, unprotected: "You're zapped by the dragon's shocking breath!" },
};
/** Fire from afar comes from the middle head alone (Lost City). */
const FIRE_FROM_AFAR = 84;

/** The most a breath does: with nothing, under Protect from Magic, behind an anti-dragon shield. An antifire potion takes 15 off fire. */
const FIRE_MAX = { bare: 65, prayer: 20, shield: 15 };
const OTHER_MAX = { bare: 50, prayer: 15, shield: 10 };
const ANTIFIRE_TAKES = 15;

/** Poison whose first hit is 8. */
const POISON = 36;
const FROZEN_TICKS = 10;
const SHOCK_DRAIN = 2;
/** Every stat but Hitpoints; Prayer goes by its own points. */
const SHOCKED: SkillName[] = [
    'attack',
    'defence',
    'strength',
    'ranged',
    'magic',
    'cooking',
    'woodcutting',
    'fletching',
    'fishing',
    'firemaking',
    'crafting',
    'smithing',
    'mining',
    'herblore',
    'agility',
    'thieving',
    'slayer',
    'farming',
    'runecrafting',
    'construction',
];

/**
 * What the three other breaths do besides, and what they say, in place of the breath's own line.
 *
 * UNVERIFIED (NS-60c): how much a shock drains (two off every stat is the OSRS wiki's; a video of March 2006 shows one point
 * of prayer go, and nothing else in view), how often, and that "zapped" is what a shock without the drain says.
 */
const EFFECTS: Record<Exclude<Kind, 'fiery'>, (player: Player) => void> = {
    toxic: player => poison(player, POISON),
    icy: player => {
        player.freeze(FROZEN_TICKS, STILL_FROZEN);
        player.sendMessage(FROZEN);
    },
    shocking: player => {
        for (const skill of SHOCKED) drainStat(player, skill, SHOCK_DRAIN, 0);
        takePrayerPoints(player, SHOCK_DRAIN);
        player.sendMessage("You're shocked and weakened!");
    },
};

/** Rolls the breath's harm, telling the player how it was taken: nothing, and not a word, when it misses. */
const harm = (npc: Npc, player: Player, kind: Kind): number => {
    const swing = npcMagicRoll(npc, 0);
    if (randomBetween(0, swing.attackRoll) <= randomBetween(0, playerDefenceRoll(player, 'magic'))) {
        return 0;
    }
    const guard =
        player.getEquippedItem('off_hand')?.itemId === ANTI_DRAGON_SHIELD
            ? 'shield'
            : isPraying(player, 'protect_from_magic')
              ? 'prayer'
              : 'bare';
    if (guard === 'shield') {
        player.sendMessage(`Your shield absorbs most of the dragon's ${kind} breath!`);
    }
    if (kind === 'fiery') {
        if (guard === 'prayer') {
            // UNVERIFIED (CB-59): the line is Vorkath's in OSRS's recordings; an ordinary dragon's "Your prayers resist some of the
            // dragon fire!" is on a film of 20 September 2006 (lSV2whAirvY, 0:40). At him on 8 March 2006 nothing is said to a praying
            // player (R3ozXHcQkgs, 1:14 to 1:32). A film of one at him from the autumn of 2006, the chat in view, would settle it.
            player.sendMessage("Your prayers resist some of the dragon's fiery breath!");
        } else if (guard === 'bare') {
            player.sendMessage(BREATHS.fiery.unprotected);
        }
        const antifire = antifireActive(player);
        if (antifire) {
            player.sendMessage("Your potion protects you from the heat of the dragon's breath!");
        }
        return randomBetween(0, FIRE_MAX[guard] - (antifire ? ANTIFIRE_TAKES : 0));
    }
    if (guard !== 'shield' && random() < EFFECT_CHANCE) {
        EFFECTS[kind](player);
    } else if (guard === 'bare') {
        player.sendMessage(BREATHS[kind].unprotected);
    }
    return randomBetween(0, OTHER_MAX[guard]);
};

const breathe = (npc: Npc, player: Player, kind: Kind): void => {
    const { animation, travel, sound } = BREATHS[kind];
    npc.playAnimation(kind === 'fiery' && !withinMeleeReach(npc, player) ? FIRE_FROM_AFAR : animation);
    player.playSound(sound);
    const landing = fireProjectile(npc, player, travel, flightDistance(npc, player), FLIGHT);
    // Told, and frozen or drained, as he breathes; the hit comes with the breath (a video of March 2006)
    const damage = harm(npc, player, kind);
    queueHit(player, {
        source: npc,
        damage,
        kind: damage > 0 ? 'hit' : 'miss',
        combatType: 'magic',
        attackType: 'magic',
        accurate: damage > 0,
        delay: flightTicks(landing),
    });
    showBlock(player, landing);
};

/** A claw or a bite at even odds, as Lost City 377 has every dragon (npc/scripts/dragon.rs2, dragon_melee). */
const strike = async (npc: Npc, player: Player): Promise<void> => {
    npc.playAnimation(random() < 0.5 ? CLAW : BITE);
    playFightSound([player], npcSoundsOf(npc).attack);
    queueHit(player, await resolveMelee(npc, player, { ...npcMeleeRoll(npc, 'stab'), maxHit: MELEE_MAX_HIT }));
    showBlock(player);
};

const turn: npcAttackActionHandler = ({ npc, target, replace }) => {
    if (!isPlayer(target)) {
        return;
    }
    replace(async () => {
        if (withinMeleeReach(npc, target) && random() < MELEE_CHANCE) {
            await strike(npc, target);
            return;
        }
        const other = (['toxic', 'icy', 'shocking'] as const)[randomBetween(0, 2)];
        breathe(npc, target, random() < 0.5 ? 'fiery' : other);
    });
};

const plugin: ContentPlugin = {
    pluginId: 'rs:king_black_dragon',
    hooks: [{ type: 'npc_attack', npcs: KING, handler: turn }],
};

export default plugin;
