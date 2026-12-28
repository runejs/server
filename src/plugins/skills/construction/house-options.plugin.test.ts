// First of all: the engine's files need each other, and load in one order only
import '@engine/world';
import type { ButtonAction, ButtonActionHook } from '@engine/action/pipe/button.action';
import type { Player } from '@engine/world/actor/player/player';
import * as homes from './home';
import houseOptions from './house-options.plugin';
import * as visits from './visits';

const EXPEL = 15;
const expel = (houseOptions.hooks as unknown as ButtonActionHook[]).find(({ buttonIds }) => [buttonIds].flat().includes(EXPEL))!.handler!;

describe("the house's button for its guests", () => {
    afterEach(() => jest.restoreAllMocks());

    const presses = (guests: number): { told: string[]; goes: jest.SpyInstance } => {
        const told: string[] = [];
        const home = {} as homes.Home;
        jest.spyOn(homes, 'ownHomeOf').mockReturnValue(home);
        jest.spyOn(visits, 'guestsOf').mockReturnValue(Array.from({ length: guests }, () => ({}) as Player));
        const goes = jest.spyOn(visits, 'expelGuests').mockImplementation(() => undefined);
        expel({ player: { sendMessage: (line: string) => told.push(line) } as unknown as Player } as ButtonAction);
        return { told, goes };
    };

    it('says that it has tried to send out the one who is there (OSRS 2858, t5016)', () => {
        const { told, goes } = presses(1);
        expect(told).toEqual(['Attempted to expel one guest.']);
        expect(goes).toHaveBeenCalledTimes(1);
    });

    it('sends out more without a word, and has none for nobody: no source has any', () => {
        const three = presses(3);
        expect([three.told, three.goes.mock.calls.length]).toEqual([[], 1]);
        expect(presses(0).told).toEqual([]);
    });
});
