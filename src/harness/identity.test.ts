import { sessionUsername } from './identity';

describe('the account a live session logs in as by default', () => {
    describe('derived from a Claude Code session id', () => {
        const first = sessionUsername('4b2c1d5e-0000-4000-8000-000000000001');
        const again = sessionUsername('4b2c1d5e-0000-4000-8000-000000000001');
        const other = sessionUsername('4b2c1d5e-0000-4000-8000-000000000002');

        it('is the same name every time for one session', () => {
            expect(again).toBe(first);
        });

        it('differs between sessions', () => {
            expect(other).not.toBe(first);
        });

        it('fits what the login server can decode: ten characters of a-z and 0-9', () => {
            expect(first).toMatch(/^[a-z0-9]{10}$/);
        });

        it('is recognisably an agent', () => {
            expect(first.startsWith('claude')).toBe(true);
        });
    });

    describe('without a session id', () => {
        const first = sessionUsername(undefined);
        const again = sessionUsername(undefined);

        it('still keeps one identity for the process', () => {
            expect(again).toBe(first);
        });

        it('fits what the login server can decode', () => {
            expect(first).toMatch(/^claude[a-z0-9]{4}$/);
        });
    });
});
