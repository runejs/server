import { writeFileSync } from 'fs';
import { join } from 'path';

import { type EquipmentSlot, equipmentIndex } from '@engine/config/item-config';
import { Rights } from '@engine/world/actor/player/player';
import { type PlayerSave, type PlayerSettings, defaultAppearance, defaultSettings } from '@engine/world/actor/player/player-data';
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
    /**
     * Worn items by slot. A bare number is one of that item.
     */
    equipment?: Partial<Record<EquipmentSlot, number | Item>>;
    rights?: 'user' | 'admin';
    /**
     * Run energy as a whole percentage; full when not given.
     */
    runEnergy?: number;
    /**
     * Settings the account logs in with; whatever is not given is the default. `runEnabled` is the one a
     * scene usually wants.
     */
    settings?: Partial<PlayerSettings>;
    /**
     * Quest progress the account logs in with, by quest id: a stage number, or 'complete'.
     */
    quests?: { [questId: string]: number | 'complete' };
    /**
     * Write no save: the account logs in for the first time, set up by the server's new-player config, and sees the
     * character-design screen. Every other field is ignored.
     */
    newPlayer?: boolean;
    /**
     * Log in with exactly this save, one the server wrote (a player's save read back before a restart). Every other
     * field is ignored.
     */
    save?: PlayerSave;
}

const DEFAULT_SPAWN = { x: 3231, y: 3239, level: 0 };
const INVENTORY_SIZE = 28;
const EQUIPMENT_SIZE = 14;

const asItem = (item: number | Item): Item => (typeof item === 'number' ? { itemId: item, amount: 1 } : item);

/**
 * Writes a save for `username` built from the placement, so the account logs in as a returning player, already
 * placed, and never sees the character-design screen. Everything not placed is what a brand-new player gets.
 */
export const writePlacedSave = (saveDir: string, username: string, placement: PlayerPlacement): string => {
    if (placement.save) {
        const path = join(saveDir, `${username.toLowerCase()}.json`);
        writeFileSync(path, JSON.stringify({ ...placement.save, username }, null, 4));
        return path;
    }
    const { at, skills: skillLevels, inventory, equipment, rights, quests, settings: settingOverrides, runEnergy } = placement;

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
        items[slot] = asItem(item);
    });

    const worn: (Item | null)[] = new Array(EQUIPMENT_SIZE).fill(null);
    for (const [slot, item] of Object.entries(equipment ?? {})) {
        worn[equipmentIndex(slot as EquipmentSlot)] = asItem(item!);
    }

    const save: PlayerSave = {
        username,
        passwordHash: '',
        rights: rights === 'admin' ? Rights.ADMIN : Rights.USER,
        position: { x: at?.x ?? DEFAULT_SPAWN.x, y: at?.y ?? DEFAULT_SPAWN.y, level: at?.level ?? DEFAULT_SPAWN.level },
        lastLogin: { date: new Date(), address: '127.0.0.1' },
        appearance: defaultAppearance(),
        inventory: items,
        bank: [],
        equipment: worn,
        skills: skills.values,
        settings: { ...defaultSettings(), ...settingOverrides },
        savedMetadata: { tutorialProgress: 0, tutorialComplete: true },
        runEnergy: runEnergy === undefined ? undefined : runEnergy * 100,
        questList: Object.entries(quests ?? {}).map(([questId, progress]) => ({
            questId,
            progress,
            complete: progress === 'complete',
            metadata: {},
        })),
        musicTracks: [],
        achievements: [],
        friendsList: [],
        ignoreList: [],
    };

    const path = join(saveDir, `${username.toLowerCase()}.json`);
    writeFileSync(path, JSON.stringify(save, null, 4));
    return path;
};
