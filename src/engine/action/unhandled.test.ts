import { UnhandledLog } from './unhandled';

describe('the catalogue of unhandled actions', () => {
    const door = { kind: 'object' as const, target: '1530', name: 'Door', option: 'knock' };
    const pelleas = { kind: 'npc' as const, target: 'rs:sir_pelleas', name: 'Sir Pelleas', option: 'talk-to' };

    test('counts tries and players apart, and ranks by players first', () => {
        let clock = 0;
        const log = new UnhandledLog(null, () => ++clock);
        for (let click = 0; click < 10; click++) {
            log.record('ann', door);
        }
        log.record('ann', pelleas);
        log.record('bob', pelleas);

        const [first, second] = log.ranked();
        expect(first).toMatchObject({ target: 'rs:sir_pelleas', count: 2, players: ['ann', 'bob'] });
        expect(second).toMatchObject({ target: '1530', count: 10, players: ['ann'] });
    });

    test('the same thing done with another option or another item is another entry', () => {
        const log = new UnhandledLog(null);
        log.record('ann', door);
        log.record('ann', { ...door, option: 'kick' });
        log.record('ann', { kind: 'item_on_object', target: '1530', name: 'Door', used: 'rs:candle' });
        expect(log.ranked()).toHaveLength(3);
    });
});
