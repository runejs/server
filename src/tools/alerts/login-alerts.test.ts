import { LoginAlerts } from './login-alerts';

const login = (id: number, username: string, at: number, extra = {}) => ({ id, username, at, newAccount: false, ...extra });

describe('login alerts', () => {
    const alerts = () => new LoginAlerts({ ignore: ['Promises'], batchMs: 30_000, history: 3 });

    test("the operator's own logins never page", () => {
        const watcher = alerts();
        watcher.feed([login(1, 'promises', 0)], 0);
        expect(watcher.due(60_000)).toBeNull();
    });

    test('a burst of logins is one page, sent once the batch window has passed', () => {
        const watcher = alerts();
        watcher.feed([login(1, 'gawain', Date.UTC(2026, 11, 14, 18, 2), { newAccount: true, clientVersion: 2 })], 1000);
        watcher.feed([login(2, 'kay', Date.UTC(2026, 11, 14, 18, 3)), login(3, 'gawain', Date.UTC(2026, 11, 14, 18, 3))], 5000);
        expect(watcher.due(20_000)).toBeNull();
        expect(watcher.due(31_000)).toEqual({
            summary: 'LOGIN on RuneJS: gawain, kay',
            detail: ['18:02 UTC  gawain  (new account)  client v2', '18:03 UTC  kay', '18:03 UTC  gawain'].join('\n'),
        });
    });

    test('a later page repeats the most recent earlier logins', () => {
        const watcher = alerts();
        watcher.feed([login(1, 'gawain', 0), login(2, 'kay', 0)], 0);
        watcher.due(30_000);
        watcher.sent();
        expect(watcher.due(100_000)).toBeNull();
        watcher.feed([login(3, 'lancelot', 60_000)], 100_000);
        expect(watcher.due(130_000)?.detail).toBe(
            ['00:01 UTC  lancelot', '', 'Earlier:', '00:00 UTC  gawain', '00:00 UTC  kay'].join('\n'),
        );
    });
});
