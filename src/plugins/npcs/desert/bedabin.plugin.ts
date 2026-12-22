import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The guard at the Bedabin's tent: the OSRS wiki's Transcript:Bedabin Nomad Guard (rev 15092983), as before The Tourist Trap, with
 * Lost City 377's mood. The nomads, who sell water, are in shopkeeper-talk.plugin.
 */
export default {
    pluginId: 'rs:bedabin_guard',
    hooks: [
        plainTalk('rs:bedabin_nomad_guard', [
            npc => [Mood.angry, `Sorry, but you can't use the tent without permission. Orders of Al Shabim.`],
        ]),
    ],
};
