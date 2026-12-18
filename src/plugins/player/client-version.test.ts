import { clientOutdated, missingClientFeatures, requiredClientFeatures, updateLines } from './client-version';

describe('client versions', () => {
    test('with no minimum, every client plays', () => {
        expect(clientOutdated(undefined, undefined)).toBe(false);
        expect(clientOutdated(undefined, 1)).toBe(false);
    });

    test('a client older than the minimum, or one that reports nothing, is outdated', () => {
        expect(clientOutdated(2, 1)).toBe(true);
        expect(clientOutdated(2, undefined)).toBe(true);
        expect(clientOutdated(2, 2)).toBe(false);
        expect(clientOutdated(2, 3)).toBe(false);
    });

    test('the player is told which version they have, which they need, and where to get it', () => {
        expect(updateLines(3, 2, 'the RuneJS release branch')).toEqual([
            'Your client is out of date: version 2, and this server needs version 3.',
            'Get the new client: the RuneJS release branch',
            'You will be logged out in a few seconds.',
        ]);
        expect(updateLines(3, undefined)[0]).toBe('This server needs the RuneJS release client, version 3 or newer.');
    });

    test('a server serving group 64 in the newer format needs the sequences feature, and says so', () => {
        expect(requiredClientFeatures({})).toBe(0);
        expect(requiredClientFeatures({ sequenceFormat: '435' })).toBe(0);
        expect(requiredClientFeatures({ sequenceFormat: 'newer' })).toBe(2);
        // The development client reports definitions (1) only; a release with the newer decoder reports 3
        expect(missingClientFeatures(2, 1)).toBe(2);
        expect(missingClientFeatures(2, undefined)).toBe(2);
        expect(missingClientFeatures(2, 3)).toBe(0);
        expect(updateLines(undefined, 4, undefined, 2)[0]).toBe(
            "Your client cannot read this server's animations: it needs a RuneJS release client that reads the newer format.",
        );
        expect(updateLines(5, 4, undefined, 2)[0]).toBe('Your client is out of date: version 4, and this server needs version 5.');
    });
});
