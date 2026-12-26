import { cutsceneProblems } from '@engine/world/actor/player/cutscene/problems';
import { throughTheTelescope } from './telescope';

describe("the Wise Old Man's telescope", () => {
    it('can be played, for as long as it is recorded', () => {
        expect(cutsceneProblems(throughTheTelescope)).toEqual([]);
        // Three ticks into the dark, and back a tick after it is dark again: 29 from the eye put to it
        expect(throughTheTelescope.darkAfter! + throughTheTelescope.length!).toBe(29);
    });
});
