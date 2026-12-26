import { readFileSync } from 'node:fs';
import type { Player } from '@engine/world/actor/player/player';

const { ids } = JSON.parse(readFileSync('data/config/item-registry.json', 'utf8')) as { ids: Record<string, number> };
const idOf = (key: string): number => {
    if (ids[key] === undefined) {
        throw new Error(`no item ${key}`);
    }
    return ids[key];
};
jest.mock('@engine/config/item-keys', () => ({ gameId: (key: string) => idOf(key) }));
jest.mock('@engine/config/config-handler', () => ({ findItem: () => ({ groups: [] }), widgets: {} }));
jest.mock('@engine/world/actor/dialogue', () => ({ dialogue: jest.fn(), execute: (run: () => void) => run }));
jest.mock('@plugins/objects/bank/bank.plugin', () => ({ openBankInterface: jest.fn() }));
jest.mock('@plugins/objects/bank/bank-pin-screens', () => ({ openPinSettings: jest.fn() }));
jest.mock('@plugins/items/give-or-drop', () => ({
    giveOrDrop: (player: { giveItem: (item: object) => void }, item: object) => player.giveItem(item),
}));
jest.mock('@plugins/items/capes/skillcape-sale', () => ({
    canAffordSkillcape: () => true,
    hasRoomForSkillcape: () => true,
    isMaster: (player: { level: number }) => player.level === 99,
    sellSkillcape: jest.fn(),
}));

import { ItemContainer } from '@engine/world/items/item-container';
import { bankerTutor } from './banker-tutor';
import { cookingTutor } from './cooking-tutor';
import { craftingTutor } from './crafting-tutor';
import { fishingTutor } from './fishing-tutor';
import { claimed, mustWaitToClaim } from './gifts';
import { glassblower } from './glassblower';
import { lumbridgeGuide } from './lumbridge-guide';
import { claimFromMagicTutor, magicTutor } from './magic-tutor';
import { meleeTutor } from './melee-tutor';
import { miningTutor } from './mining-tutor';
import { prayerTutor } from './prayer-tutor';
import { claimFromRangedTutor, rangedTutor } from './ranged-tutor';
import { smithingApprentice } from './smithing-apprentice';
import { Talk } from './talk';
import { woodsmanTutor } from './woodsman-tutor';

/** The end of a walk that would go round a menu for ever. */
class Enough extends Error {}

const playerAt = (level: number, savedMetadata: Record<string, unknown> = {}) => {
    const inventory = new ItemContainer(28);
    return {
        level,
        username: 'novice',
        quests: [] as { questId: string; progress: number | 'complete' }[],
        inventory,
        equipment: new ItemContainer(14),
        bank: new ItemContainer(352),
        savedMetadata,
        position: { x: 3216, y: 3238, level: 0 },
        instance: { getTileModifications: () => ({ mods: { worldItems: [] } }) },
        skills: { get: () => ({ exp: 0 }), getLevelForExp: () => level, getCombatLevel: () => level },
        sendMessage: jest.fn(),
        removeItem: (slot: number) => inventory.remove(slot),
        giveItem: (item: { itemId: number; amount: number }) => {
            inventory.items[inventory.getFirstOpenSlot()] = { ...item };
            return true;
        },
    };
};

/** A talk whose menus are answered by `pick`, with all that is said and offered written down. */
class Walk extends Talk {
    public readonly said: string[] = [];
    public readonly pictures: string[] = [];
    public readonly menus: string[][] = [];

    public constructor(
        player: ReturnType<typeof playerAt>,
        private readonly pick: (rows: string[]) => number,
        private readonly most = 25,
    ) {
        super(player as unknown as Player, {} as never);
    }

    public override async say(...lines: Parameters<Talk['say']>): Promise<void> {
        for (const line of lines as (() => [string, string])[]) {
            const [first, text] = line();
            this.said.push(text);
            if (String(line).startsWith('(item)') || String(line).startsWith('item')) {
                this.pictures.push(first);
            }
        }
    }

    public override async ask<Answer>(choices: readonly (readonly [string, Answer])[]): Promise<Answer> {
        const rows = choices.map(([text]) => text);
        this.menus.push(rows);
        if (this.menus.length > this.most) {
            throw new Enough();
        }
        return choices[this.pick(rows)][1];
    }
}

