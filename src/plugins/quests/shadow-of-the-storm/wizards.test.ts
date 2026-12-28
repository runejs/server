// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { clicksThrough } from '@harness/util/click-through';
import type { Room } from './room';
import { Stage } from './stages';
import { talkInRoom } from './wizards';

// The lines are measured in the 435 cache's own font
jest.mock('@server/game/game-server', () => {
    const { Filestore } = jest.requireActual('@runejs/filestore');
    return { filestore: new Filestore('cache', { xteas: {} }) };
});

const DENATH = 2904;
/** By their places: Caldar Tarren Agrith-Naar Nahudu Camerinthum in the book. */
const WORDS = [0, 4, 2, 1, 3];

/** All that is said to and by Denath at a stage. */
const talk = async (stage: number, picks: string[]) => {
    const quest = { progress: stage, complete: false, metadata: { words: WORDS } };
    const { player, said, offered } = clicksThrough({ getQuest: () => quest }, picks);
    await talkInRoom({ player, get: () => null } as unknown as Room, 'denath', { id: DENATH, name: 'Denath' } as Npc);
    return { said: said.join(' '), offered };
};

describe('Denath', () => {
    it.each([
        ['while he prepares', Stage.knowsWords],
        ['once he has called them to the ritual', Stage.firstRitual],
    ])('tells the words again, the other way round than the book, to who has forgotten them %s', async (_, stage) => {
        const { said } = await talk(stage, ['I forgot the incantation.']);
        expect(said).toContain('The incantation is Camerinthum Nahudu Agrith-Naar Tarren Caldar.');
    });

    it('sends to the circle whoever speaks to him instead of standing there', async () => {
        const { said, offered } = await talk(Stage.firstRitual, ['Okay.']);
        expect(said).toContain('Get to your place in the circle, fool!');
        expect(offered).toEqual([['Okay.', 'I forgot the incantation.']]);
    });
});
