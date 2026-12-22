import { goto } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';
import { plainTalk } from '../talk/plain-talk';

/**
 * The Bedabin's camp: the nomads, who sell water, and the guard at the tent. The words are the OSRS wiki's Transcript:Bedabin
 * Nomad (rev 14289163) and Bedabin Nomad Guard (15092983), as before The Tourist Trap; the moods are Lost City 377's.
 */
export default {
    pluginId: 'rs:bedabin_camp',
    hooks: [
        shopkeeperTalk('rs:bedabin_nomad', shop => [
            keeper => [Mood.neutral, `Hello Effendi! How can I help you?`],
            (options, tag_Choice) => [
                `What is this place?`,
                [
                    player => [Mood.neutral, `What is this place?`],
                    keeper => [
                        Mood.neutral,
                        `This is the camp of the Bedabin. Talk to our leader, Al Shabim, he'll be happy to chat. We can sell you very reasonably priced water...`,
                    ],
                    goto('tag_Choice'),
                ],
                `Where is the Shantay Pass?`,
                [
                    player => [Mood.neutral, `Where is the Shantay Pass?`],
                    keeper => [
                        Mood.neutral,
                        `It is North East of here effendi, across the trackless desert. It will be a thirsty trip, can I interest you in a drink?`,
                    ],
                    goto('tag_Choice'),
                ],
                `What do you have to sell?`,
                shop,
                `Okay, thanks`,
                [player => [Mood.neutral, `Okay, thanks`]],
            ],
        ]),
        plainTalk('rs:bedabin_nomad_guard', [
            npc => [Mood.angry, `Sorry, but you can't use the tent without permission. Orders of Al Shabim.`],
        ]),
    ],
};
