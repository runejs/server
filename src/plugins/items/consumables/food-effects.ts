import { randomBetween } from '@engine/util/rng';
import { Emote, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type SkillName, skillDetails } from '@engine/world/actor/skills';
import { drainCurrentStat } from '@plugins/combat/core/effects';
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

const HITPOINTS = 'Hitpoints';
const SKILLS = skillDetails.flatMap(detail => (detail ? [detail.name] : []));
const ALL_BUT_HITPOINTS = SKILLS.filter(name => name !== HITPOINTS);

/** Lowers a skill picked by chance; nothing under level 2 is lowered. Its name, or null when it was too low. */
const drainSome = (player: Player, by: number, among: string[]): string | null => {
    const name = among[randomBetween(0, among.length - 1)];
    const skill = name.toLowerCase() as SkillName;
    if (player.skills[skill].level <= 2) {
        return null;
    }
    if (name === HITPOINTS) {
        // A wound, and a deadly one to whoever has no more than that
        dealDamage(player, { damage: by, atOnce: true });
    } else {
        changeSkill(player, skill, -by);
    }
    return name;
};

const healSome = (player: Player, base: number, percent: number): void => {
    if (changeSkill(player, 'hitpoints', { base, percent })) {
        player.sendMessage('It heals some health.');
    }
};

const dodgy = (player: Player, among: string[]): void => {
    player.sendMessage('That tasted a bit dodgy. You feel a bit ill.');
    const drained = drainSome(player, 3, among);
    if (drained) {
        player.sendMessage(`Eating the kebab has damaged your ${drained} stat.`);
    }
};

/** What a very dodgy chalice does to a player with more hitpoints than the first number. */
const VERY_DODGY: [number, number][] = [
    [50, 49],
    [40, 39],
    [30, 29],
    [20, 19],
    [10, 9],
    [9, 6],
];

/** Damage from a drink, which never leaves less than two hitpoints. */
const hurtBy = (player: Player, damage: number): void => {
    const most = player.skills.hitpoints.level - 2;
    if (most > 0) {
        dealDamage(player, { damage: Math.min(damage, most) });
    }
};

/**
 * What the foods and drinks with an effect of their own do, by the name eating.json or drinks.json gives it; the food is gone and the bite shown
 * before. The kebabs' chances, amounts and lines are the OSRS wiki's, which has them of Mod Ash and of counted kebabs; the
 * worst kebab is recorded (OSRS cap1104).
 *
 * A bad kebab may hurt: "Kebabs can no longer reduce your Hitpoints and will affect a different skill instead" (the OSRS wiki, of 17 July 2007), "dealing three or
 * four hitpoints of damage" (the RuneScape wiki, 8 July 2007), "losing hitpoints" (the same, 13 November 2006). Three and four are what the two bad ones
 * take from a skill, so until then it was one of those it may fall on.
 *
 * UNVERIFIED (MF-199): that it falls on hitpoints as often as on another, that the line names them as it names the rest, and that the extra-hot kebab, of which
 * nobody says it, does not. A film of a bad one would settle the line.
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
            dodgy(player, SKILLS);
        } else {
            player.sendMessage('That tasted very dodgy. You feel very ill.');
            MELEE.filter(skill => player.skills[skill].level > 2).forEach(skill => changeSkill(player, skill, -3));
            drainSome(player, 4, SKILLS);
            player.sendMessage('Eating the kebab has done damage to some of your stats.');
        }
    },
    'super kebab': player => {
        player.sendMessage('You eat the extra-hot kebab.');
        const roll = randomBetween(1, 32);
        if (roll <= 20) {
            healSome(player, 3, 7);
        } else if (roll === 32) {
            dodgy(player, ALL_BUT_HITPOINTS);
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
    // UNVERIFIED (MT-28): the chances are the OSRS wiki's, from Mod Ash in 2020. The healing is Lost City 377's (6 and 14%, 7 and
    // 24%) and the RuneScape wiki's, which has the least of it, 3 and 7%, where Lost City has 6; the damage is Lost City's, which
    // leaves two hitpoints. A film or recording of 2006 of chalices drunk would test them
    'poison chalice': player => {
        player.sendMessage('You drink the strange green liquid.');
        const roll = randomBetween(1, 32);
        if (roll <= 9) {
            player.sendMessage('You feel a lot better.');
            changeSkill(player, 'hitpoints', { base: 6, percent: 14 });
            changeSkill(player, 'thieving', 1);
        } else if (roll <= 17) {
            player.sendMessage('You feel a little strange.');
            MELEE.forEach(skill => drainCurrentStat(player, skill, 1, 0));
            changeSkill(player, 'crafting', 1);
        } else if (roll <= 24) {
            player.sendMessage('It has a slight taste of apricot.');
        } else if (roll <= 28) {
            player.sendMessage('It heals some health.');
            changeSkill(player, 'hitpoints', { base: 3, percent: 7 });
        } else if (roll <= 30) {
            player.sendMessage('That tasted a bit dodgy.  You feel a bit ill.');
            hurtBy(player, 4);
        } else if (roll === 31) {
            player.sendMessage('That tasted very dodgy. You feel very ill.');
            const { level } = player.skills.hitpoints;
            hurtBy(player, VERY_DODGY.find(([over]) => level > over)?.[1] ?? 4);
            MELEE.forEach(skill => drainCurrentStat(player, skill, 1, 3));
        } else {
            player.sendMessage('Wow! That was amazing! You feel really invigorated.');
            changeSkill(player, 'hitpoints', { base: 7, percent: 24 });
            MELEE.forEach(skill => changeSkill(player, skill, 4));
        }
    },
};
