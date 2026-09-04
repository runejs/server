import baseConfig from './jest.config';

/**
 * Scene tests drive a real headless client against a real in-process server. They need a built client jar and a
 * built server (`npm run build`, then `./gradlew jar` in the client checkout), and take seconds each rather than
 * milliseconds, so they run separately from the unit suite: `npm run test:scene`.
 */
export default {
    ...baseConfig,
    collectCoverage: false,
    testMatch: ['**/*.scene.test.ts'],
    testPathIgnorePatterns: [],
    testTimeout: 120000,
    maxWorkers: 1,
};
