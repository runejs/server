import baseConfig from './jest.config';

/**
 * Scene tests drive a real headless client against a real in-process server. They need a built client jar and a
 * built server (`npm run build`, then `./gradlew jar` in the client checkout), and take seconds each rather than
 * milliseconds, so they run separately from the unit suite: `npm run test:scene`.
 *
 * That script runs one file per jest process, so module state such as the active world and the seeded random
 * source starts fresh for every file. Within a file, jest keeps every describe's hooks, and with them the scenes
 * and clocks they close over, until the file ends; `Scene.destroy()` therefore lets go of the world, so a file of
 * many scenes stays at the heap of one (weapon-parity-blades: 552 MB, was 2002 MB).
 */
export default {
    ...baseConfig,
    collectCoverage: false,
    testMatch: ['**/*.scene.test.ts'],
    testPathIgnorePatterns: [],
    testTimeout: 120000,
    testEnvironment: './src/harness/patient-environment.ts',
    setupFilesAfterEnv: ['<rootDir>/src/harness/no-broken-text.ts'],
    maxWorkers: 1,
    // A hook that ran out of time leaves its client connected, and jest would wait for it for ever
    forceExit: true,
};
