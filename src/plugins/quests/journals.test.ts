import { textWidth } from '@engine/util/strings';
import type { Player } from '@engine/world/actor/player/player';
import type { Quest } from '@engine/world/actor/player/quest';
import blackKnights from './black-knights-fortress/black-knights-fortress.plugin';
import demonSlayer from './demon-slayer/demon-slayer.plugin';
import ernest from './ernest-the-chicken/ernest-the-chicken.plugin';
import goblins from './goblin-diplomacy/goblin-diplomacy.plugin';
import lostCity from './lost-city/lost-city.plugin';
import pirates from './pirates-treasure/pirates-treasure.plugin';
import priest from './priest-in-peril/priest-in-peril.plugin';
import princeAli from './prince-ali-rescue/prince-ali-rescue.plugin';
import { WIDEST_JOURNAL_LINE, journalLines } from './quest-journal.plugin';
import romeo from './romeo-and-juliet/romeo-and-juliet.plugin';
import runes from './rune-mysteries/rune-mysteries.plugin';
import sheep from './sheep-shearer/sheep-shearer.plugin';
import sword from './the-knights-sword/the-knights-sword.plugin';
import ghost from './the-restless-ghost/the-restless-ghost.plugin';
import vampire from './vampire-slayer/vampire-slayer.plugin';
import witch from './witchs-potion/witchs-potion.plugin';

// The client's own fonts: the widths are what is tested
jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});

const strip = (line: string): string => line.replace(/<[^<>]*>/g, '');

/** A player at a stage, who carries and banks everything or nothing. */
const playerAt = (progress: number | 'complete', holds: boolean): Player =>
    ({
        inventory: { has: () => holds, findAll: () => [], amount: () => (holds ? 1 : 0) },
        bank: { has: () => holds, amount: () => (holds ? 1 : 0) },
        hasItemInInventory: () => holds,
        isItemEquipped: () => false,
        getQuestPoints: () => (holds ? 12 : 0),
        skills: { getLevel: () => (holds ? 99 : 1) },
        getQuest: () => ({ progress, complete: progress === 'complete', metadata: holds ? { turnedAway: true } : {} }),
    }) as unknown as Player;

const QUESTS = [
    blackKnights,
    demonSlayer,
    ernest,
    goblins,
    lostCity,
    pirates,
    priest,
    princeAli,
    romeo,
    runes,
    sheep,
    sword,
    ghost,
    vampire,
    witch,
].map(plugin => plugin.quests[0] as Quest);

const pages = async (quest: Quest): Promise<[string, string][]> => {
    const written: [string, string][] = [];
    for (const [stage, page] of Object.entries(quest.journalHandler)) {
        const progress = stage === 'complete' ? stage : Number(stage);
        for (const holds of [false, true]) {
            written.push([
                `${stage}${holds ? ', holding all' : ''}`,
                typeof page === 'function' ? await page(playerAt(progress, holds)) : page!,
            ]);
        }
    }
    return written;
};

describe('the quest journals', () => {
    it.each(QUESTS.map(quest => [quest.name, quest] as const))(
        '%s: breaks its lines where the text does, and nowhere else',
        async (_, quest) => {
            for (const [, page] of await pages(quest)) {
                const lines = journalLines(page);
                expect(lines.map(strip)).toEqual(page.split('\n').map(strip));
                expect(lines.filter(line => textWidth(line) > WIDEST_JOURNAL_LINE)).toEqual([]);
            }
        },
    );

    it('wraps a paragraph that has no breaks of its own', () => {
        const lines = journalLines('a word and '.repeat(30).trim());
        expect(lines.length).toBeGreaterThan(3);
        expect(lines.every(line => textWidth(line) <= WIDEST_JOURNAL_LINE)).toBe(true);
    });

    it('keeps the colours in pairs on both sides of a break', () => {
        expect(journalLines('at the <col=800000>Black\nKnights</col> now')).toEqual([
            'at the <col=800000>Black</col>',
            '<col=800000>Knights</col> now',
        ]);
    });
});
