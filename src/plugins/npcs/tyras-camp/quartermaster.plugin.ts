import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';

/**
 * The quartermaster of the Tyras camp, whose shop is opened by talk alone: the OSRS wiki's Transcript:Quartermaster (rev
 * 14346915), as before Regicide, which is not built.
 *
 * UNVERIFIED (MF-61): the moods are ours; the transcript gives none. A recording of him would settle them.
 */
const quartermaster = (shop: DialogueTree, player: Player): DialogueTree => [
    keeper => [
        Mood.neutral,
        `Good day ${player.appearance.gender === 0 ? 'sir' : 'miss'}. I'm the quartermaster for this camp. We have a little we could trade here.`,
    ],
    keeper => [Mood.quiz, `We should be getting a new stock soon. Would you like a look at what we do have?`],
    options => [
        `Yes please. What are you selling?`,
        [player => [Mood.quiz, `Yes please. What are you selling?`], ...shop],
        `No thanks.`,
        [player => [Mood.neutral, `No thanks.`]],
    ],
];

export default {
    pluginId: 'rs:tyras_quartermaster',
    hooks: [shopkeeperTalk('rs:quartermaster', quartermaster)],
} as ContentPlugin;
