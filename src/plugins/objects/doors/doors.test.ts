import type { ObjectRef } from '@engine/action/hook/hook-refs';
import doorPlugin, { doors } from './door.plugin';
import doubleDoorPlugin from './double-door.plugin';

const idOf = (ref: ObjectRef): number => Number(String(ref).replace('rs:object/', ''));
const hooked = (plugin: { hooks: { objectIds: ObjectRef | ObjectRef[]; options: string | string[] }[] }, option: string): number[] =>
    plugin.hooks.filter(hook => [hook.options].flat().includes(option)).flatMap(hook => [hook.objectIds].flat().map(idOf));
const sorted = (ids: number[]): number[] => [...ids].sort((a, b) => a - b);

/**
 * A door is written twice: in the table, which says how it swings, and in the hooks, which make a click on it reach the
 * table. One left out of the hooks answers nothing (Falador's 11707 and 11708 for years); one only in the hooks takes
 * the click and does nothing, without even "Nothing interesting happens."
 */
describe('the doors that swing', () => {
    const inTable = sorted(doors.flatMap(({ closed, open }) => [closed, open]));

    it.each(['open', 'close'])('are the ones whose %s is hooked, each by one plugin', option => {
        expect(sorted([...hooked(doorPlugin, option), ...hooked(doubleDoorPlugin, option)])).toEqual([...new Set(inTable)]);
    });
});
