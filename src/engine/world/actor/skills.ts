import { jingleEvents } from '@engine/config/config-handler';
import { startsWithVowel } from '@engine/util/strings';
import type { Player } from '@engine/world/actor/player/player';
import { gfxIds } from '@engine/world/config/gfx-ids';
import { serverConfig } from '@server/game/game-server';
import type { Actor } from './actor';
import { isPlayer } from './util';

export enum Skill {
    ATTACK,
    DEFENCE,
    STRENGTH,
    HITPOINTS,
    RANGED,
    PRAYER,
    MAGIC,
    COOKING,
    WOODCUTTING,
    FLETCHING,
    FISHING,
    FIREMAKING,
    CRAFTING,
    SMITHING,
    MINING,
    HERBLORE,
    AGILITY,
    THIEVING,
    SLAYER,
    FARMING,
    RUNECRAFTING,
    CONSTRUCTION = 22,
}

export type SkillName =
    | 'attack'
    | 'defence'
    | 'strength'
    | 'hitpoints'
    | 'ranged'
    | 'prayer'
    | 'magic'
    | 'cooking'
    | 'woodcutting'
    | 'fletching'
    | 'fishing'
    | 'firemaking'
    | 'crafting'
    | 'smithing'
    | 'mining'
    | 'herblore'
    | 'agility'
    | 'thieving'
    | 'slayer'
    | 'farming'
    | 'runecrafting'
    | 'construction';

/**
 * What to pass `Skills.addExp` for a skill to gain `needed` experience: addExp multiplies by the server's experience
 * rate, so this divides by it, rounded up to a tenth (the game's smallest amount) so a rounding error never leaves
 * the skill just short.
 */
export const expToAddFor = (needed: number, expRate: number): number => Math.ceil((needed * 10) / expRate) / 10;

export interface SkillDetail {
    readonly name: string;
    readonly advancementWidgetId?: number;
}

/** What a level-up says of a skill with words of its own. */
const LEVEL_UP_WORDS: Partial<Record<Skill, { chat?: string; box?: string; now: string }>> = {
    [Skill.HITPOINTS]: { now: 'hitpoints are' },
    [Skill.RANGED]: { chat: 'ranging', now: 'ranging level is' },
    [Skill.RUNECRAFTING]: { chat: 'runecraft', box: 'runecraft', now: 'runecraft level is' },
};

/**
 * What a player who gains a level is told: a line in the chat, and the two of the box. Lost City 377's levelup.dbrow, and on
 * film for ranged (OnW0ZwXLze4, 10 June 2006, at 7:00; its chat line, where Lost City has "ranged", ztZe1OwCQqk, 4 August 2006,
 * at 0:06), hitpoints (xb1PjNHJW8w, 2 January 2007, at 6:21) and runecrafting (KIuXgWDMYbk, 5 June 2006, at 0:22).
 */
export const levelUpLines = (skill: Skill, level: number): { chat: string; box: [string, string] } => {
    const name = skillDetails[skill].name.toLowerCase();
    const words = LEVEL_UP_WORDS[skill];
    const advanced = (called: string): string =>
        `Congratulations, you just advanced ${startsWithVowel(called) ? 'an' : 'a'} ${called} level.`;
    return {
        chat: advanced(words?.chat ?? name),
        box: [advanced(words?.box ?? name), `Your ${words?.now ?? `${name} level is`} now ${level}.`],
    };
};

