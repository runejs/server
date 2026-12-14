import { mayCreateAccount } from './account-gate';

describe('creating accounts', () => {
    test('anyone may, unless the server says only the invited', () => {
        expect(mayCreateAccount({}, 'stranger')).toBe(true);
        expect(mayCreateAccount({ newAccounts: 'open' }, 'stranger')).toBe(true);
    });

    test('an invited server lets in the names on its list, however they are typed, and nobody else', () => {
        const config = { newAccounts: 'invited' as const, invitedPlayers: ['Sir Kay', 'gawain'] };
        expect(mayCreateAccount(config, 'sir kay')).toBe(true);
        expect(mayCreateAccount(config, ' GAWAIN ')).toBe(true);
        expect(mayCreateAccount(config, 'stranger')).toBe(false);
        expect(mayCreateAccount({ newAccounts: 'invited' }, 'gawain')).toBe(false);
    });
});
