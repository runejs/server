import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

/**
 * One player saved alone has what they got of another since the last save twice in the world, should the server stop then: their own save has it, and the
 * other's still. So everything saves with `player.save()`, everybody together, and these alone may do otherwise.
 */
const MAY = [
    // They are the saving itself, and its last resort as a server stops or a player goes
    'engine/world/actor/player/player-data.ts',
    'engine/world/actor/player/save-files.ts',
    'engine/world/actor/player/player.ts',
    'engine/world/world.ts',
    // An exchange, with a number of its own, after everybody was saved
    'plugins/world/two-saves.ts',
];
const ALONE = /\b(saveAlone|writeSave)\b/;

it('nobody but an exchange saves one player alone', () => {
    const src = join(process.cwd(), 'src');
    const files = readdirSync(src, { recursive: true, encoding: 'utf8' })
        .map(file => file.replaceAll('\\', '/'))
        // A test and a scene may: nobody loses anything there
        .filter(file => file.endsWith('.ts') && !file.endsWith('.test.ts') && !file.startsWith('harness/'));
    expect(files.length).toBeGreaterThan(1000);
    expect(files.filter(file => ALONE.test(readFileSync(join(src, file), 'utf8'))).sort()).toEqual([...MAY].sort());
});
