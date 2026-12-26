import type { NpcDetails } from '@engine/config/npc-config';
import { combatLevelOf } from '@engine/world/actor/skills';
import { maxHit, npcEffectiveLevel } from '@plugins/combat/core/formulas';
import { spellByKey } from '@plugins/combat/core/spells';
import { definedNpc } from './npcs';
import type { Origins } from './origins';

/** What a monster is made of, in the order the list shows it. `ranged` and `magic` only for one that attacks so. */
export const FIELDS = [
    'attack',
    'strength',
    'defence',
    'hitpoints',
    'ranged',
    'magic',
    'speed',
    'maxHit',
    'attackAnimation',
    'blockAnimation',
    'deathAnimation',
    'attackSound',
    'blockSound',
    'deathSound',
    'drops',
    'respawn',
    'examine',
] as const;
export type Field = (typeof FIELDS)[number];

/** Where our config keeps each; the max hit is worked out and the examine has a file of its own. */
const PATHS: Partial<Record<Field, string[]>> = {
    attack: ['skills', 'attack'],
    strength: ['skills', 'strength'],
    defence: ['skills', 'defence'],
    hitpoints: ['skills', 'hitpoints'],
    ranged: ['skills', 'ranged'],
    magic: ['skills', 'magic'],
    speed: ['offensive_stats', 'speed'],
    attackAnimation: ['animations', 'attack'],
    blockAnimation: ['animations', 'defend'],
    deathAnimation: ['animations', 'death'],
    attackSound: ['combat', 'sounds', 'attack'],
    blockSound: ['combat', 'sounds', 'defend'],
    deathSound: ['combat', 'sounds', 'death'],
    drops: ['drop_table'],
    respawn: ['respawn_time'],
};

/** What the game does where the config says nothing (skills.ts, strategies/npc.ts, death.ts, world.ts). */
export const FALLBACKS: Record<Exclude<Field, 'maxHit'>, string> = {
    attack: '1',
    strength: '1',
    defence: '1',
    hitpoints: '10',
    ranged: '1',
    magic: '1',
    speed: '4 ticks',
    attackAnimation: 'stands still',
    blockAnimation: 'stands still',
    deathAnimation: "the player's, 836",
    attackSound: 'silent',
    blockSound: 'silent',
    deathSound: 'silent',
    drops: 'nothing',
    respawn: '100 ticks',
    examine: 'says nothing',
};

export interface Value {
    /** As it is in the game now; undefined where nobody says and the fallback stands in. */
    is?: string;
    /** `own`, `<the base NPC>'s`, `preset <key>`, `attacks` for one each attack has for itself, `worked out`, or why it has none. */
    from?: string;
}

export interface Monster {
    id: number;
    key: string;
    name: string;
    level: number;
    stand?: number;
    /** False for one that offers Attack with no combat config: "You can't attack this npc." */
    fights: boolean;
    values: Partial<Record<Field, Value>>;
    /** The combat level its stats make, by the players' formula. */
    statsMake: number;
}

const ATTACK = /^(attack|fight)$/i;

/** Whether an NPC offers a fight: by its own options, or by those of something a varbit turns it into. */
export const isAttackable = (key: string): boolean => {
    const npc = definedNpc(key);
    return !!npc && npc.forms.some(form => (form.options ?? []).some(option => ATTACK.test(option ?? '')));
};

/** The hardest it can hit with any of its attacks, as the fight's own rolls have it. */
const hardestHit = ({ skills = {}, offensiveStats = {}, combat }: NpcDetails): { hit: number; needs: Field } => {
    const hits = (combat?.attacks ?? []).map((attack): { hit: number; needs: Field } => {
        if (attack.type === 'magic') {
            return { hit: attack.maxHit ?? (attack.spell ? (spellByKey(attack.spell)?.maxHit ?? 0) : 0), needs: 'magic' };
        }
        if (attack.type === 'ranged') {
            const own = maxHit(npcEffectiveLevel(skills.ranged ?? 1), offensiveStats.rangedStrength ?? 0);
            return { hit: attack.maxHit ?? own, needs: 'ranged' };
        }
        return { hit: attack.maxHit ?? maxHit(npcEffectiveLevel(skills.strength ?? 1), offensiveStats.strength ?? 0), needs: 'strength' };
    });
    return hits.reduce((best, each) => (each.hit > best.hit ? each : best), { hit: 0, needs: 'strength' });
};

