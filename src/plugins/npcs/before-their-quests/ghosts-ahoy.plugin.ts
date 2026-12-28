import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { understandsGhosts } from '../morytania/ghostspeak';
import { plainTalk } from '../talk/plain-talk';

const WAILS: DialogueTree = [npc => [Mood.neutral, `Woooo wooo wooooo woooo`], text => `You cannot understand the ghost.`];
const heard =
    (talk: DialogueTree) =>
    (player: Player): DialogueTree =>
        understandsGhosts(player) ? talk : WAILS;

/**
 * Port Phasmatys and the crone by its wood, to somebody who has not begun Ghosts Ahoy: OSRS's transcripts, each one's own. The ghosts wail at whoever has no
 * ghostspeak amulet on. Of Robin the end is the quest's, whose bed linen is a task of it, and so is what the innkeeper has to be done. Not here are Velorina,
 * whose talk is the quest from the first; the farmer, of whom there is no page; and the banker and the two captains, who have plugins of their own
 * (morytania/ghost-banker, travel/dragontooth-boat).
 *
 * UNVERIFIED (MF-188): that OSRS's words are those of 2006 (both games have 38 of its 41 sentences, so of August 2007 or before), and the faces but the
 * sailor's and the wail's, which are recorded (OSRS 1846 t6271 to t6277).
 * A film of 2006 in Port Phasmatys would settle them.
 */
const innkeeper: DialogueTree = [
    player => [Mood.happy, `Hello there!`],
    npc => [Mood.happy, `Greetings, traveller. Welcome to 'The Green Ghost' Tavern. What can I do you for?`],
    options => [
        `Can I buy a beer?`,
        [
            player => [Mood.quiz, `Can I buy a beer?`],
            npc => [
                Mood.sad,
                `Sorry, but our pumps dried up over half a century ago. We of this village do not have much of a thirst these days.`,
            ],
        ],
        `Can I hear some gossip?`,
        [
            player => [Mood.quiz, `Can I hear some gossip?`],
            npc => [Mood.neutral, `I suppose, as long as you keep it to yourself...`],
            npc => [
                Mood.shifty,
                `You see Gravingas out there in the marketplace? He speaks for the silent majority of Port Phasmatys, for those of us who would prefer to pass over into the next world.`,
            ],
        ],
        `What happened to the folk of this town?`,
        [
            player => [Mood.quiz, `What happened to the folk of this town?`],
            npc => [Mood.neutral, `That's a long story, my friend, but you look like you have the time...`],
            npc => [Mood.quiz, `Do you know why ghosts exist?`],
            player => [
                Mood.neutral,
                `A ghost is a soul left in limbo, unable to pass over to the next world; they might have something left to do in this world that torments them, or they might just have died in a state of confusion.`,
            ],
            npc => [
                Mood.neutral,
                `Yes, that is normally the case. But here in Port Phasmatys, we of this town once chose freely to become ghosts!`,
            ],
            player => [Mood.shock, `Why on earth would you do such a thing?`],
            // UNVERIFIED (RW-1): "of Gielinor" is Old School's; RuneScape's transcript ends at "the eastern lands." A film of 2006 or 2007 would settle it
            npc => [
                Mood.neutral,
                `It is a long story. Many years ago, this was a thriving port, a trading centre to the eastern lands of Gielinor. We became rich on the profits made from the traders that came across the eastern seas.`,
            ],
            npc => [Mood.sad, `We were very happy... until Lord Drakan noticed us.`],
            npc => [
                Mood.sad,
                `He sent unholy creatures to demand that a blood-tithe be paid to the Lord Vampyre, as is required from all in the domain of Morytania. We had no choice but to agree to his demands.`,
            ],
            npc => [
                Mood.neutral,
                `As the years went by, our numbers dwindled and many spoke of abandoning the town for safer lands. Then, Necrovarus came to us.`,
            ],
            npc => [
                Mood.neutral,
                `He came from the eastern lands, but of more than that, little is known. Some say he was once a mage, some say a priest. Either way, he was in possession of knowledge totally unknown to even the most learned among us.`,
            ],
            npc => [
                Mood.neutral,
                `Necrovarus told us that he had been brought by a vision he'd had of an underground source of power. He inspired us to delve beneath the town, promising us the power to repel the vampyres.`,
            ],
            npc => [
                Mood.neutral,
                `Deep underneath Phasmatys, we found a pool of green slime that Necrovarus called ectoplasm. He showed us how to build the Ectofuntus, which would turn the ectoplasm into the power he had promised us.`,
            ],
            npc => [
                Mood.neutral,
                `Indeed, this Ectopower did repel the vampyres; they would not enter Phasmatys once the Ectofuntus began working. But little did we know that we had exchanged one evil for yet another - Ectopower.`,
            ],
            npc => [
                Mood.sad,
                `Little by little, we began to lose any desire for food or water, and our desire for the Ectopower grew until it dominated our thoughts entirely. Our bodies shrivelled and, one by one, we died.`,
            ],
            npc => [
                Mood.sad,
                `The Ectofuntus and the power it emanates keeps us here as ghosts - some, like myself, content to remain in this world; some becoming tortured souls who we do not allow to pass our gates.`,
            ],
            npc => [
                Mood.sad,
                `We would be able to pass over into the next world but Necrovarus has used his power to create a psychic barrier, preventing us.`,
            ],
            npc => [Mood.sad, `We must remain here for all eternity, even unto the very end of the world.`],
        ],
        `Nothing, thanks.`,
        [player => [Mood.neutral, `Nothing, thanks.`]],
    ],
];

const sailor: DialogueTree = [
    player => [Mood.quiz, `Hi there. Why do you still bother having ships here? I mean - you're dead, what use are they to you?`],
    npc => [
        Mood.neutral,
        `We keep ships because we still need trade in Phasmatys. Every trader that comes to Phasmatys is made to worship the Ectofuntus, so that the Ectopower doesn't run out.`,
    ],
    player => [Mood.quiz, `So, without traders to worship in the Temple you're history, right?`],
    npc => [Mood.neutral, `Aye, matey.`],
];

const gravingas: DialogueTree = [
    npc => [Mood.quiz, `Will you join with me and protest against the evil ban of Necrovarus and his disciples?`],
    player => [Mood.neutral, `I'm sorry, I don't really think I should get involved.`],
    npc => [Mood.sad, `Ah, the youth of today - so apathetic to politics.`],
];

export default {
    pluginId: 'rs:before_ghosts_ahoy',
    hooks: [
        plainTalk('rs:old_crone', [
            player => [Mood.happy, `Hello, old woman.`],
            npc => [Mood.neutral, `I'm over 100 years old, you know.`],
        ]),
        plainTalk('rs:robin', [
            player => [Mood.happy, `It's nice to see another human face around here.`],
            npc => [Mood.angry, `Leave me be, peasant - I am relaxing.`],
            player => [Mood.angry, `Well, that's nice!`],
            npc => [Mood.quiz, `Do you know who I am?`],
            player => [Mood.neutral, `I'm sorry, I haven't had the privilege.`],
            npc => [Mood.happy, `I, peasant, am Robin, Master Bowman. I am very famous you know.`],
            player => [Mood.neutral, `Oh, Robin, Master Bowman, I see.`],
            npc => [Mood.quiz, `So have you heard of me?`],
            player => [Mood.neutral, `No.`],
        ]),
        plainTalk('rs:ghost_innkeeper', heard(innkeeper)),
        plainTalk('rs:ghost_sailor', heard(sailor)),
        plainTalk('rs:gravingas', heard(gravingas)),
    ],
} satisfies ContentPlugin;