export const skillDetails: SkillDetail[] = [
    { name: 'Attack', advancementWidgetId: 158 },
    { name: 'Defence', advancementWidgetId: 161 },
    { name: 'Strength', advancementWidgetId: 175 },
    { name: 'Hitpoints', advancementWidgetId: 167 },
    { name: 'Ranged', advancementWidgetId: 171 },
    { name: 'Prayer', advancementWidgetId: 170 },
    { name: 'Magic', advancementWidgetId: 168 },
    { name: 'Cooking', advancementWidgetId: 159 },
    { name: 'Woodcutting', advancementWidgetId: 177 },
    { name: 'Fletching', advancementWidgetId: 165 },
    { name: 'Fishing', advancementWidgetId: 164 },
    { name: 'Firemaking', advancementWidgetId: 163 },
    { name: 'Crafting', advancementWidgetId: 160 },
    { name: 'Smithing', advancementWidgetId: 174 },
    { name: 'Mining', advancementWidgetId: 169 },
    { name: 'Herblore', advancementWidgetId: 166 },
    { name: 'Agility', advancementWidgetId: 157 },
    { name: 'Thieving', advancementWidgetId: 176 },
    { name: 'Slayer', advancementWidgetId: 173 },
    { name: 'Farming', advancementWidgetId: 162 },
    { name: 'Runecrafting', advancementWidgetId: 172 },
    null as unknown as SkillDetail, // (Jameskmonger) this is a placeholder
    { name: 'Construction' },
];

export interface SkillValue {
    exp: number;
    level: number;
    modifiedLevel?: number;
}

export class SkillShortcut {
    public constructor(
        private skills: Skills,
        private skillName: SkillName,
    ) {}

    public addExp(exp: number): void {
        this.skills.addExp(this.skillName, exp);
    }

    public set level(value: number) {
        this.skills.setLevel(this.skillName, value);
    }

    public get level(): number {
        return this.skills.getLevel(this.skillName);
    }

    public set exp(value: number) {
        this.skills.setExp(this.skillName, value);
    }

    public get exp(): number {
        return this.skills.get(this.skillName).exp;
    }

    public get levelForExp(): number {
        return this.skills.getLevelForExp(this.exp);
    }
}

type SkillShortcutMap = {
    [skillName in SkillName]: SkillShortcut;
};

class SkillShortcuts implements SkillShortcutMap {
    agility: SkillShortcut;
    attack: SkillShortcut;
    construction: SkillShortcut;
    cooking: SkillShortcut;
    crafting: SkillShortcut;
    defence: SkillShortcut;
    farming: SkillShortcut;
    firemaking: SkillShortcut;
    fishing: SkillShortcut;
    fletching: SkillShortcut;
    herblore: SkillShortcut;
    hitpoints: SkillShortcut;
    magic: SkillShortcut;
    mining: SkillShortcut;
    prayer: SkillShortcut;
    ranged: SkillShortcut;
    runecrafting: SkillShortcut;
    slayer: SkillShortcut;
    smithing: SkillShortcut;
    strength: SkillShortcut;
    thieving: SkillShortcut;
    woodcutting: SkillShortcut;
}

/**
 * The combat level from base levels, as the game works it out: a quarter of Defence, Hitpoints and half of Prayer,
 * plus the best of 0.325 of Attack and Strength together or 0.325 of one and a half times Ranged or Magic, rounded
 * down each time (Ranged 99 with everything else at its start is level 50, not 51).
 */
export const combatLevelOf = (levels: {
    attack: number;
    strength: number;
    defence: number;
    hitpoints: number;
    prayer: number;
    ranged: number;
    magic: number;
}): number => {
    const base = 0.25 * (levels.defence + levels.hitpoints + Math.floor(levels.prayer / 2));
    const melee = 0.325 * (levels.attack + levels.strength);
    const ranged = 0.325 * Math.floor((levels.ranged * 3) / 2);
    const magic = 0.325 * Math.floor((levels.magic * 3) / 2);
    return Math.floor(base + Math.max(melee, ranged, magic));
};

export class Skills extends SkillShortcuts {
    private static EXPERIENCE_LOOKUP_TABLE: number[] = [
        0, 83, 174, 276, 388, 512, 650, 801, 969, 1154, 1358, 1584, 1833, 2107, 2411, 2746, 3115, 3523, 3973, 4470, 5018, 5624, 6291, 7028,
        7842, 8740, 9730, 10824, 12031, 13363, 14833, 16456, 18247, 20224, 22406, 24815, 27473, 30408, 33648, 37224, 41171, 45529, 50339,
        55649, 61512, 67983, 75127, 83014, 91721, 101333, 111945, 123660, 136594, 150872, 166636, 184040, 203254, 224466, 247886, 273742,
        302288, 333804, 368599, 407015, 449428, 496254, 547953, 605032, 668051, 737627, 814445, 899257, 992895, 1096278, 1210421, 1336443,
        1475581, 1629200, 1798808, 1986068, 2192818, 2421087, 2673114, 2951373, 3258594, 3597792, 3972294, 4385776, 4842295, 5346332,
        5902831, 6517253, 7195629, 7944614, 8771558, 9684577, 10692629, 11805606, 13034431,
    ];

