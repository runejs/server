import { Filestore } from '@runejs/filestore';
import { MAGIC_DOOR_LEAF } from './dwarven-mine';
import { DOOR_LEAVES } from './melzars-maze';

/** The Oracle's door in the Dwarven Mine. */
const MAGIC_DOOR = 2586;

describe("Dragon Slayer's doors", () => {
    const { objectStore } = new Filestore('cache', { xteas: {} }).configStore;
    const look = (id: number) => {
        const { objectModels, recolorToFind, recolorToReplace } = objectStore.getObject(id)!.rendering!;
        return { models: [...objectModels!].sort(), recolorToFind, recolorToReplace };
    };

    it.each([...Object.entries(DOOR_LEAVES), [String(MAGIC_DOOR), MAGIC_DOOR_LEAF] as const])('%s stands open as itself', (door, leaf) => {
        expect(look(leaf)).toEqual(look(Number(door)));
        // And nobody can open what is open
        expect(objectStore.getObject(leaf)!.options?.some(Boolean) ?? false).toBe(false);
    });
});
