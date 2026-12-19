import { Js5Store } from '@engine/cache/js5/store';
import { Skeletons, findMismatches } from './npc-sequence-skeletons';

/**
 * An NPC's combat sequences (attack, block, death, each attack's own, a dragon's breaths) are built on the framemap of
 * its own stand animation in our cache: one on another skeleton bends its model (the hill giant, remodelled by 2006, was
 * given 2004scape's sequences for its old rig and stretched). Any NPC config added or imported must keep to this.
 */
describe("NPCs' combat sequences", () => {
    it("are all on the skeleton of the NPC's stand animation", () => {
        const mismatches = findMismatches('data/config/npcs', new Skeletons(Js5Store.open('cache')));
        expect(
            mismatches.map(
                ({ key, stand, framemap, wrong }) =>
                    `${key} (stand ${stand}, framemap ${framemap}): ${wrong.map(w => `${w.where} ${w.sequence} on ${w.framemap}`).join(', ')}`,
            ),
        ).toEqual([]);
    });
});
