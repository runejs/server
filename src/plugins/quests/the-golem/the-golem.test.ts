// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import { wrapText } from '@engine/util/strings';
import type { Player } from '@engine/world/actor/player/player';
import { BOOK_FONT, LINE_WIDTH, layOut } from '@plugins/items/books/book-reader';
import * as notes from '../../../../data/config/varmens-notes.json';
import { THE_GOLEM_JOURNAL } from './journal';
import { askOfStatuette } from './museum';
import { type GolemState, QUEST_ID, STATUETTE, Stage, Trail, golemVarps } from './stages';
import plugin from './the-golem.plugin';

// The notes are measured in the 435 cache's own font
jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});

const playerAt = (progress: QuestKey, metadata: Partial<GolemState> = {}, pack: string[] = []): Player => {
    const quest = { questId: QUEST_ID, progress, complete: progress === 'complete', metadata };
    const has = (key: string) => pack.includes(key);
    return { getQuest: () => quest, inventory: { has }, bank: { has: () => false } } as unknown as Player;
};

/** varp 437, put together of its parts as the client does. */
const varpOf = (player: Player): number => {
    const from: Record<number, number> = { 346: 0, 347: 5, 348: 7, 349: 10, 350: 11, 351: 12, 352: 13, 353: 15, 354: 16, 355: 17, 356: 18 };
    return golemVarps(player.getQuest(QUEST_ID), player)
        .map(value => ('varbit' in value ? value.value << from[value.varbit] : 0))
        .reduce((whole, part) => whole + part);
};

describe('The Golem', () => {
    const whole = { trail: Trail.readNotes, clay: 4, a: 1, b: 1, c: 0, d: 2, statuetteTaken: true, seenBelow: true };

    it('holds varp 437 as recorded', () => {
        expect(varpOf(playerAt(Stage.notStarted))).toBe(0);
        // OSRS 3333, tick 1262: done, and the head shut again
        expect(varpOf(playerAt('complete', whole))).toBe(413290);
    });

    it('has a page of the journal for every stage, whatever the letter has led to', () => {
        for (const stage of [...Object.values(Stage), 'complete' as const]) {
            for (const trail of Object.values(Trail)) {
                const page = (THE_GOLEM_JOURNAL as Record<string, string | ((player: Player) => string)>)[stage];
                const text = typeof page === 'function' ? page(playerAt(stage, { trail })) : page;
                expect(text).toMatch(/\w/);
                expect(text).not.toMatch(/undefined/);
            }
        }
    });

    it('asks the curator for the statuette only while it is wanted, and again when it is lost', () => {
        const asks = (progress: QuestKey, metadata: Partial<GolemState>, pack: string[] = []) =>
            askOfStatuette(playerAt(progress, metadata, pack)).length > 0;
        const { readNotes, askedElissa } = Trail;
        expect(asks(Stage.repaired, { trail: askedElissa })).toBe(false);
        expect(asks(Stage.started, { trail: readNotes })).toBe(false);
        expect(asks(Stage.repaired, { trail: readNotes })).toBe(true);
        expect(asks(Stage.knowsOfStatuette, { trail: readNotes })).toBe(true);
        expect(asks(Stage.knowsOfStatuette, { trail: readNotes, statuetteTaken: true }, [STATUETTE])).toBe(false);
        expect(asks(Stage.knowsOfStatuette, { trail: readNotes, statuetteTaken: true })).toBe(true);
        expect(asks(Stage.statuetteInserted, whole)).toBe(false);
        expect(asks('complete', whole)).toBe(false);
    });

    it('has the first two pages of the notes line for line as recorded', () => {
        const [left, right] = layOut(notes.pages.slice(0, 1), line => wrapText(line, LINE_WIDTH, BOOK_FONT));
        // OSRS 3333, tick 715
        expect([...left, ...right]).toEqual([
            'Septober 19:',
            'The nomads were right:',
            'there is a city here, probably',
            'buried for millennia and',
            'revealed by the random',
            'motions of the sand. The',
            'architecture is impressive',
            'even in ruin, and must once',
            'have been amazing. One',
            'puzzling factor is the pottery',
            '-- there are fragments all',
            'over the ruins, surely too',
            'much for a city even of this',
            'size. We have set up camp',
            'and will do a proper survey',
            'tomorrow.',
        ]);
    });

    it('gives a point, and shows the statuette on its scroll', () => {
        const [quest] = plugin.quests;
        expect(quest.points).toBe(1);
        expect(quest.onComplete.questCompleteWidget!.itemId).toBe(gameId('rs:statuette'));
    });
});