const SCRIPTS = {
    bankerTutor,
    cookingTutor,
    craftingTutor,
    fishingTutor,
    glassblower,
    lumbridgeGuide,
    magicTutor,
    meleeTutor,
    miningTutor,
    prayerTutor,
    rangedTutor,
    smithingApprentice,
    woodsmanTutor,
};
/** What the player has saved, for a talk that is another one the second time. */
const SECOND_TIMES: Record<string, unknown>[] = [{}, { fritzTaughtGlass: true }];

const run = async (script: (talk: Talk) => Promise<void>, walk: Walk): Promise<Walk> => {
    await script(walk).catch(error => {
        if (!(error instanceof Enough)) {
            throw error;
        }
    });
    return walk;
};

describe('the skill tutors', () => {
    it.each(Object.entries(SCRIPTS))('%s: every row at every level leads somewhere, with a picture that exists', async (_name, script) => {
        const offered = new Set<string>();
        const taken = new Set<string>();
        for (const level of [1, 16, 20, 25, 29, 36, 39, 50, 99]) {
            let words = 0;
            for (let seed = 0; seed < 60; seed++) {
                // Rows not taken yet first, so the walk comes by all of them
                const walk = new Walk(playerAt(level, { ...SECOND_TIMES[seed % 2] }), rows => {
                    const fresh = rows.map((row, index) => ({ row, index })).filter(({ row }) => !taken.has(`${level}${row}`));
                    const { row, index } = fresh.length
                        ? fresh[seed % fresh.length]
                        : { row: rows[seed % rows.length], index: seed % rows.length };
                    taken.add(`${level}${row}`);
                    return index;
                });
                await run(script, walk);
                words += walk.said.length;
                expect(walk.said.filter(text => !text?.trim())).toEqual([]);
                walk.pictures.forEach(idOf);
                for (const menu of walk.menus) {
                    menu.forEach(row => offered.add(`${level}${row}`));
                    // The chatbox has menus of two to five rows
                    expect(menu.length).toBeGreaterThanOrEqual(2);
                    expect(menu.length).toBeLessThanOrEqual(5);
                    expect(new Set(menu).size).toBe(menu.length);
                }
            }
            expect(words).toBeGreaterThan(0);
        }
        expect([...offered].filter(row => !taken.has(row))).toEqual([]);
    });

    it('answers by the level, to the step', async () => {
        const first = async (level: number) => (await run(fishingTutor, new Walk(playerAt(level), rows => rows.length - 1))).menus[0][0];
        expect(await first(28)).toBe('Can you teach me the basics of fishing please?');
        expect(await first(29)).toBe('I already know about the basics of fishing, got any tips?');
        expect(await first(39)).toBe('Any advice for an advanced fisher?');
    });

    it('gives runes and arrows by turns, half an hour apart, and only to who has none', async () => {
        const player = playerAt(3);
        const amounts = () => player.inventory.items.filter(Boolean).map(item => [item!.itemId, item!.amount]);
        const claim = async (script: (talk: Talk) => Promise<void>) => (await run(script, new Walk(player, () => 0))).said.join(' ');

        expect(await claim(claimFromMagicTutor)).toBe('Mikasi gives you 30 mind runes. Mikasi gives you 30 air runes.');
        expect(amounts()).toEqual([
            [idOf('rs:mind_rune'), 30],
            [idOf('rs:air_rune'), 30],
        ]);
        expect(await claim(claimFromRangedTutor)).toContain('Come back in a while for arrows');
        player.savedMetadata.combatTutorClaim = Date.now() - 30 * 60 * 1000;
        expect(await claim(claimFromMagicTutor)).toBe('You have some mind runes already! You have some air runes already!');
        expect(await claim(claimFromRangedTutor)).toContain('Nemarti gives you 25 training arrows.');
        expect(amounts()).toHaveLength(4);
        player.savedMetadata.combatTutorClaim = 0;
        expect(await claim(claimFromRangedTutor)).toBe('You have a training bow in your inventory.');
        expect(await claim(claimFromMagicTutor)).toContain('already');
        expect(mustWaitToClaim(player as unknown as Player)).toBe(false);
        claimed(player as unknown as Player);
        expect(mustWaitToClaim(player as unknown as Player)).toBe(true);
    });
});