    private static MAXIMUM_EXPERIENCE: number = 200000000;
    private static MINIMUM_LEVEL: number = 0;
    private static MAXIMUM_LEVEL: number = 99;
    private static MAXIMUM_INDEX: number = Skills.EXPERIENCE_LOOKUP_TABLE.length - 1;

    private _values: SkillValue[];

    public constructor(
        private actor: Actor,
        values?: SkillValue[],
    ) {
        super();

        Object.keys(Skill)
            .map(skillName => skillName.toLowerCase())
            .forEach(skillName => (this[skillName] = new SkillShortcut(this, skillName as SkillName)));

        if (values) {
            this._values = values;
        } else {
            this._values = this.defaultValues();
        }
    }

    private static confine(value: number, min: number, max: number): number {
        return Math.max(min, Math.min(value, max));
    }

    public setHitpoints(hitpoints: number): void {
        this.setLevel(Skill.HITPOINTS, hitpoints);
    }

    public getTotalLevel(): number {
        return this._values.map(skillValue => skillValue.level).reduce((accumulator, currentValue) => accumulator + currentValue);
    }

    /**
     * The combat level, from the levels the experience gives: a boost or a wound does not change it.
     */
    public getCombatLevel(): number {
        return combatLevelOf({
            attack: this.attack.levelForExp,
            strength: this.strength.levelForExp,
            defence: this.defence.levelForExp,
            hitpoints: this.hitpoints.levelForExp,
            prayer: this.prayer.levelForExp,
            ranged: this.ranged.levelForExp,
            magic: this.magic.levelForExp,
        });
    }

    public getLevel(skill: number | SkillName, ignoreLevelModifications: boolean = false): number {
        const s = this.get(skill);
        return s.modifiedLevel !== undefined && !ignoreLevelModifications ? s.modifiedLevel : s.level;
    }

    public hasLevel(skill: number | SkillName, level: number, ignoreLevelModifications: boolean = false): boolean {
        return this.getLevel(skill, ignoreLevelModifications) >= level;
    }

    public getLevelForExp(exp: number, index: number | undefined = undefined): number {
        const start = Skills.confine(index || Skills.MAXIMUM_INDEX, Skills.MINIMUM_LEVEL, Skills.MAXIMUM_INDEX);
        for (let level = start; level >= 1; level--) {
            const requirement = Skills.EXPERIENCE_LOOKUP_TABLE[level];
            if (exp >= requirement) {
                return level + 1;
            }
        }
        return 1;
    }

    public getExpForLevel(level: number): number {
        const index = Skills.confine(level - 1, Skills.MINIMUM_LEVEL, Skills.MAXIMUM_INDEX);
        return Skills.EXPERIENCE_LOOKUP_TABLE[index];
    }

    /**
     * The experience a skill still needs for its next level, or 0 at the highest. The level is the one its experience
     * gives: a boost or a drain does not count.
     */
    public expToNextLevel(skill: number | SkillName): number {
        const exp = this.get(skill).exp;
        const level = this.getLevelForExp(exp);
        if (level > Skills.MAXIMUM_INDEX) {
            return 0;
        }
        return this.getExpForLevel(level + 1) - exp;
    }

    /**
     * The level at which a skill stops gaining experience, for content that teaches skills only so far; none, and they go
     * on to the game's own limit.
     */
    public experienceLimit?: number;

