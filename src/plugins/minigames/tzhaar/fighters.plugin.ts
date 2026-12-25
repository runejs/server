import type { combatHitActionHandler } from '@engine/action/pipe/combat-hit.action';
import type { npcAttackActionHandler } from '@engine/action/pipe/npc-attack.action';
import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { isNpc, isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { hitpointsOf, isDying, maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { playFightSound } from '@plugins/combat/core/sounds';
import { freeTileAround } from '@plugins/combat/core/squares';
import { turnOn } from '@plugins/combat/core/turn-on';
import { takePrayerPoints } from '@plugins/combat/prayer/prayers';
import { comesIn } from './comes-in';
import { FROM_ANYWHERE, SMALL_TZ_KEK } from './waves';

/**
 * The ways of the monsters the TzHaar set on those who fight in their cave and their pit (19 September 2005), from Jagex's manual
 * (article 1991, 12 September 2006) and research's recordings of whole runs
 * (NPC-ATTACKS.md section 7: r234 3276, r237 1141); OSRS ids 3116-3128 map to ours by name, the sequences by id.
 */

/**
 * "Every time they attack (even if they hit '0') 1 will be taken from your prayer" (Jagex's manual, article 1991, 12 September
 * 2006), in the tick the blow lands. OSRS takes the damage as well now (285 attacks recorded).
 */
const TZ_KIH = ['rs:tz_kih', 'rs:tz_kih:2628', 'rs:tz_kih:2734', 'rs:tz_kih:2735'];
const TZ_KIH_TAKES = 1;
const tzKihDrains: combatHitActionHandler = ({ source, target }) => {
    if (source && isNpc(source) && TZ_KIH.includes(source.key) && isPlayer(target)) {
        takePrayerPoints(target, TZ_KIH_TAKES);
    }
};

/**
 * A Tz-Kek falls in two (recorded, every time): two ticks after its death begins it is gone and two small Tz-Keks
 * stand where it was, on or beside its footprint, in the same tick, and set upon whoever killed it.
 */
const TZ_KEK = ['rs:tz_kek', 'rs:tz_kek:2630', 'rs:tz_kek:2736', 'rs:tz_kek:2737'];
const tzKekSplits: npcDeathActionHandler = async ({ npc, killer }) => {
    const at = npc.position.copy();
    for (let i = 0; i < 2; i++) {
        const tile = freeTileAround(npc, at, 0, 1) ?? at;
        const small = await comesIn(SMALL_TZ_KEK, new Position(tile.x, tile.y, at.level), npc.instance);
        if (small && killer && isPlayer(killer) && !isDying(killer)) {
            // However far off it was shot from: the wave is not over until they are dead
            turnOn(small, killer, { leash: FROM_ANYWHERE });
        }
    }
};

/**
 * "These will hit 1 damage to you if you hurt them. If you are worried about them, it is best to range or cast magical spells on
 * them" (Jagex's manual, article 1991): so for a blow by hand that does damage, the killing one too, a tick after it lands. The small ones
 * it falls into deal nothing back (all on film: video lsgh7i6-Erw, 13 September 2006, 2:22 to 4:10). OSRS's was not seen to in 97 ticks.
 */
const TZ_KEK_DEALS_BACK = 1;
const BURNS_AFTER = 1;
const tzKekBurns: combatHitActionHandler = ({ source, hit }) => {
    if (source && isPlayer(source) && hit.combatType === 'melee' && hit.damage > 0 && !hit.recoil && !isDying(source)) {
        dealDamage(source, { damage: TZ_KEK_DEALS_BACK, delay: BURNS_AFTER, recoil: true });
    }
};

/**
 * A Yt-MejKot heals every third turn (every 12 ticks, 33 of 36 recorded gaps), itself or an NPC beside it, 10 each
 * time (recorded), while one is under half its hitpoints (the wiki: the recordings show no health bars): it raises its
 * staff (2639) and the healed NPC glows (444, at 256). The heal's own hitsplat (OSRS's type 6) has no 435 splat to show.
 */
const YT_MEJKOT = ['rs:yt_mejkot', 'rs:yt_mejkot:2742'];
const HEAL_EVERY_TURNS = 3;
const HEAL = 10;
const HEAL_ANIMATION = 2639;
/** selfheal, to whom it fights: 133 of 133 (rsprox 83, 552, 1141 and 3276). Those that tend TzTok-Jad heal without a sound. */
const HEAL_SOUND = 167;
const HEAL_GLOW = 444;
const HEAL_GLOW_HEIGHT = 256;
const turnsTaken = new WeakMap<Npc, number>();
const wounded = (npc: Npc): boolean => !isDying(npc) && hitpointsOf(npc) < maxHitpointsOf(npc) / 2;
const mejKotTurn: npcAttackActionHandler = ({ npc, target, replace }) => {
    const turn = (turnsTaken.get(npc) ?? 0) + 1;
    turnsTaken.set(npc, turn);
    if (turn % HEAL_EVERY_TURNS !== 0) {
        return;
    }
    const beside = activeWorld
        .findNearbyNpcs(npc.position, 2, npc.instance.instanceId)
        .filter(
            other =>
                other !== npc && Math.max(Math.abs(other.position.x - npc.position.x), Math.abs(other.position.y - npc.position.y)) <= 1,
        );
    const healed = wounded(npc) ? npc : beside.find(wounded);
    if (!healed) {
        return;
    }
    replace(() => {
        npc.playAnimation(HEAL_ANIMATION);
        playFightSound([target], HEAL_SOUND);
        healed.playGraphics({ id: HEAL_GLOW, delay: 0, height: HEAL_GLOW_HEIGHT });
        setHitpoints(healed, Math.min(maxHitpointsOf(healed), hitpointsOf(healed) + HEAL));
    });
};

const plugin: ContentPlugin = {
    pluginId: 'rs:tzhaar_fighters',
    hooks: [
        { type: 'combat_hit', sources: 'npc', targets: 'player', npcs: TZ_KIH, handler: tzKihDrains },
        { type: 'combat_hit', targets: 'npc', npcs: TZ_KEK, handler: tzKekBurns },
        { type: 'npc_death', npcs: TZ_KEK, handler: tzKekSplits },
        { type: 'npc_attack', npcs: YT_MEJKOT, handler: mejKotTurn },
    ],
};

export default plugin;
