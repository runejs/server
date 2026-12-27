import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { Mood } from '@plugins/quests/mesanim';
import { understandsGhosts } from '../morytania/ghostspeak';
import { plainTalk } from '../talk/plain-talk';

/**
 * Jorral of the outpost, Blanin and Dron of Rellekka, and Melina and Droalak of Port Phasmatys, to somebody who has not begun Making History: OSRS's transcripts, each one's own. Whether to hear
 * more is the quest's to ask; so is that those without its levels are sent off at the second box.
 *
 * UNVERIFIED (MF-188, MF-191): that OSRS's words are those of 2006, and the faces. A film of 2006 of any of them would settle them.
 */
export default {
    pluginId: 'rs:before_making_history',
    hooks: [
        plainTalk('rs:jorral', [
            player => [Mood.happy, `Hi there.`],
            npc => [Mood.sad, `All is lost!`],
            player => [Mood.confused, `Sorry?`],
            npc => [Mood.sad, `Just look around you! This great building will soon be in ruin.`],
            player => [Mood.quiz, `Great building?`],
            npc => [Mood.neutral, `Of course! This building has a history spanning generations!`],
            player => [Mood.quiz, `Ah, I see, a great history. But why will it be in ruin?`],
            npc => [Mood.angry, `It's to be ripped apart to make way for King Lathas' new alchemists' lab.`],
            player => [Mood.quiz, `Does the king not respect the outpost's GREAT history?`],
            npc => [Mood.neutral, `Well, actually nobody knows what the history is. But there must be something.`],
        ]),
        plainTalk('rs:blanin', ({ appearance }) => [
            player => [Mood.happy, `Good day.`],
            npc => [Mood.happy, `Good day to you ${appearance.gender === 1 ? "ma'am" : 'sir'}.`],
        ]),
        plainTalk('rs:melina:2935', [npc => [Mood.sad, `Leave me be.`]]),
        plainTalk('rs:droalak:2938', player =>
            understandsGhosts(player)
                ? [npc => [Mood.sad, `Please, leave me alone.`], player => [Mood.neutral, `Your loss!`]]
                : [npc => [Mood.neutral, `wooo wooo`]],
        ),
        plainTalk('rs:dron', [player => [Mood.neutral, `Excuse me..`], npc => [Mood.angry, `Leave me or I'll destroy you!`]]),
    ],
} satisfies ContentPlugin;