    public addExp(skill: number | SkillName, exp: number): void {
        const currentExp = this.get(skill).exp;
        const currentLevel = this.getLevelForExp(currentExp);
        if (this.experienceLimit !== undefined && currentLevel >= this.experienceLimit) {
            return;
        }
        let finalExp = currentExp + exp * serverConfig.expRate;
        if (finalExp > Skills.MAXIMUM_EXPERIENCE) {
            finalExp = Skills.MAXIMUM_EXPERIENCE;
        }

        const finalLevel = this.getLevelForExp(finalExp);

        this.setExp(skill, finalExp);

        // The current level keeps any boost or drain: a level gained raises it by as much, as in the game, and the
        // client is told the current level, not the one the experience alone gives.
        if (currentLevel !== finalLevel) {
            this.setLevel(skill, this.get(skill).level + (finalLevel - currentLevel));
        }

        if (isPlayer(this.actor)) {
            this.actor.outgoingPackets.updateSkill(this.getSkillId(skill), this.get(skill).level, finalExp);
        }

        if (currentLevel !== finalLevel) {
            if (isPlayer(this.actor)) {
                const achievementDetails = skillDetails[this.getSkillId(skill)];
                if (!achievementDetails) {
                    return;
                }

                // Not on this tick, where it would interrupt what gave the experience (a teleport), nor while a quest's
                // scroll or a conversation is open: opened under the scroll, it was closed with it, unseen
                const player = this.actor;
                void player.showWhenFree(
                    () => {
                        player.sendMessage(levelUpLines(this.getSkillId(skill), finalLevel).chat);
                        // The skill's jingle, or its other one on a level that unlocks something
                        const jingle = jingleEvents.levelUp(Skill[this.getSkillId(skill)]?.toLowerCase() ?? '', finalLevel);
                        if (jingle) {
                            player.music.jingle(jingle);
                        }
                        this.showLevelUpDialogue(skill, finalLevel);
                    },
                    { wait: 1, isOfALevel: true },
                );
            }
        }
    }

    public showLevelUpDialogue(skill: number | SkillName, level: number): void {
        if (!isPlayer(this.actor)) {
            return;
        }

        const player = this.actor;
        const achievementDetails = skillDetails[this.getSkillId(skill)];
        const widgetId = achievementDetails.advancementWidgetId;

        if (!widgetId) {
            return;
        }

        const [advanced, now] = levelUpLines(this.getSkillId(skill), level).box;
        player.modifyWidget(widgetId, { childId: 0, text: `<col=000080>${advanced}</col>` });
        player.modifyWidget(widgetId, { childId: 1, text: now });

        player.interfaceState.openWidget(widgetId, {
            slot: 'chatbox',
            multi: true,
            tellsOfALevel: true,
        });

        // 124 high: OSRS recording 3275, every one of its fireworks, and Lost City 377's levelup
        player.playGraphics({ id: gfxIds.levelUpFireworks, delay: 0, height: 124 });
        // @TODO sounds
    }

    public getSkillId(skill: number | SkillName): number {
        if (typeof skill === 'number') {
            return skill;
        } else {
            const skillName = skill.toString().toUpperCase();
            return Skill[skillName].valueOf();
        }
    }

    public get(skill: number | SkillName): SkillValue {
        if (typeof skill === 'number') {
            return this._values[skill];
        } else {
            const skillName = skill.toString().toUpperCase();
            return this._values[Skill[skillName].valueOf()];
        }
    }

    public setExp(skill: number | SkillName, exp: number): void {
        const skillId = this.getSkillId(skill);
        this._values[skillId].exp = exp;
    }

    public setLevel(skill: number | SkillName, level: number): void {
        const skillId = this.getSkillId(skill);
        this._values[skillId].level = level;
    }

    /**
     * Every skill back to its starting value: level 1, and 10 hitpoints.
     */
    public reset(): void {
        this._values = this.defaultValues();
    }

    private defaultValues(): SkillValue[] {
        const values: SkillValue[] = [];
        skillDetails.forEach(() => values.push({ exp: 0, level: 1 }));
        values[Skill.HITPOINTS] = { exp: 1154, level: 10 };
        return values;
    }

    public get values(): SkillValue[] {
        return this._values;
    }

    public set values(value: SkillValue[]) {
        this._values = value;
    }
}
