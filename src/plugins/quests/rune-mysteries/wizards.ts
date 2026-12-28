import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { landByTeleport } from '@plugins/items/teleports/crossing';
import { Mood } from '@plugins/quests/mesanim';
import { hasLandedBesideBlock, landsBesideBlock } from '@plugins/quests/tribal-totem/parcels';
import { castCurseTeleport, teleportToEssenceMine } from '@plugins/skills/runecrafting/essence-mine.plugin';
import { stageOf } from './stages';

/**
 * Wizard Distentor of the Magicians' Guild and Wizard Cromperty of East Ardougne, who send a player to the Rune
 * essence mine once Rune Mysteries is done: 2004scape's wizard_distentor.rs2 and wizard_cromperty.rs2 (Lost City 377
 * has the same lines). No recording has them.
 */

const ESSENCE_QUESTION = 'Can you teleport me to the Rune Essence?';

export const talkToDistentor: npcInteractionActionHandler = async ({ player, npc }) => {
    let teleport = false;
    const lookingAround: DialogueTree = [
        player => [Mood.neutral, `Nothing thanks, I'm just looking around.`],
        distentor => [Mood.neutral, `That's fine with me.`],
    ];
    const opening: DialogueTree = [
        distentor => [Mood.neutral, `Welcome to the Magicians' Guild!`],
        player => [Mood.neutral, `Hello there.`],
        distentor => [Mood.quiz, `What can I do for you?`],
    ];
    const tree: DialogueTree =
        stageOf(player) === 'complete'
            ? [
                  ...opening,
                  options => [
                      `Nothing thanks, I'm just looking around.`,
                      lookingAround,
                      ESSENCE_QUESTION,
                      [player => [Mood.quiz, ESSENCE_QUESTION], execute(() => (teleport = true))],
                  ],
              ]
            : [...opening, ...lookingAround];
    await dialogue([player, { npc, key: 'distentor' }], tree);
    if (teleport) {
        await teleportToEssenceMine(player, npc, 'distentor');
    }
};

/**
 * Cromperty's teleportation block sends a player to the RuneScape Parcel Delivery Team's depot in East Ardougne, where
 * the other block waits, with his own incantation and the wizards' curse cast (2004scape's rpdt_teleport); in Tribal Totem to wherever
 * it has been delivered.
 */
const RPDT_INCANTATION = 'Dipsolum sententa sententi!';

export const talkToCromperty: npcInteractionActionHandler = async ({ player, npc }) => {
    let destination: 'essence' | 'block' | null = null;
    const block = landsBesideBlock(player);

    const teleportMe: DialogueTree = [
        player => [Mood.quiz, `Can I be teleported please?`],
        cromperty => [
            Mood.neutral,
            `By all means! I'm afraid I can't give you any specifics as to where you will come out however. Presumably wherever the other block is located.`,
        ],
        options => [
            `Yes, that sounds good. Teleport me!`,
            [
                player => [Mood.neutral, `Yes, that sounds good. Teleport me!`],
                cromperty => [Mood.happy, `Okey dokey! Ready?`],
                // UNVERIFIED (CQ-121): "Hmmm" is both games', so of August 2007; Lost City 377 has "Hmm...."
                ...(block
                    ? [execute(() => (destination = 'block'))]
                    : [cromperty => [Mood.confused, `Hmmm.... that's odd... I can't seem to get a signal...`]]),
            ],
            `That sounds dangerous. Leave me here.`,
            [player => [Mood.shock, `That sounds dangerous. Leave me here.`], cromperty => [Mood.neutral, `As you wish.`]],
        ],
    ];

    const whatInvented: DialogueTree = [
        player => [Mood.quiz, `So what have you invented?`],
        cromperty => [
            Mood.happy,
            `Ah! My latest invention is my patent pending teleportation block! It emits a low level magical signal, that will allow me to locate it anywhere in the world, and teleport anything`,
        ],
        cromperty => [
            Mood.happy,
            `directly to it! I hope to revolutionise the entire teleportation system! Don't you think I'm great? Uh, I mean it's great?`,
        ],
        options => [
            `So where is the other block?`,
            [
                player => [Mood.quiz, `So where is the other block?`],
                cromperty => [
                    Mood.confused,
                    `Well... Hmm. I would guess somewhere between here and the Wizards' Tower in Misthalin. All I know is that it hasn't got there yet as the wizards there would have contacted me.`,
                ],
                cromperty => [Mood.sad, `I'm using the RPDT for delivery. They assured me it would be delivered promptly.`],
                options => [
                    `Can I be teleported please?`,
                    teleportMe,
                    `Who are the RPDT?`,
                    [
                        player => [Mood.quiz, `Who are the RPDT?`],
                        cromperty => [
                            Mood.happy,
                            `The RuneScape Parcel Delivery Team. They come very highly recommended. Their motto is: 'We aim to deliver your stuff at some point after you have paid us!'`,
                        ],
                    ],
                ],
            ],
            `Can I be teleported please?`,
            teleportMe,
            `Well done, that's very clever.`,
            [
                player => [Mood.neutral, `Well done, that's very clever.`],
                cromperty => [
                    Mood.happy,
                    `Yes it is isn't it? Forgive me for feeling a little smug, this is a major breakthrough in the field of teleportation!`,
                ],
            ],
        ],
    ];

    const twoJobs: DialogueTree = [
        player => [Mood.neutral, `Two jobs? That's got to be tough.`],
        cromperty => [Mood.happy, `Not when you combine them it isn't! I invent MAGIC things!`],
        options => [
            `So what have you invented?`,
            whatInvented,
            `Well, I shall leave you to your inventing.`,
            [
                player => [Mood.confused, `Well, I shall leave you to your inventing.`],
                // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 377 has "Thank you for"
                cromperty => [Mood.neutral, `Thanks for dropping by! Stop again anytime!`],
            ],
        ],
    ];

    const choices: (string | DialogueTree)[] = [`Two jobs? That's got to be tough.`, twoJobs, `So what have you invented?`, whatInvented];
    if (stageOf(player) === 'complete') {
        choices.push(ESSENCE_QUESTION, [player => [Mood.quiz, ESSENCE_QUESTION], execute(() => (destination = 'essence'))]);
    }
    await dialogue(
        [player, { npc, key: 'cromperty' }],
        [cromperty => [Mood.neutral, `Hello there. My name is Cromperty. I am a Wizard, and an inventor.`], options => choices],
    );

    if (destination === 'essence') {
        await teleportToEssenceMine(player, npc, 'cromperty');
    } else if (
        block &&
        destination === 'block' &&
        (await castCurseTeleport(player, npc, RPDT_INCANTATION)) &&
        landByTeleport(player, block)
    ) {
        hasLandedBesideBlock(player);
    }
};
