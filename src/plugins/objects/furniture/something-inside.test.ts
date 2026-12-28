import type { ObjectInteractionAction, ObjectInteractionActionHook } from '@engine/action/pipe/object-interaction.action';
import * as rng from '@engine/util/rng';
import * as dialogues from '@engine/world/actor/dialogue';
import * as gifts from '@plugins/items/give-or-drop';
import * as island from '@plugins/tutorial-island/progress';
import { somethingInside } from '../../../../data/config/furniture.json';
import furniture from './furniture.plugin';

jest.mock('@engine/config/item-keys', () => ({ ...jest.requireActual('@engine/config/item-keys'), gameId: (key: string) => key }));

/** What a search of a crate and its like turns up in 2006: mostly nothing. */
describe('searching for something', () => {
    const CRATE = 'rs:object/354';
    const hook = (furniture.hooks as ObjectInteractionActionHook[]).find(
        ({ objectIds, options }) => options === 'search' && [objectIds].flat().includes(CRATE),
    )!;
    /** One search, by its rolls: whether it finds, which thing, and how many. */
    const search = async (rolls: number[], tutorial = false) => {
        const waits: number[] = [];
        const player = {
            sendMessage: jest.fn(),
            delayManager: { scriptDelay: async (ticks: number) => void waits.push(ticks) },
        };
        jest.spyOn(island, 'inTutorial').mockReturnValue(tutorial);
        const roll = jest.spyOn(rng, 'randomBetween');
        for (const each of rolls) {
            roll.mockReturnValueOnce(each);
        }
        const said = jest.spyOn(dialogues, 'dialogue').mockResolvedValue(true);
        const given = jest.spyOn(gifts, 'giveOrDrop').mockImplementation(() => undefined);
        await hook.handler!({ player } as unknown as ObjectInteractionAction);
        return {
            lines: player.sendMessage.mock.calls.map(([line]) => line),
            waits,
            boxes: said.mock.calls.map(([, [line]]) => (line as () => [string, string])()),
            given: given.mock.calls.map(([, item]) => item),
        };
    };
    const NOTHING = { lines: ['You search the crate but find nothing.'], waits: [], boxes: [], given: [] };

    afterEach(() => jest.restoreAllMocks());

    it('finds nothing nine times in ten', async () => {
        expect(await search([2])).toEqual(NOTHING);
        expect(await search([somethingInside.oneIn])).toEqual(NOTHING);
    });

    it('finds an old boot, as on film', async () => {
        const boot = somethingInside.things.findIndex(({ item }) => item === 'rs:old_boot');
        expect(await search([1, boot, 1])).toEqual({
            lines: ['You search the crate...'],
            waits: [2],
            boxes: [['rs:old_boot', "You've found an old boot!"]],
            given: [{ itemId: 'rs:old_boot', amount: 1 }],
        });
    });

    it('never finds more than one of a thing, but for a few coins', async () => {
        const many = somethingInside.things.filter(({ upTo }) => upTo !== undefined);
        expect(many).toEqual([{ item: 'rs:coins', called: 'some spare coins', upTo: 10 }]);
    });

    it('finds nothing on Tutorial Island', async () => {
        expect(await search([1], true)).toEqual(NOTHING);
    });
});
