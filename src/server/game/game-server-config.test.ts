import { readFileSync } from 'fs';
import { startsOnTutorialIsland } from './game-server-config';

describe('where a new character starts', () => {
    it('is Tutorial Island, unless the server is told to start them as the demo does', () => {
        expect(startsOnTutorialIsland({})).toBe(true);
        expect(startsOnTutorialIsland({ newPlayerStart: 'tutorial' })).toBe(true);
        expect(startsOnTutorialIsland({ newPlayerStart: 'demo' })).toBe(false);
    });

    it('is Tutorial Island in the example config', () => {
        expect(startsOnTutorialIsland(JSON.parse(readFileSync('config/server-config.example.json', 'utf8')))).toBe(true);
    });
});
