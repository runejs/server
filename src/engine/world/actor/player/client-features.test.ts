import { CLIENT_FEATURE_DEFINITIONS, clientReported, featuresOf, hasClientFeature, releaseOf } from './client-features';
import type { Player } from './player';

const player = () => ({ metadata: {} }) as unknown as Player;

describe('what a client reports after logging in', () => {
    it('is its release in the low 16 bits and its features in the high 16', () => {
        expect(releaseOf(4 | (1 << 16))).toBe(4);
        expect(featuresOf(4 | (1 << 16))).toBe(1);
    });

    it('from a release with the definitions feature, gives both', () => {
        const someone = player();
        clientReported(someone, 4 | (CLIENT_FEATURE_DEFINITIONS << 16));
        expect(someone.metadata.clientRelease).toBe(4);
        expect(hasClientFeature(someone, CLIENT_FEATURE_DEFINITIONS)).toBe(true);
    });

    it('from a development build (release 0), leaves the release unset, as a client that sent nothing', () => {
        const someone = player();
        clientReported(someone, CLIENT_FEATURE_DEFINITIONS << 16);
        expect(someone.metadata.clientRelease).toBeUndefined();
        expect(hasClientFeature(someone, CLIENT_FEATURE_DEFINITIONS)).toBe(true);
    });

    it('from an older release, which sent its version alone, has no features', () => {
        const someone = player();
        clientReported(someone, 3);
        expect(someone.metadata.clientRelease).toBe(3);
        expect(hasClientFeature(someone, CLIENT_FEATURE_DEFINITIONS)).toBe(false);
        expect(hasClientFeature(player(), CLIENT_FEATURE_DEFINITIONS)).toBe(false);
    });
});
