import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { MOVE_RESTRICTS } from '@engine/world/map/move-restrict';
import { dataPath } from './data-dir';

const NPCS = dataPath('config', 'npcs');
const configs: Record<string, { move_restrict?: string }> = Object.assign(
    {},
    ...(readdirSync(NPCS, { recursive: true }) as string[])
        .filter(file => file.endsWith('.json'))
        .map(file => JSON.parse(readFileSync(join(NPCS, file), 'utf8'))),
);

/** `move_restrict` by its source: Lost City's own for the id, or where 518 recordings of OSRS have the NPC of that name in that place, on its ground. */
const WALKS: Record<string, Record<string, string[]>> = {
    'Lost City 377': {
        blocked: ['rs:shark', 'rs:duck', 'rs:duck:45', 'rs:duckling', 'rs:will_o_the_wisp'],
        'blocked+normal': ['rs:gull', 'rs:ghast', 'rs:ghast:1053'],
    },
    'Lost City 289, which 377 leaves without': {
        blocked: ['rs:gull:1322', 'rs:gull:1323', 'rs:gull:1324'],
        'blocked+normal': ['rs:gull:1325', 'rs:loar_shadow', 'rs:loar_shade'],
    },
    'recorded on water alone': { blocked: ['rs:swan', 'rs:giant_bat:2482', 'rs:bald_headed_eagle', 'rs:gull:2726'] },
    'recorded on both': { 'blocked+normal': ['rs:light_creature', 'rs:will_o_the_wisp:1211', 'rs:will_o_the_wisp:1212', 'rs:crocodile'] },
};

describe('where the NPCs walk', () => {
    it.each(Object.entries(WALKS))('is as the source has it: %s', (_source, byRestrict) => {
        for (const [restrict, keys] of Object.entries(byRestrict)) {
            expect(keys.filter(key => configs[key]?.move_restrict !== restrict)).toEqual([]);
        }
    });

    it('is one of the ways there are, for whoever has it', () => {
        const ways: readonly (string | undefined)[] = MOVE_RESTRICTS;
        const unknown = Object.entries(configs).filter(
            ([, { move_restrict: restrict }]) => restrict !== undefined && !ways.includes(restrict),
        );
        expect(unknown.map(([key]) => key)).toEqual([]);
    });
});
