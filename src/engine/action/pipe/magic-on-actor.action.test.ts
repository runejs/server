import type { RunnableHooks } from '@engine/action/action-pipeline';
import { actionHookMap } from '@engine/plugins/loader';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import magicOnNpc from './magic-on-npc.action';
import magicOnPlayer from './magic-on-player.action';

jest.mock('@engine/plugins/loader', () => ({ actionHookMap: {} }));

const STANDARD = 192;
const ANCIENT = 193;
const TELEOTHER = 511;

const player = { type: 'player', quests: [] } as unknown as Player;

/** Of the hooks of a click only the first runs, so one meant for other buttons would take every spell's place. */
describe.each([
    ['magic_on_npc', (widgetId: number, buttonId: number) => magicOnNpc[1]({} as Npc, player, widgetId, buttonId)],
    ['magic_on_player', (widgetId: number, buttonId: number) => magicOnPlayer[1](player, {} as Player, widgetId, buttonId)],
] as const)('the %s pipe', (type, cast) => {
    const teleother = { type, widgetIds: [STANDARD], buttonIds: [TELEOTHER] };
    const oneButton = { type, widgetIds: [STANDARD], buttonIds: 1 };
    const combat = { type, widgetIds: [STANDARD, ANCIENT] };
    const hooksFor = (widgetId: number, buttonId: number) => (cast(widgetId, buttonId) as RunnableHooks).hooks;

    beforeEach(() => {
        actionHookMap[type] = [teleother, oneButton, combat];
    });

    it("gives a spell only to the hooks of its button and its book, and to those of the book's every button", () => {
        expect(hooksFor(STANDARD, TELEOTHER)).toEqual([teleother, combat]);
        expect(hooksFor(STANDARD, 1)).toEqual([oneButton, combat]);
        expect(hooksFor(STANDARD, 2)).toEqual([combat]);
        expect(hooksFor(ANCIENT, TELEOTHER)).toEqual([combat]);
        expect(hooksFor(300, 1)).toEqual([]);
    });
});
