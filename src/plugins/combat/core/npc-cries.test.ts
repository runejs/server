import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

/**
 * The cry of a human NPC who is struck is 513, `human_hit`: 469 recorded ticks (OSRS) have it, none has 516, `human_hit4`, which is
 * Lost City 377's fallback and one of the player's own cries. Films of 2013 have 513 of Melzar the Mad and of Zamorak's monks.
 */
const NPCS = join(__dirname, '../../../../data/config/npcs');
const PLAYERS_CRY = 516;

it('no NPC cries as the player does', () => {
    const files = [...readdirSync(NPCS), ...readdirSync(join(NPCS, 'imported')).map(name => join('imported', name))];
    const wrong = files
        .filter(name => name.endsWith('.json'))
        .filter(name => new RegExp(`"defend": ${PLAYERS_CRY}\\b`).test(readFileSync(join(NPCS, name), 'utf8')));
    expect(wrong).toEqual([]);
});
