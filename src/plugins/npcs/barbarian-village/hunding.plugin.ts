import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Hunding, who watches over the Barbarian Village from its tower since 20 Feb 2006, and knows its history. The words are
 * the OSRS wiki's Transcript:Hunding (rev 14328533).
 *
 * UNVERIFIED (MT-20): no source gives the faces here, so they are neutral. A recording would settle them.
 */
const face = Mood.neutral;

const TO_THE_LONGHALL: DialogueTree = [
    hunding => [
        face,
        `Bah! Go down to the longhall, and there you will find excitement aplenty! Our finest warrior, Gunthor the Brave, will give you a rousing welcome!`,
    ],
    player => [face, `I'll bear it in mind.`],
];

const HISTORY: DialogueTree = [
    player => [face, `Would you care to tell me more?`],
    hunding => [face, `Oh? You are not so ignorant as I thought. Very well, I shall speak of our tribe...`],
    hunding => [
        face,
        `Our elders remember that about a century ago we were living in the lands far to the west. We were a large nomadic mountain tribe, settling wherever there was food, moving on when it had run out. As the tribe`,
    ],
    hunding => [
        face,
        `grew larger, it was hard to find enough food for everyone, and we were forced to shift our camp more and more often. In time, a warrior called Gunnar took his friends and their families and left the larger tribe,`,
    ],
    hunding => [
        face,
        `moving south in search of new places. They eventually settled here and built this village, finding that the old nomadic traditions were no longer needed.`,
    ],
    hunding => [face, `Our current chieftain, Gunthor the Brave, is a direct-line descendent of Gunnar.`],
    hunding => [
        face,
        `However, our ways have changed little in the last century. Although more and more people use magical powers, we do not believe it is wise to take upon oneself the power of the gods in this way. To this day, we fight`,
    ],
    hunding => [
        face,
        `with the mighty sword, the vicious axe and the swift arrow on the wind. Some of our young, wishing to try so-called 'civilisation' and the softness of city life, abandon the tribe and move to the cities. It is sad to`,
    ],
    hunding => [
        face,
        `see them go, but we do not prevent them; we live here in our village because we love this life - we do not force it on those whom it does not suit.`,
    ],
    hunding => [face, `There, I have said enough.`],
    player => [face, `Thank you.`],
];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'hunding' }],
        [
            player => [face, `Hello.`],
            hunding => [face, `What are you doing in our village, outlander?`],
            options => [
                `Nothing much.`,
                [player => [face, `Nothing much.`], ...TO_THE_LONGHALL],
                `I'm exploring.`,
                [
                    player => [face, `I'm exploring.`],
                    hunding => [
                        face,
                        `Bah! You cannot hope to learn anything of us just by strolling through our village! We are an ancient tribe, our ways date back to the time before Avarrocka was founded!`,
                    ],
                    options => [
                        `Tell me about your tribe.`,
                        HISTORY,
                        `You look like a load of primitive savages.`,
                        [
                            player => [face, `You look like a load of primitive savages.`],
                            hunding => [face, `And you look like an arrogant fool. And you smell like a raccoon's bottom.`],
                        ],
                        `I'm bored.`,
                        [player => [face, `I'm bored.`], ...TO_THE_LONGHALL],
                    ],
                ],
                `I came to kill you all!`,
                [
                    player => [face, `I came to kill you all!`],
                    hunding => [face, `Ho ho! Brave words indeed from an outerlander! Go down to the longhall and try it!`],
                ],
            ],
        ],
    );
};

export default {
    pluginId: 'rs:hunding',
    hooks: [{ type: 'npc_interaction', npcs: 'rs:hunding', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk }],
};
