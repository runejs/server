import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { COINS, REWARD_COINS, Stage, completeQuest, giveOrDrop, setStage, stageOf } from './stages';

/**
 * Lady Servil by her broken cart north-west of the arena: 377's lady_servil.rs2, in 377's words. Films of the restored
 * game of 2007 show her opening as 377 has it, sobs and all (nptASzjG_Xk at 0:53, etS0gMlcxx8 at 0:18), where the later
 * transcript differs. Her first menu is 377's too: the transcript's "Start the Fight Arena quest?" is later OSRS. She
 * rewards the player once the Servils are free, whether or not the General is dead (377's queue arena_quest_complete).
 *
 * UNVERIFIED (FAR-4): the faces once the quest is done, Lost City's guesses. A film of that talk would settle them.
 */
const tree = (player: Player): DialogueTree => {
    switch (stageOf(player)) {
        case Stage.complete:
        case Stage.completeDefeatedGeneral:
            return [
                player => [Mood.neutral, `Hello Lady Servil.`],
                lady => [Mood.happy, `Oh hello my dear. My husband and son are resting while I wait for the cart fixer.`],
                player => [Mood.happy, `I hope he's not too long.`],
                lady => [Mood.happy, `Thanks again for everything.`],
            ];
        case Stage.freedServils:
        case Stage.defeatedGeneral:
            return [
                player => [Mood.neutral, `Lady Servil.`],
                lady => [Mood.shock, `You're alive, I thought Khazard's men had taken you.`],
                lady => [
                    Mood.happy,
                    `My son and husband are safe and recovering at home. Without you they would certainly be dead. I am truly grateful for your service.`,
                ],
                lady => [Mood.happy, `All I can offer in return is material wealth. Please take these coins as a sign of my gratitude.`],
                execute(() => completeQuest(player)),
            ];
        case Stage.enteredOgreFight:
        case Stage.defeatedOgre:
        case Stage.sentToJail:
        case Stage.defeatedScorpion:
        case Stage.defeatedBouncer:
            return [
                player => [Mood.neutral, `Lady Servil. I freed your son, however he has returned to the arena to help your husband.`],
                lady => [Mood.shock, `Oh no, they won't stand a chance. Please go back and help.`],
            ];
        case Stage.spokenDrunkGuard:
        case Stage.givenKhaliBrew:
            return [
                // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 377 has "I've"
                player => [Mood.neutral, `Lady Servil, I have managed to infiltrate General Khazard's arena.`],
                lady => [Mood.quiz, `And my family?`],
                player => [Mood.neutral, `I'm working on it.`],
                lady => [Mood.sad, `Please hurry.`],
            ];
        case Stage.obtainedArmour:
            return [
                player => [Mood.neutral, `Hello Lady Servil.`],
                lady => [Mood.quiz, `Have you had any luck with freeing my family?`],
                player => [Mood.neutral, `I've managed to get a guard's uniform, hopefully I can infiltrate the arena.`],
                lady => [Mood.sad, `Please hurry.`],
            ];
        case Stage.notStarted:
            return [
                player => [Mood.neutral, `Hi there, looks like you're in some trouble.`],
                lady => [Mood.sad, `Oh I wish this broken cart was my only problem. sob.. I've got to find my family.. sob.`],
                options => [
                    `I hope you can, good luck.`,
                    [player => [Mood.neutral, `I hope you can, good luck.`]],
                    `Can I help you?`,
                    [
                        player => [Mood.quiz, `Can I help you?`],
                        lady => [Mood.sad, `Would you? Please?`],
                        lady => [
                            Mood.sad,
                            `I'm Lady Servil, my husband is Sir Servil. We were travelling north together with our son Jeremy when we were ambushed by General Khazard's men.`,
                        ],
                        player => [Mood.quiz, `General Khazard?`],
                        lady => [Mood.sad, `He's been after me ever since I declined his hand in marriage.`],
                        lady => [
                            Mood.sad,
                            `Now he's kidnapped my husband and son to fight in his battle arena to the south of here. I hate to think what he'll do to them. He's a sick and twisted man.`,
                        ],
                        execute(() => setStage(player, Stage.started)),
                        player => [Mood.neutral, `I'll try my best to return your family.`],
                        lady => [Mood.sad, `Please do. My family is wealthy and can reward you handsomely. I'll be waiting here for you.`],
                    ],
                ],
            ];
        default:
            return [player => [Mood.neutral, `Hello Lady Servil.`], lady => [Mood.sad, `Brave traveller, please... bring back my family.`]];
    }
};

export const talkToLadyServil: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'lady' }], tree(player));
};

/** The reward (377's queue arena_quest_complete): 1,000 coins; the experience is the quest's own. */
export const payReward = (player: Player): void => giveOrDrop(player, COINS, REWARD_COINS);