/** @param examineOf what examining an NPC of an id says: asked for the form that offers the fight, the one a player clicks. */
export const monsterOf = (key: string, origins: Origins, examineOf: (id: number) => string | null): Monster | null => {
    const npc = definedNpc(key);
    if (!npc) {
        return null;
    }
    const { details, forms } = npc;
    const shown = forms.find(form => (form.options ?? []).some(option => ATTACK.test(option ?? ''))) ?? details;
    const { skills = {}, offensiveStats = {}, combatAnimations = {}, combat, dropTable, respawnTime } = details;
    const attacks = combat?.attacks ?? [];
    const uses = (type: string): boolean => attacks.some(attack => attack.type === type);
    const everyAttack = (has: (attack: (typeof attacks)[number]) => unknown): boolean =>
        attacks.length > 0 && attacks.every(attack => has(attack) !== undefined);

    const now: Partial<Record<Field, unknown>> = {
        attack: skills.attack,
        strength: skills.strength,
        defence: skills.defence,
        hitpoints: skills.hitpoints,
        ...(uses('ranged') ? { ranged: skills.ranged } : {}),
        ...(uses('magic') ? { magic: skills.magic } : {}),
        speed: offensiveStats.speed,
        attackAnimation: combatAnimations.attack,
        blockAnimation: combatAnimations.defend,
        deathAnimation: combatAnimations.death,
        attackSound: combat?.sounds?.attack,
        blockSound: combat?.sounds?.defend,
        deathSound: combat?.sounds?.death,
        drops: dropTable?.length ? `${dropTable.length} rows` : undefined,
        respawn: respawnTime,
    };
    const values: Monster['values'] = {};
    for (const [field, value] of Object.entries(now) as [Field, unknown][]) {
        values[field] = value === undefined ? {} : { is: [value].flat().join('/'), from: origins.of(key, PATHS[field]!) };
    }
    // A fighter whose every attack has its own needs none in general
    if (!values.attackAnimation!.is && everyAttack(attack => attack.animation)) {
        values.attackAnimation = { is: attacks.map(attack => attack.animation).join('/'), from: 'attacks' };
    }
    // The god spells are silent as they are cast, and heard as they strike
    const spellSound = (key: string) => spellByKey(key)?.sounds?.cast ?? spellByKey(key)?.sounds?.hit;
    const soundOf = (attack: (typeof attacks)[number]) => attack.sound ?? (attack.spell ? spellSound(attack.spell) : undefined);
    if (!values.attackSound!.is && everyAttack(soundOf)) {
        values.attackSound = { is: attacks.map(soundOf).join('/'), from: 'attacks' };
    }
    const { hit, needs } = hardestHit(details);
    const known = attacks.some(attack => attack.maxHit !== undefined || attack.spell) || skills[needs] !== undefined;
    values.maxHit = known ? { is: String(hit), from: 'worked out' } : {};
    const examine = examineOf(shown.gameId);
    values.examine = examine ? { is: examine, from: 'own' } : {};
    for (const field of FIELDS) {
        const reason = origins.nothing(key, field);
        if (reason && values[field] && values[field]!.is === undefined) {
            values[field] = { is: 'none', from: reason };
        }
    }

    const level = (skill: string, start = 1): number => skills[skill] ?? start;
    return {
        id: details.gameId,
        key,
        name: shown.name ?? key,
        level: shown.combatLevel ?? 0,
        stand: details.animations?.stand,
        fights: combat !== undefined,
        values,
        statsMake: combatLevelOf({
            attack: level('attack'),
            strength: level('strength'),
            defence: level('defence'),
            hitpoints: level('hitpoints', 10),
            prayer: level('prayer'),
            ranged: level('ranged'),
            magic: level('magic'),
        }),
    };
};

/**
 * Whether its numbers make another level than the cache shows. The cache's is of 31 October 2006, so numbers changed since give themselves away by
 * it; but some of Jagex's own never fitted (the Dagannoth Kings), and those have a reason in known-levels.json.
 */
export const offItsLevel = ({ fights, level, statsMake }: Pick<Monster, 'fights' | 'level' | 'statsMake'>): boolean =>
    fights && level > 0 && statsMake !== level;

/** The values nobody gives it, and for which the game falls back on something. */
export const missingOf = ({ values }: Monster): Field[] => FIELDS.filter(field => values[field] && values[field]!.is === undefined);
