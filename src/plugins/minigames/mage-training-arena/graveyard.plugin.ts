import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { setBonesSpellRule } from '@plugins/skills/magic/item-spell-rules';
import { BONES, CHUTE, convertBones, depositFruit, grabBone } from './graveyard';

/** The Creature Graveyard's piles and chutes, and the bones made fruit in it. */
setBonesSpellRule('mage-training-arena-graveyard', convertBones);

export default {
    pluginId: 'rs:mage_training_arena_graveyard',
    hooks: [
        { type: 'object_interaction', objectIds: BONES.map(({ pile }) => pile), options: 'grab', walkTo: true, handler: grabBone },
        { type: 'object_interaction', objectIds: CHUTE, options: 'deposit', walkTo: true, handler: ({ player }) => depositFruit(player) },
    ],
} satisfies ContentPlugin;
