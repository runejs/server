import { writeFileSync } from 'fs';
import { join } from 'path';

import { Rights } from '@engine/world/actor/player/player';
import { type PlayerSave, defaultAppearance, defaultSettings } from '@engine/world/actor/player/player-data';
import { type SkillName, Skills } from '@engine/world/actor/skills';
import type { Item } from '@engine/world/items/item';

export interface PlayerPlacement {
    at?: { x: number; y: number; level?: number };
    /**
     * Skill levels; experience is set to the minimum for each level.
     */
    skills?: Partial<Record<SkillName, number>>;
    /**
     * Inventory contents, slot by slot from the first. A bare number is one of that item.
     */
    inventory?: Array<number | Item>;
    rights?: 'user' | 'admin';
}

const DEFAULT_SPAWN = { x: 3231, y: 3239, level: 0 };
const INVENTORY_SIZE = 28;

/**
 * Writes a save for `username` built from the placement, so the account logs in as a returning player, already
 * placed, and never sees the character-design screen. Everything not placed is what a brand-new player gets.
 */
export const writePlacedSave = (saveDir: string, username: string, placement: PlayerPlacement): string => {
    const { at, skills: skillLevels, inventory, rights } = placement;

    const skills = new Skills(null as never);
    for (const [skill, level] of Object.entries(skillLevels ?? {})) {
        const skillName = skill as SkillName;
        skills.setLevel(skillName, level!);
        skills.setExp(skillName, skills.getExpForLevel(level!));
    }

    const items: (Item | null)[] = new Array(INVENTORY_SIZE).fill(null);
    (inventory ?? []).forEach((item, slot) => {
        if (slot >= INVENTORY_SIZE) {
            throw new Error(`The inventory holds ${INVENTORY_SIZE} items; ${inventory!.length} were placed.`);
        }
        items[slot] = typeof item === 'number' ? { itemId: item, amount: 1 } : item;
    });

    const save: PlayerSave = {
        username,
        passwordHash: '',
        rights: rights === 'admin' ? Rights.ADMIN : Rights.USER,
        position: { x: at?.x ?? DEFAULT_SPAWN.x, y: at?.y ?? DEFAULT_SPAWN.y, level: at?.level ?? DEFAULT_SPAWN.level },
        lastLogin: { date: new Date(), address: '127.0.0.1' },
        appearance: defaultAppearance(),
        inventory: items,
        bank: [],
        equipment: [],
        skills: skills.values,
        settings: defaultSettings(),
        savedMetadata: { tutorialProgress: 0, tutorialComplete: true },
        questList: [],
        musicTracks: [],
        achievements: [],
        friendsList: [],
        ignoreList: [],
    };

    const path = join(saveDir, `${username.toLowerCase()}.json`);
    writeFileSync(path, JSON.stringify(save, null, 4));
    return path;
};
