import { readFileSync } from 'fs';
import { join } from 'path';
import { WAITING_WAYS } from '../ways/dead';
import { MADE_BY, itemSources } from './report';
import {
    WAITING_ITEMS,
    WAITING_NPCS,
    WAITING_TALK,
    type Waiting,
    givenTwice,
    isTalk,
    stillWaiting,
    withoutReason,
    writtenWaiting,
} from './waiting';

describe('the options that wait for something', () => {
    const waiting: Waiting = { 'The dwarf cannon': ['rs:cannon_base set-up'], Farming: ['rs:basket fill', 'rs:compost empty'] };

    it('asks a reason for each that has none, once', () => {
        const held = [
            { key: 'rs:basket', option: 'fill' },
            { key: 'rs:basket', option: 'empty' },
            { key: 'rs:basket', option: 'empty' },
        ];
        expect(withoutReason(held, waiting)).toEqual(['rs:basket empty']);
    });

    it('drops what works by now, and a reason with nothing left', () => {
        expect(stillWaiting(waiting, entry => entry === 'rs:compost empty')).toEqual({ Farming: ['rs:compost empty'] });
        expect(givenTwice({ ...waiting, 'Something else': ['rs:basket fill'] })).toEqual(['rs:basket fill']);
    });

    it('are asked of what a skill makes too, which only its data names', () => {
        const made = MADE_BY.map(skill => join('data', 'config', `${skill}.json`));
        const sourcesOf = itemSources({ shop: [], drop: [], ground: [], content: [], made });
        expect(sourcesOf('rs:unfinished_potion')).toEqual(['made']);
    });

    it('have Talk-to in a list of its own, as the cache spells it', () => {
        expect(['talk-to', 'talk to', 'talk', 'pickpocket', 'trade'].filter(isTalk)).toEqual(['talk-to', 'talk to', 'talk']);
    });

    it.each([WAITING_ITEMS, WAITING_NPCS, WAITING_TALK])('each have one reason, in words: %s', file => {
        const list: Waiting = JSON.parse(readFileSync(file, 'utf8'));
        expect(givenTwice(list)).toEqual([]);
        expect(Object.keys(list).filter(reason => reason.split(' ').length < 3)).toEqual([]);
    });

    it.each([WAITING_ITEMS, WAITING_NPCS, WAITING_TALK, WAITING_WAYS])(
        'are written as they are kept, so that a trim changes no other line: %s',
        file => {
            const kept = readFileSync(file, 'utf8');
            expect(writtenWaiting(JSON.parse(kept))).toBe(kept);
        },
    );
});
