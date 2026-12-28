import { PASS } from '@engine/action/hook/action-hook';
import { actionHookMap } from '@engine/plugins/loader';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import itemPipe from './item-on-object.action';
import npcPipe from './npc-interaction.action';
import objectPipe from './object-interaction.action';

jest.mock('@engine/config/config-handler', () => ({ findNpc: () => null, findObject: () => null }));
jest.mock('@engine/plugins/loader', () => ({ actionHookMap: {}, questMap: {} }));
jest.mock('@engine/action/unhandled', () => ({ reportUnhandled: jest.fn(), itemKey: () => 'rs:something' }));
jest.mock('@engine/world', () => ({ activeWorld: {} }));

/** A hook marked `first` is asked before a quest's and a pinned one, and leaves them the click by passing. */
describe('hooks asked first', () => {
    const at = new Position(3200, 3200, 0);
    let ran: string[];
    let said: string[];
    const say = (message: string): void => void said.push(message);
    const player = {
        metadata: {},
        quests: [],
        delayManager: { isDelayed: () => false },
        getMorphedNpcDetails: () => null,
        outgoingPackets: { chatboxMessage: say },
        tickQueue: { currentTick: 0 },
        interaction: { movedSince: () => false },
        sendMessage: say,
        interact: ({ run }: { run: () => unknown }) => run(),
    } as unknown as Player;
    const hook = (name: string, answer: unknown, more: object = {}) => ({
        walkTo: true,
        objectIds: 1,
        options: 'use',
        npcs: 'rs:somebody',
        handler: () => {
            ran.push(name);
            return answer;
        },
        ...more,
    });
    const QUEST = { questRequirement: { questId: 'rs:cooks_assistant', stage: 0 } };
    const clicks: Record<string, (hooks: object[]) => void> = {
        npc: hooks => {
            actionHookMap.npc_interaction = hooks as never;
            npcPipe[1](player, { key: 'rs:somebody', name: 'Somebody' }, at, 'use');
        },
        object: hooks => {
            actionHookMap.object_interaction = hooks as never;
            objectPipe[1](player, { objectId: 1 }, { name: 'Crate' }, at, 'use', true);
        },
        item: hooks => {
            actionHookMap.item_on_object = hooks as never;
            itemPipe[1](player, { objectId: 1 }, { name: 'Crate' }, at, { itemId: 1, amount: 1 }, 1, 1, true);
        },
    };

    beforeEach(() => {
        ran = [];
        said = [];
    });

    it.each(Object.keys(clicks))('%s: takes the click from a quest', kind => {
        clicks[kind]([hook('quest', undefined, QUEST), hook('clue', undefined, { first: true })]);
        expect(ran).toEqual(['clue']);
    });

    it.each(Object.keys(clicks))('%s: passes, and the quest answers alone as ever', kind => {
        clicks[kind]([hook('quest', undefined, QUEST), hook('clue', PASS, { first: true }), hook('talk', undefined)]);
        expect(ran).toEqual(['clue', 'quest']);
        expect(said).toEqual([]);
    });

    it.each(Object.keys(clicks))('%s: passes with nobody behind it, and nothing interesting happens', kind => {
        clicks[kind]([hook('clue', PASS, { first: true })]);
        expect(ran).toEqual(['clue']);
        expect(said).toEqual(['Nothing interesting happens.']);
    });

    it('object: is no pin that shuts out the hooks for every such crate', () => {
        const here = { at: { x: 3200, y: 3200, level: 0 } };
        clicks.object([hook('clue', PASS, { first: true, ...here }), hook('every crate', undefined)]);
        expect(ran).toEqual(['clue', 'every crate']);
        ran = [];
        clicks.object([hook('clue', PASS, { first: true, ...here }), hook('this crate', undefined, here), hook('every crate', undefined)]);
        expect(ran).toEqual(['clue', 'this crate']);
    });
});
