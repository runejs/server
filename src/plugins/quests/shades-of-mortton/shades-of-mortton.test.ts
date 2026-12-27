// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import { seedRandom, unseedRandom } from '@engine/util/rng';
import { wrapText } from '@engine/util/strings';
import type { Player } from '@engine/world/actor/player/player';
import { BOOK_FONT, LINE_WIDTH, layOut } from '@plugins/items/books/book-reader';
import * as diary from '../../../../data/config/diary-of-herbi-flax.json';
import { METALS, TRIMS, findsIn } from './chests';
import { dosesIn, holding } from './doses';
import { MORTTON_JOURNAL } from './journal';
import { SHADES, type ShadeName } from './pyre-logs';
import { leftBy } from './pyres';
import { type MorttonState, QUEST_ID, SACRED_OIL, Stage, mortonVarps, visitOf } from './stages';
import { BLOW, PER_CENT, STRONGEST, WHOLE, bears, canBeBuiltTo, repairState } from './temple/strength';
import { FOR_PERMANENT_SERUM, FOR_SERUM } from './villagers';

// The diary is measured in the 435 cache's own font
jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});

const playerAt = (progress: QuestKey, metadata: Partial<MorttonState> = {}, pack: string[] = []): Player => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata };
    const has = (key: string) => pack.includes(key);
    return { getQuest: () => quest, inventory: { has }, bank: { has: () => false } } as unknown as Player;
};
const varpsOf = (player: Player): number[] => mortonVarps(player.getQuest(QUEST_ID), player).map(({ value }) => value >>> 0);

describe("Shades of Mort'ton", () => {
    it('holds varps 339 and 340 as recorded', () => {
        // OSRS 1846, t10250: the logs on the 21st pyre
        const player = playerAt(Stage.logsOnPyre, {
            curedOnce: { razmire: true, ulsquire: true },
            resources: 15_718,
            hasMadePermanentSerum: true,
        });
        Object.assign(visitOf(player), { pyre: 21, hasHeardPoolIsFull: true });
        expect(varpsOf(player)).toEqual([75, 2405018245]);
        visitOf(player).pyre = 0;
        expect(varpsOf(player)).toEqual([75, 2405007493]);
        expect(varpsOf(playerAt('complete'))).toEqual([85, 0]);
    });

    it('has a page of the journal for every stage', () => {
        const pages = MORTTON_JOURNAL as Record<string, string | ((player: Player) => string)>;
        const stages = [...Object.values(Stage), 20, 25, 30, 35, 'complete' as const];
        for (const stage of stages) {
            const page = pages[stage];
            const text = typeof page === 'function' ? page(playerAt(stage)) : page;
            expect(text).toMatch(/\w/);
            expect(text).not.toMatch(/undefined/);
        }
        expect(Object.keys(pages)).toHaveLength(stages.length);
    });

    it("begins every one of the diary's openings on the left, with the lines of the first as recorded", () => {
        const openings = diary.pages.map(page => layOut([page], line => wrapText(line, LINE_WIDTH, BOOK_FONT)));
        expect(openings.every(({ length }) => length <= 2)).toBe(true);
        // OSRS 1846, t7163
        const [left, right] = openings[0].map(lines => lines.map(line => line.replace(/<[^>]*>/g, '').trim()));
        expect(left).toEqual([
            '~ Page 11 ~',
            'Some local townsfolk are',
            'worried about the mists',
            'coming from the North East.',
            'Ordered more fire logs from',
            "Razmire's shop, must find a",
            'more reliable source of',
            'fyreneght. That money',
            "grabbing Razmire didn't",
            'know  what I was talking',
            'about, had to explain they',
            'were ashes! Herbs like',
            'harralander, marrentil and',
            "tarromin in short supply. I'm",
            'hoping the latter will make',
        ]);
        expect(right).toEqual([
            'solution 194 the best yet.',
            '',
            'The remains of a primitive',
            'temple to the north have',
            'piqued my curiosity.',
        ]);
    });

    it('counts the doses of what comes in them', () => {
        expect(dosesIn(SACRED_OIL, gameId('rs:sacred_oil_4'))).toBe(4);
        expect(dosesIn(SACRED_OIL, gameId('rs:sacred_oil_1'))).toBe(1);
        expect(dosesIn(SACRED_OIL, gameId('rs:olive_oil_1'))).toBe(0);
        expect(holding(SACRED_OIL, 3)).toBe('rs:sacred_oil_3');
        expect(holding(SACRED_OIL, 0)).toBe('rs:vial');
    });

    it('lets a wall be built to its first step at two per cent and to its last at 25, and bears less than that', () => {
        expect([0, 1, 1.9, 2, 13, 24, 25, 40].map(per => canBeBuiltTo(per * PER_CENT))).toEqual([0, 0, 0, 1, 5, 9, WHOLE, WHOLE]);
        expect([0, 4.9, 5, 27, 27.5, 40].map(per => bears(per * PER_CENT))).toEqual([0, 0, 1, 9, WHOLE, WHOLE]);
        // Whole it outlasts a hundred blows and more: 85 ticks later it had fallen, and 10 later it had not
        expect((STRONGEST - 27.5 * PER_CENT) / BLOW).toBe(125);
    });

    it('shows the repair state as recorded: up to 25, then 30 with one piece whole and five for each more', () => {
        expect(repairState(4.4 * PER_CENT, 0)).toBe(4);
        expect(repairState(STRONGEST, 0)).toBe(25);
        expect([1, 2, 15].map(whole => repairState(STRONGEST, whole))).toEqual([30, 35, 100]);
    });

    it('gives thanks out of 256 and 128', () => {
        const sum = (list: { of: number }[]) => list.reduce((all, { of }) => all + of, 0);
        expect([sum(FOR_SERUM), sum(FOR_PERMANENT_SERUM)]).toEqual([256, 128]);
        expect([...FOR_SERUM, ...FOR_PERMANENT_SERUM].every(({ item }) => gameId(item) > 0)).toBe(true);
    });

    it('leaves something on the stand and in the chests every time', () => {
        seedRandom(5);
        const player = playerAt('complete');
        for (let time = 0; time < 400; time++) {
            for (const name of Object.keys(SHADES) as ShadeName[]) {
                expect(leftBy(name).amount).toBeGreaterThan(0);
            }
            for (const metal of METALS) {
                for (const trim of TRIMS) {
                    expect(findsIn(player, metal, trim).amount).toBeGreaterThan(0);
                }
            }
        }
        unseedRandom();
    });
});
