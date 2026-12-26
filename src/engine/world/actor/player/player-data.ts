import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { join } from 'path';
import { itemIdentity } from '@engine/config/config-handler';
import type { PlayerQuest } from '@engine/config/quest-config';
import type { PrivateChatMode, SavedSocial } from '@engine/social/social';
import { hasValueNotNull } from '@engine/util/data';
import type { SkillValue } from '@engine/world/actor/skills';
import type { Item } from '@engine/world/items/item';
import { MusicPlayerLoopMode, MusicPlayerMode } from '@engine/world/sound/music';
import { logger } from '@runejs/common';
import { serverConfig } from '@server/game/game-server';
import type { Player } from './player';
import { type SavedItem, writeSaveItems } from './saved-items';

/**
 * Where player saves live: the configured path, or the repository default when no config has been loaded.
 */
export const saveDirectory = (): string => serverConfig?.playerSavePath || join('data', 'saves');

const saveFilePath = (username: string): string => join(saveDirectory(), username.toLowerCase() + '.json');

export interface Appearance {
    gender: number;
    head: number;
    torso: number;
    arms: number;
    legs: number;
    hands: number;
    feet: number;
    facialHair: number;
    hairColor: number;
    torsoColor: number;
    legColor: number;
    feetColor: number;
    skinColor: number;
}

export class PlayerSettings {
    musicVolume: number = 0;
    musicPlayerMode: number = MusicPlayerMode.AUTO;
    musicPlayerLoopMode: number = MusicPlayerLoopMode.OFF;
    soundEffectVolume: number = 0;
    areaEffectVolume: number = 0;
    splitPrivateChatEnabled: boolean = false;
    twoMouseButtonsEnabled: boolean = true;
    screenBrightness: number = 2;
    chatEffectsEnabled: boolean = true;
    acceptAidEnabled: boolean = true;
    runEnabled: boolean = false;
    autoRetaliateEnabled: boolean = true;
    attackStyle: number = 0;
    bankInsertMode: number = 0;
    bankWithdrawNoteMode: number = 0;
    publicChatMode: number = 0;
    tradeMode: number = 0;
}

export interface PlayerSave {
    username: string;
    passwordHash: string;
    rights: number;
    position: {
        x: number;
        y: number;
        level: number;
    };
    lastLogin: {
        date: Date;
        address: string;
    };
    appearance: Appearance;
    /** Each item with its key beside its id: the key decides on load. Older saves have ids only. */
    inventory: (SavedItem | null)[];
    bank: (SavedItem | null)[];
    equipment: (SavedItem | null)[];
    skills: SkillValue[];
    /** The private chat mode is saved among the settings, though `social` has it in the game. */
    settings: PlayerSettings & { privateChatMode?: PrivateChatMode };
    savedMetadata: { [key: string]: any };
    /** Run energy in hundredths of a percent, 0 to 10000; an older save without it logs in full. */
    runEnergy?: number;
    questList: PlayerQuest[];
    musicTracks: Array<number>;
    achievements: string[];
    friendsList: string[];
    ignoreList: string[];
}

export const defaultAppearance = (): Appearance => {
    return {
        gender: 0,
        head: 0,
        torso: 18,
        arms: 26,
        legs: 36,
        hands: 33,
        feet: 42,
        facialHair: 10,
        hairColor: 0,
        torsoColor: 0,
        legColor: 0,
        feetColor: 0,
        skinColor: 0,
    } as Appearance;
};

export const defaultSettings = (): PlayerSettings => {
    return new PlayerSettings();
};

export const validateSettings = (player: Player): void => {
    const existingKeys = Object.keys(player.settings);
    const newSettings = new PlayerSettings();
    const newKeys = Object.keys(newSettings);

    if (newKeys.length === existingKeys.length) {
        return;
    }

    const missingKeys = newKeys.filter(key => existingKeys.indexOf(key) === -1);
    for (const key of missingKeys) {
        player.settings[key] = newSettings[key];
    }
};

/** The settings of a save, without the private chat mode among them. */
export const loadSettings = ({ settings }: Pick<PlayerSave, 'settings'>): PlayerSettings => {
    const { privateChatMode: _, ...others } = settings ?? defaultSettings();
    return others;
};

