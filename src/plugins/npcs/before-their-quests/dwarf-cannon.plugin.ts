import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Captain Lawgof south of the Coal Trucks, to somebody who has not begun Dwarf Cannon: OSRS's Transcript:Dwarf Cannon. The quest was gone over
 * between Lost City's 377 and our cache, whose broken railings and cannon (15590 to 15597) 377 has not. Whether to join is the quest's to ask.
 *
 * UNVERIFIED (MF-186): that these words came with it, and the faces, which no source gives. A film of late 2006 would settle both.
 */
const face = Mood.neutral;

export default {
    pluginId: 'rs:before_dwarf_cannon',
    hooks: [
        plainTalk('rs:captain_lawgof', ({ appearance }) => [
            player => [face, `Hello.`],
            npc => [
                face,
                `Guthix be praised, the cavalry has arrived! Hero, how would you like to be made an honorary member of the Black Guard?`,
            ],
            player => [face, `The Black Guard? What's that?`],
            npc => [
                face,
                `Hawhaw! 'What's that' ${appearance.gender === 0 ? 'he' : 'she'} asks, what a sense of humour! The Black Guard is the finest regiment in the dwarven army. Only the best of the best are allowed to join it and then they receive months of rigorous training.`,
            ],
            npc => [
                face,
                `However, we are currently in need of a hero, so for a limited time only I'm offering you, a human, a chance to join this prestigious regiment. What do you say?`,
            ],
        ]),
    ],
} satisfies ContentPlugin;
