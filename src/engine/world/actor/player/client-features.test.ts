import { CLIENT_FEATURE_DEFINITIONS, clientReported, featuresOf, hasClientFeature, releaseOf } from './client-features';
import { clientOutdated } from '../../../../plugins/player/client-version';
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

    it('feeds the version check its release only: v4 with the definitions bit meets a minimum of 4, v3 does not', () => {
        const v4 = player();
        clientReported(v4, 4 | (CLIENT_FEATURE_DEFINITIONS << 16));
        expect(v4.metadata.clientRelease).toBe(4);
        expect(clientOutdated(4, v4.metadata.clientRelease)).toBe(false);
        expect(clientOutdated(5, v4.metadata.clientRelease)).toBe(true);

        const v3 = player();
        clientReported(v3, 3);
        expect(clientOutdated(4, v3.metadata.clientRelease)).toBe(true);

        const development = player();
        clientReported(development, CLIENT_FEATURE_DEFINITIONS << 16);
        expect(clientOutdated(4, development.metadata.clientRelease)).toBe(true);
    });
});
