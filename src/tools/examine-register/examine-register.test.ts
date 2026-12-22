import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import * as configHandler from '@engine/config/config-handler';
import { noteText } from '@engine/world/config/examine-data';
import type { ObjectConfig } from '@runejs/filestore';
import { isPlaceholder, lacks, objectForms } from './examined';
import { type Met, reportOf, tsvOf } from './report';
import { Texts377, sameText } from './texts-377';

describe('Jagex’s texts of May 2006', () => {
    let texts: Texts377;

    beforeAll(() => {
        const dir = mkdtempSync(join(tmpdir(), 'examine-register-'));
        const files = {
            'pack/loc.pack': '1=door\n2=chest\n3=wall\n',
            'pack/npc.pack': '1=rat\n',
            'pack/obj.pack': '1=egg\n',
            'scripts/_unpack/377/all.loc': '[door]\nname=Door\ndesc=The door is closed.\n\n[chest]\nname=Chest\n\n[wall]\ndesc=A wall.\n',
            'scripts/_unpack/727/all.npc': '[rat]\nname=Rat\ndesc=A later rat.\n',
            'scripts/npc/configs/rats.npc': '[rat]\nname=Rat\ndesc=Eek!\n',
            'scripts/_unpack/377/all.obj': '[egg]\nname=Egg\ndesc=A fresh egg.\n',
        };
        for (const [name, text] of Object.entries(files)) {
            mkdirSync(join(dir, name, '..'), { recursive: true });
            writeFileSync(join(dir, name), text);
        }
        texts = new Texts377(dir);
        rmSync(dir, { recursive: true, force: true });
    });

    it('are for an id that is still called what it was', () => {
        expect(texts.of('object', 1, 'door')).toBe('The door is closed.');
        expect(texts.of('object', 1, 'Gate')).toBeUndefined();
        expect(texts.of('object', 2, 'Chest')).toBeUndefined();
        expect([texts.of('npc', 1, 'Rat'), texts.of('item', 1, 'Egg')]).toEqual(['Eek!', 'A fresh egg.']);
    });

    it('are the same but for case, punctuation and markup', () => {
        expect(sameText("I'd better not.", 'Id better not')).toBe(true);
        expect(sameText('A door.', '<col=ff0000>A door</col>')).toBe(true);
        expect(sameText('Spikey!', 'Spiky!')).toBe(false);
    });
});

describe('what can be examined', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('is an object the client points at, by the ids it shows as', () => {
        const whole = { objectModels: [5], objectModelTypes: [10] };
        const configs: Record<number, Partial<ObjectConfig>> = {
            901: { name: 'Table', rendering: whole as never },
            902: { name: 'Wall', rendering: { objectModels: [5], objectModelTypes: [0] } as never },
            903: { name: 'Wall', options: ['Open'], rendering: { objectModels: [5], objectModelTypes: [0] } as never },
            904: { name: null, configChangeDest: [901, -1, 901, 905], rendering: whole as never },
            905: { name: null, rendering: whole as never },
        };
        jest.spyOn(configHandler, 'findObject').mockImplementation(id =>
            configs[id] ? ({ gameId: id, ...configs[id] } as ObjectConfig) : null,
        );
        expect([901, 902, 903, 904].map(id => objectForms(id).map(({ gameId }) => gameId))).toEqual([[901], [], [903], [901]]);
    });

    it('lacks a text with none, or with a word that is nobody’s, but not with Jagex’s own "Examine what?"', () => {
        const says = (text: string | null) => lacks({ kind: 'item', id: 1, name: 'Camo top', text });
        expect([null, '', 'null', '...', 'Examine what?', 'Eek!'].map(says)).toEqual([
            'missing',
            'missing',
            'placeholder',
            'placeholder',
            null,
            null,
        ]);
        expect(isPlaceholder('Nonetheless.')).toBe(false);
    });

    it('is a bank note in the words of the client of 377', () => {
        expect(noteText('Logs')).toBe('Swap this note at any bank for a Logs.');
        expect(noteText('Egg')).toBe('Swap this note at any bank for an Egg.');
    });
});

describe('the register', () => {
    const met = (id: number, change: Partial<Met>): Met => ({
        ...{ kind: 'object', id, name: 'Door', text: null, placed: 2, reached: 1, tier: 'F2P', place: 'Falador (1,2)', sources: [] },
        ...change,
    });
    const all = [
        met(1, { text377: 'The door is closed.' }),
        met(2, { text377: 'The door is closed.' }),
        met(3, { reached: 0 }),
        met(4, { text: 'A door.', text377: 'A door' }),
        met(5, { text: 'A\ngate.', text377: 'A door.', tier: 'members' }),
    ];

    it('puts things of one name and one text on one row, and leaves out what nobody reaches', () => {
        const report = reportOf(all);
        expect(report).toContain('| Door | 1, 2 | 2 | Falador (1,2) | The door is closed. |');
        expect(report).toContain('| Door | 5 | 1 | Falador (1,2) | A gate. | A door. |');
        expect(report).toContain('| Objects | 4 | 2 | 0 | 2 | 2 | 1 | 1 |');
    });

    it('has a line in the table for each that lacks a text or differs, reached or not', () => {
        const lines = tsvOf(all).trim().split('\n').slice(1);
        expect(lines.map(line => line.split('\t').slice(1, 5).join(' '))).toEqual([
            '1  Door missing',
            '2  Door missing',
            '3  Door missing',
            '5  Door differs',
        ]);
    });
});
