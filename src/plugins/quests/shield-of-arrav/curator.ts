import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { curatorOnDigsite } from '@plugins/quests/digsite-quest/curator';
import { Mood } from '@plugins/quests/mesanim';
import { askOfStatuette } from '@plugins/quests/the-golem/museum';
import { takeExactly } from '@plugins/travel/fare';
import { BLACK_ARM_HALF, BlackArm, CERTIFICATE, PHOENIX_HALF, Phoenix, carried, gangsOf } from './stages';

/**
 * The Curator of Varrock Museum: 377's curator.rs2. He takes the two halves of the shield from a gang member and
 * writes two certificates, one for the player and one for the friend who helped. The Golem has a question of its own for him
 * (the-golem/museum.ts), and the Digsite Quest has him stamp a letter and keep the certificates (digsite-quest/curator.ts).
 */

export const CERTIFICATES_WRITTEN = 2;

const shield = (player: Player): DialogueTree | null => {
    const { phoenix, blackArm } = gangsOf(player);
    if (phoenix !== Phoenix.joined && blackArm !== BlackArm.joined) {
        return null;
    }
    const phoenixHalf = carried(player, PHOENIX_HALF) > 0;
    const blackArmHalf = carried(player, BLACK_ARM_HALF) > 0;
    if (phoenixHalf && blackArmHalf) {
        return [
            player => [Mood.quiz, `I have retrieved the shield of Arrav and I would like to claim my reward.`],
            curator => [Mood.shock, `The shield of Arrav? Let me see that!`],
            text => `The curator peers at the shield.`,
            curator => [Mood.shock, `This is incredible!`],
            curator => [Mood.shock, `That shield has been missing for over twenty-five years!`],
            curator => [
                Mood.neutral,
                `Leave the shield here with me and I'll write you out a certificate saying that you have returned the shield, so that you can claim your reward from the King.`,
            ],
            player => [
                Mood.neutral,
                `Can I have two certificates? I needed significant help from a friend to get the shield. We'll split the reward.`,
            ],
            curator => [Mood.happy, `Yes, certainly. Please hand over the shield.`],
            text => `You hand over the shield parts.`,
            execute(() => {
                takeExactly(player, [PHOENIX_HALF, 1], [BLACK_ARM_HALF, 1]);
                // One at a time: a certificate does not stack
                for (let written = 0; written < CERTIFICATES_WRITTEN; written++) {
                    giveOrDrop(player, { itemId: gameId(CERTIFICATE), amount: 1 });
                }
            }),
            text => `The curator writes out two certificates.`,
            curator => [
                Mood.happy,
                `Take these to the king and he'll pay you both handsomely. Please tell your friend to speak to me after giving him his certificate.`,
            ],
        ];
    }
    if (phoenixHalf || blackArmHalf) {
        return [
            player => [Mood.quiz, `I have half the shield of Arrav here. Can I get a reward?`],
            curator => [Mood.neutral, `Well it might be worth a small reward. The entire shield would be worth much more.`],
            player => [Mood.happy, `Ok, I'll hang onto it. And see if I can find the other half.`],
        ];
    }
    return null;
};

const menu = (player: Player): DialogueTree => [
    options => [
        ...askOfStatuette(player),
        `Have you any interesting news?`,
        [player => [Mood.quiz, `Have you any interesting news?`], curator => [Mood.neutral, `No, I'm only interested in old stuff.`]],
        `Do you know where I could find any treasure?`,
        [
            player => [Mood.quiz, `Do you know where I could find any treasure?`],
            curator => [Mood.neutral, `Look around you! This museum is full of treasures!`],
            player => [Mood.sad, `No, I meant treasures for ME.`],
            curator => [Mood.neutral, `Any treasures this museum knows about it goes to great lengths to acquire.`],
        ],
    ],
];

export const talkToCurator: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue(
        [player, { npc, key: 'curator' }],
        [curator => [Mood.neutral, `Welcome to the museum of Varrock.`], ...curatorOnDigsite(player), ...(shield(player) ?? menu(player))],
    );
};
