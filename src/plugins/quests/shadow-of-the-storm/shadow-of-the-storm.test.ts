import { cutsceneProblems } from '@engine/world/actor/player/cutscene/problems';
import type { Cutscene } from '@engine/world/actor/player/cutscene/schema';
import * as scenes from './scenes';

const cutscenes = Object.values(scenes).filter(
    (each): each is Cutscene => typeof each === 'object' && each !== null && 'steps' in each && 'stage' in each,
);

describe("Shadow of the Storm's scenes", () => {
    it('are all here to be asked about', () => {
        expect(cutscenes).toHaveLength(5);
    });

    // The runner refuses one that has any, as it is to begin
    it.each(cutscenes.map(scene => [scene.id, scene] as const))('%s can be played', (_, scene) => {
        expect(cutsceneProblems(scene)).toEqual([]);
    });
});