export const loadSocial = ({
    friendsList,
    ignoreList,
    settings,
}: Pick<PlayerSave, 'friendsList' | 'ignoreList' | 'settings'>): SavedSocial => ({
    friends: friendsList,
    ignored: ignoreList,
    chatMode: settings?.privateChatMode,
});

export function savePlayerData(player: Player): boolean {
    const filePath = saveFilePath(player.username);
    // Out of an arena, as a logout has it: its copy of a place is gone by the next login, and a map put together lies where the world has nothing
    const position = player.arena?.returnPosition ?? player.position;

    const playerSave: PlayerSave = {
        username: player.username,
        passwordHash: player.passwordHash,
        position: {
            x: position.x,
            y: position.y,
            level: position.level > 3 ? 0 : position.level,
        },
        lastLogin: {
            date: player.loginDate,
            address: player.lastAddress,
        },
        rights: player.rights.valueOf(),
        appearance: player.appearance,
        inventory: player.inventory.items,
        bank: player.bank.items.filter(item => {
            return hasValueNotNull(item);
        }),
        equipment: player.equipment.items,
        skills: player.skills.values,
        settings: { ...player.settings, privateChatMode: player.social.chatMode },
        savedMetadata: player.savedMetadata,
        runEnergy: player.runEnergy,
        questList: player.quests,
        musicTracks: player.musicTracks,
        achievements: player.achievements,
        friendsList: [...player.social.friends],
        ignoreList: [...player.social.ignored],
    };

    try {
        // Put in the old one's place whole: a server killed in the middle of writing leaves the save as it was, not half a file
        writeFileSync(`${filePath}.new`, JSON.stringify(writeSaveItems(playerSave, itemIdentity), null, 4));
        renameSync(`${filePath}.new`, filePath);
        return true;
    } catch (error) {
        logger.error(`Error saving player data for ${player.username}.`);
        return false;
    }
}

/**
 * The quest id the mini tutorial kept its progress under until December 2026, when it stopped posing as a quest (it
 * took Demon Slayer's quest-tab line). Anyone who ever spoke to the RuneScape Guide has an entry under it.
 */
const TUTORIAL_QUEST_ID = 'tyn:goblin_diplomacy';

/**
 * Brings a save written by an older server up to date. Moves the mini tutorial's old quest entry into the saved metadata
 * it had after that (`tutorialProgress`, `tutorialComplete`), keeping whatever is there already, and drops it from the
 * quest list. Nothing has read either since Tutorial Island replaced it (its own step is `tutorialIslandStep`). A save already current comes back unchanged.
 */
export function migrateSave(playerSave: PlayerSave): PlayerSave {
    const questList = playerSave.questList ?? [];
    const tutorial = questList.find(quest => quest.questId === TUTORIAL_QUEST_ID);
    if (tutorial) {
        const savedMetadata = (playerSave.savedMetadata ??= {});
        if (tutorial.complete || tutorial.progress === 'complete') {
            savedMetadata.tutorialComplete = true;
        } else if (typeof tutorial.progress === 'number') {
            savedMetadata.tutorialProgress = Math.max(savedMetadata.tutorialProgress ?? 0, tutorial.progress);
        }
        playerSave.questList = questList.filter(quest => quest.questId !== TUTORIAL_QUEST_ID);
    }
    return playerSave;
}

export function playerExists(username: string): boolean {
    return existsSync(saveFilePath(username));
}

export function loadPlayerSave(username: string): PlayerSave | null {
    const filePath = saveFilePath(username);

    if (!existsSync(filePath)) {
        return null;
    }

    const fileData = readFileSync(filePath, 'utf8');

    if (!fileData) {
        return null;
    }

    try {
        const playerSave = JSON.parse(fileData) as PlayerSave;
        if (playerSave?.position?.level > 3) {
            playerSave.position.level = 0;
        }
        return migrateSave(playerSave);
    } catch (error) {
        logger.error(`Malformed player save data for ${username}.`);
        return null;
    }
}
