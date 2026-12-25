import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { COINS, JUG_OF_WATER, QUEST_ID, Stage, setStage, stageOf } from './stages';

/**
 * Hassan, Chancellor to the Emir, in Al Kharid's palace: 2004scape's hassan.rs2. He starts the quest, and pays the
 * 700 coins once the prince is out.
 */

export const REWARD_COINS = 700;

const notStarted = (player: Player): DialogueTree => [
    hassan => [Mood.neutral, `Greetings I am Hassan, Chancellor to the Emir of Al- Kharid.`],
    options => [
        `Can I help you? You must need some help here in the desert.`,
        [
            player => [Mood.happy, `Can I help you? You must need some help here in the desert.`],
            hassan => [
                Mood.neutral,
                `I need the services of someone, yes. If you are interested, see the spymaster, Osman. I manage the finances here. Come to me when you need payment.`,
            ],
            execute(() => setStage(player, Stage.started)),
        ],
        `It's just too hot here. How can you stand it?`,
        [
            player => [Mood.sad, `It's just too hot here. How can you stand it?`],
            hassan => [Mood.neutral, `We manage, in our humble way. We are a wealthy town and we have water. It cures many thirsts.`],
            // Only to a player with room for it
            ...(player.inventory.hasSpace()
                ? [execute(() => player.giveItem(JUG_OF_WATER)), item => [JUG_OF_WATER, `The chancellor hands you some water.`]]
                : []),
        ],
        `Do you mind if I just kill your warriors?`,
        [
            player => [Mood.quiz, `Do you mind if I just kill your warriors?`],
            hassan => [
                Mood.neutral,
                `You are welcome. They are not expensive. We have them here to stop the elite guard being bothered. They are a little harder to kill.`,
            ],
        ],
    ],
];

const treeFor = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage === Stage.notStarted) {
        return notStarted(player);
    }
    if (stage === Stage.started) {
        return [
            hassan => [Mood.quiz, `Have you found the spymaster, Osman, yet? You cannot proceed in your task without reporting to him.`],
        ];
    }
    if (stage === Stage.spokenOsman) {
        return [hassan => [Mood.happy, `I understand the Spymaster has hired you. I will pay the reward only when the Prince is rescued.`]];
    }
    if (stage === Stage.saved) {
        return [
            hassan => [
                Mood.happy,
                `You have the eternal gratitude of the Emir for rescuing his son. I am authorised to pay you 700 coins.`,
            ],
            execute(() => {
                // UNVERIFIED (CQ-32): in a video of 18 February 2007 (AYgahiNzRkw, 6:54), right before "Congratulations! Quest
                // complete!"; Lost City 377 has no such line. One of 2006 would settle it.
                player.sendMessage(`The chancellor pays you ${REWARD_COINS} coins.`);
                player.setQuestProgress(QUEST_ID, 'complete');
            }),
        ];
    }
    if (stage === 'complete') {
        // 2004scape's, from a 2006 guide
        return [
            hassan => [
                Mood.happy,
                `You are a friend of the town of Al-Kharid. If we have more tasks to complete, we will ask you. Please, keep in contact. Good employees are not easy to find.`,
            ],
        ];
    }
    return [hassan => [Mood.happy, `I see you are getting on well with the rescue. Obtaining a key must have saved you some time.`]];
};

export const talkToHassan: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'hassan' }], treeFor(player));
};

/** 2004scape's quest_prince completion: 700 coins, at the player's feet if they have no room. */
export const payReward = (player: Player): void => giveOrDrop(player, { itemId: gameId(COINS), amount: REWARD_COINS });
