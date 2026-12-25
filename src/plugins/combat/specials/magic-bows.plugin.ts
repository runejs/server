import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Actor } from '@engine/world/actor/actor';
import type { Player } from '@engine/world/actor/player/player';
import { ammunitionFor } from '../core/ammunition';
import type { MeleeRoll } from '../core/rolls';
import { registerSpecialAttack } from '../core/specials';
import { shoot } from '../core/strategies/ranged';
import { wieldedWeapon } from '../core/weapons';

/**
 * The magic bows' specials, from June 2004. Both hit for the special's own maximum, which reads the visible
 * ranged level with a fixed bonus of ten and the arrow's strength alone: no prayer, no worn strength.
 *
 * Snapshot, the shortbow's: two arrows in one draw, each a tenth less accurate, for fifty-five percent of the
 * bar (thirty-five until 22 February 2005). Powershot, the longbow's: one arrow that cannot miss, for
 * thirty-five percent.
 */
const SNAPSHOT_ANIMATION = 1074;
const SNAPSHOT_GRAPHIC = 256;
// As recorded in OSRS, 24 of 24
const SNAPSHOT_GRAPHIC_HEIGHT = 92;
const SNAPSHOT_GRAPHIC_DELAY = 30;
// UNVERIFIED (MT-64), heard in no recording and on no film: powershot, snapshot by Lost City 377 alone.
const SNAPSHOT_SOUND = 2545;
const SNAPSHOT_ACCURACY = 0.9;
const POWERSHOT_ANIMATION = 426;
const POWERSHOT_GRAPHIC = 250;
const POWERSHOT_SOUND = 2536;
const SPECIAL_LEVEL_BONUS = 10;

const specialMaxHit = (attacker: Player): number => {
    const weapon = wieldedWeapon(attacker);
    const ammunition = weapon ? ammunitionFor(attacker, weapon) : null;
    const strength = ammunition?.equipmentData?.skillBonuses?.ranged_strength ?? 0;
    return Math.floor(0.5 + ((attacker.skills.ranged.level + SPECIAL_LEVEL_BONUS) * (strength + 64)) / 640);
};

const snapshot = async (attacker: Player, target: Actor): Promise<void> => {
    const roll = (plain: MeleeRoll): MeleeRoll => ({
        ...plain,
        attackRoll: Math.floor(plain.attackRoll * SNAPSHOT_ACCURACY),
        maxHit: specialMaxHit(attacker),
    });
    for (let arrow = 0; arrow < 2; arrow++) {
        const left = await shoot(attacker, target, {
            animation: SNAPSHOT_ANIMATION,
            launchGraphic: SNAPSHOT_GRAPHIC,
            launchHeight: SNAPSHOT_GRAPHIC_HEIGHT,
            launchDelay: SNAPSHOT_GRAPHIC_DELAY,
            // Once for the two arrows
            sound: arrow === 0 ? SNAPSHOT_SOUND : null,
            roll,
        });
        if (left === null || left === 0) {
            return;
        }
    }
};

const powershot = async (attacker: Player, target: Actor): Promise<void> => {
    const roll = (plain: MeleeRoll): MeleeRoll => ({ ...plain, maxHit: specialMaxHit(attacker) });
    await shoot(attacker, target, {
        animation: POWERSHOT_ANIMATION,
        launchGraphic: POWERSHOT_GRAPHIC,
        sound: POWERSHOT_SOUND,
        roll,
        guaranteed: true,
    });
};

registerSpecialAttack('rs:magic_shortbow', snapshot);
registerSpecialAttack('rs:magic_longbow', powershot);

const plugin: ContentPlugin = {
    pluginId: 'rs:special_magic_bows',
    hooks: [],
};

export default plugin;
