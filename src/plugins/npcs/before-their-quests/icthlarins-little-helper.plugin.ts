import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Sophanem's sphinx and its cat, to somebody who has begun neither quest there: OSRS's Transcript:Sphinx and Transcript:Neite. The town's workers are not
 * here: what OSRS has them say is of the plague that came with Contact!.
 *
 * UNVERIFIED (MF-188): that the words are of 2006, and the faces. "Bring your cat to me again" is odd to somebody whom the Sphinx has never met, but OSRS's
 * page has it as what anybody without a cat is told. A film of 2006 would settle it.
 */
export default {
    pluginId: 'rs:before_icthlarins_little_helper',
    hooks: [
        { ...plainTalk('rs:neite', []), handler: ({ npc }) => npc.say(`Miaoww`) },
        plainTalk('rs:sphinx', [
            player => [Mood.happy, `Good day.`],
            npc => [
                Mood.neutral,
                `I have no interest in speaking with you. You should bring your cat to me again. The two of us have much to discuss.`,
            ],
        ]),
    ],
} satisfies ContentPlugin;
