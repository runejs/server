// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { QuestKey } from '@engine/config/quest-config';
import type { Npc } from '@engine/world/actor/npc';
import { clicksThrough } from '@harness/util/click-through';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import '@plugins/quests/shadow-of-the-storm/reward';
import { QUEST_ID as STORM, Stage as StormStage } from '@plugins/quests/shadow-of-the-storm/stages';
import { payCoins } from '@plugins/travel/fare';
import { talkToPrysin } from './prysin';
import { QUEST_ID, SILVERLIGHT, Stage } from './stages';

// The lines are measured in the 435 cache's own font
jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});
jest.mock('@engine/config/item-keys', () => ({ ...jest.requireActual('@engine/config/item-keys'), gameId: (key: string) => key }));
jest.mock('@plugins/items/give-or-drop', () => ({ giveOrDrop: jest.fn() }));
jest.mock('@plugins/travel/fare', () => ({
    ...jest.requireActual('@plugins/travel/fare'),
    coinsHeld: () => 500,
    payCoins: jest.fn(),
}));

const PRYSIN_ID = 883;
const BLACK = 'rs:silverlight:6745';

/** Talks to Sir Prysin to the end, picking what is told: what he has given, and all that was said. */
const talk = async (at: Record<string, QuestKey>, has: { pack?: string[]; bank?: string[]; worn?: string[] }, picks: string[] = []) => {
    const { player, said } = clicksThrough(
        {
            getQuest: (id: string) => ({ questId: id, progress: at[id] ?? 0, complete: at[id] === 'complete', metadata: {} }),
            inventory: { has: (key: string) => !!has.pack?.includes(key) },
            bank: { has: (key: string) => !!has.bank?.includes(key) },
            isItemEquipped: (key: string) => !!has.worn?.includes(key),
        },
        picks,
    );
    jest.mocked(giveOrDrop).mockClear();
    jest.mocked(payCoins).mockClear();
    await talkToPrysin({ player, npc: { id: PRYSIN_ID, name: 'Sir Prysin' } as Npc } as never);
    return { given: jest.mocked(giveOrDrop).mock.calls.map(([, item]) => item), said: said.join(' ') };
};

const A_BRIGHT_ONE = [{ itemId: SILVERLIGHT, amount: 1 }];

describe('Sir Prysin, before Delrith is beaten', () => {
    const before = { [QUEST_ID]: Stage.silverlight };

    it.each([
        ['none at all', {}],
        ['a black one in the pack', { pack: [BLACK] }],
        ['a black one in the bank', { bank: [BLACK] }],
        ['a black one worn', { worn: [BLACK] }],
    ])('gives a bright Silverlight to who has %s', async (_, has) => {
        const { given, said } = await talk(before, has);
        expect(given).toEqual(A_BRIGHT_ONE);
        expect(said).toContain('lost Silverlight');
        expect(payCoins).not.toHaveBeenCalled();
    });

    it.each([
        ['in the pack', { pack: [SILVERLIGHT] }],
        ['in the bank', { bank: [SILVERLIGHT] }],
        ['worn, a black one beside it', { worn: [SILVERLIGHT], pack: [BLACK] }],
    ])('gives no second to who has it %s', async (_, has) => {
        const { given, said } = await talk(before, has);
        expect(given).toEqual([]);
        expect(said).toContain('No, not yet.');
    });
});

describe('Sir Prysin, while the storm blows over Uzer', () => {
    // Father Reen has gone in to the ritual, and has a sword for nobody there: both games' transcripts
    const during = { [QUEST_ID]: 'complete', [STORM]: StormStage.tanyaDead } as const;
    const ASKS = [`Yes, although I'm afraid I've lost Silverlight.`, 'Is there any chance of me borrowing it again?', `Okay, I'll pay.`];

    it('sells another for 500 coins to who has lost it', async () => {
        const { given } = await talk(during, {}, [...ASKS]);
        expect(given).toEqual(A_BRIGHT_ONE);
        expect(payCoins).toHaveBeenCalledWith(expect.anything(), 500);
    });

    it('sells none to who has the black one', async () => {
        const { given } = await talk(during, { pack: [BLACK] }, [...ASKS]);
        expect(given).toEqual([]);
    });
});
