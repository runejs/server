import { callersIn, whoCalled } from './who-called';

describe('who is behind a window or a packet', () => {
    it('is the nearest of our own code, past what only hands it on', () => {
        expect(
            callersIn(
                [
                    'Error',
                    '    at whoCalled (/home/me/server/src/harness/util/who-called.ts:27:40)',
                    '    at InterfaceState.openWidget (/home/me/server/src/engine/interface/interface-state.ts:312:9)',
                    '    at dialogue (/home/me/server/src/engine/world/actor/dialogue.ts:861:35)',
                    '    at processTicksAndRejections (node:internal/process/task_queues:104:5)',
                    '    at new Promise (/home/me/deps/node_modules/rxjs/src/internal/Subject.ts:68:20)',
                    '    at Object.talkToGuard [as handler] (/home/me/server/src/plugins/npcs/draynor/bank-guard.plugin.ts:190:9)',
                ].join('\n'),
            ),
        ).toEqual(['src/engine/world/actor/dialogue.ts:861', 'src/plugins/npcs/draynor/bank-guard.plugin.ts:190']);
    });

    it('is this very line, called from here', () => {
        expect(whoCalled()).toMatch(/^src\/harness\/util\/who-called\.test\.ts:\d+$/);
    });
});
