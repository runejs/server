import type { NpcInteractionActionHook } from '@engine/action/pipe/npc-interaction.action';
import npcs from '../../../../data/config/npcs/imported/2500-2999.json';
import plugin from './skippy-and-the-mogres.plugin';
import { AS_SEEN, SKIPPY } from './stages';

/** A click on somebody of many forms comes in under the form the player sees, never under the NPC that stands in the world. */
describe('Skippy as he is clicked', () => {
    it('is every form the cache gives him', () => {
        expect(AS_SEEN).toEqual(npcs[SKIPPY as 'rs:unnamed_2795'].cache.transforms.children);
    });

    it.each(['npc_interaction', 'item_on_npc'])('answers %s in all of them', type => {
        const hooks = plugin.hooks.filter(hook => hook.type === type) as NpcInteractionActionHook[];
        expect(hooks.length).toBeGreaterThan(0);
        hooks.forEach(hook => expect(hook.npcs).toEqual(AS_SEEN));
    });
});
