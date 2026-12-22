import { randomBetween } from '@engine/util/rng';
import { Emote, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type SkillName, skillDetails } from '@engine/world/actor/skills';
import { dealDamage } from '@plugins/combat/core/hits';
import { curePoison } from '@plugins/combat/core/poison';

/** An amount that grows with the player's own level: `base`, and `percent` hundredths of the level. */
export interface Scaled {
    base: number;
    percent: number;
}

/**
 * Raises or lowers a skill by a food's amount. Hitpoints and prayer are restored, up to the player's own level; the others
 * rise past it by the amount and no further. True when it healed.
 */
export const changeSkill = (player: Player, skill: SkillName, change: number | [number, number] | Scaled): boolean => {
    const entry = player.skills[skill];
    const own = entry.levelForExp;
    const before = entry.level;
    const amount = Array.isArray(change)
        ? randomBetween(change[0], change[1])
        : typeof change === 'number'
          ? change
          : change.base + Math.floor((own * change.percent) / 100);
    if (amount < 0) {
        entry.level = Math.max(0, before + amount);
    } else {
        const most = skill === 'hitpoints' || skill === 'prayer' ? own : own + amount;
        entry.level = Math.max(before, Math.min(before + amount, most));
    }
    player.outgoingPackets.updateSkill(player.skills.getSkillId(skill), entry.level, entry.exp);
    return skill === 'hitpoints' && entry.level > before;
};

const MELEE: SkillName[] = ['attack', 'strength', 'defence'];

/** Every skill but hitpoints. */
const DRAINABLE = skillDetails.flatMap(detail => (detail && detail.name !== 'Hitpoints' ? [detail] : []));

/** Lowers a skill picked by chance; nothing under level 2 is lowered. Its name, or null when it was too low. */
const drainSome = (player: Player, by: number): string | null => {
    const { name } = DRAINABLE[randomBetween(0, DRAINABLE.length - 1)];
    const skill = name.toLowerCase() as SkillName;
    if (player.skills[skill].level <= 2) {
        return null;
    }
    changeSkill(player, skill, -by);
    return name;
};

const healSome = (player: Player, base: number, percent: number): void => {
    if (changeSkill(player, 'hitpoints', { base, percent })) {
        player.sendMessage('It heals some health.');
    }
};

const dodgy = (player: Player): void => {
    player.sendMessage('That tasted a bit dodgy. You feel a bit ill.');
    const drained = drainSome(player, 3);
    if (drained) {
        player.sendMessage(`Eating the kebab has damaged your ${drained} stat.`);
    }
};

/**
 * What the foods with an effect of their own do, by the name eating.json gives it; the food is gone and the bite shown
 * before. The kebabs' chances, amounts and lines are the OSRS wiki's, which has them of Mod Ash and of counted kebabs; the
 * worst kebab is recorded (OSRS cap1104).
 */
export const foodEffects: Record<string, (player: Player) => void> = {
    kebab: player => {
        player.sendMessage('You eat the kebab.');
        const roll = randomBetween(1, 32);
        if (roll === 1) {
            player.sendMessage('Wow, that was an amazing kebab! You feel really invigorated.');
            MELEE.forEach(skill => changeSkill(player, skill, 2));
            changeSkill(player, 'hitpoints', { base: 7, percent: 24 });
        } else if (roll <= 9) {
            player.sendMessage('That was a good kebab. You feel a lot better.');
            changeSkill(player, 'hitpoints', { base: 6, percent: 14 });
        } else if (roll <= 29) {
            healSome(player, 3, 7);
        } else if (roll === 30) {
            player.sendMessage("That kebab didn't seem to do a lot.");
        } else if (roll === 31) {
            dodgy(player);
        } else {
            player.sendMessage('That tasted very dodgy. You feel very ill.');
            MELEE.filter(skill => player.skills[skill].level > 2).forEach(skill => changeSkill(player, skill, -3));
            drainSome(player, 4);
            player.sendMessage('Eating the kebab has done damage to some of your stats.');
        }
    },
    'super kebab': player => {
        player.sendMessage('You eat the extra-hot kebab.');
        const roll = randomBetween(1, 32);
        if (roll <= 20) {
            healSome(player, 3, 7);
        } else if (roll === 32) {
            dodgy(player);
        }
    },
    // UNVERIFIED (FO-1): 2 in 32 heal. The OSRS wiki says it "will usually heal nothing when eaten, but sometimes heals for
    // 9", with no number. Lost City 377 heals 30 in 32, but contradicts itself: its comment says "1/32 chance to do nothing"
    // and its code does nothing 2 in 32. So its odds are turned round. A count of them would settle it
    'bad ugthanki kebab': player => {
        player.sendMessage('You eat the ugthanki kebab.');
        if (randomBetween(1, 32) <= 2 && changeSkill(player, 'hitpoints', 9)) {
            player.sendMessage('It heals some health.');
        }
    },
    // Up to 15, and never the last hitpoint (the wiki); the words are Lost City's and the wiki's
    nightshade: player => {
        player.sendMessage('You eat the nightshade...');
        player.sendMessage('The nightshade was highly poisonous.');
        dealDamage(player, { damage: Math.min(15, player.skills.hitpoints.level - 1), kind: 'poison' });
        dialogue([player], [player => [Emote.ANGRY, 'Ahhhh! What have I done!']]).catch(() => undefined);
    },
    // Five, as a poison splat, from six hitpoints up; it does not poison (the wiki's Poison karambwan)
    'poor karambwan': player => {
        player.sendMessage('You eat the Karambwan.');
        player.sendMessage('It tastes ... painful.');
        if (player.skills.hitpoints.level >= 6) {
            dealDamage(player, { damage: 5, kind: 'poison' });
        }
    },
    // Lost City 377's strange fruit: thirty in a hundred of the run energy, and poison is cured and kept off for one run
    'strange fruit': player => {
        player.sendMessage('You eat the fruit.');
        player.sendMessage('It tastes great, some of your energy is restored!');
        player.setRunEnergy(player.runEnergy + 3000);
        curePoison(player, 1);
    },
};
