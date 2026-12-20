import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, stageOf, wearsKhazardArmour } from './stages';

/**
 * The Local by the arena: 377's local.rs2 (its arena_spectator). 377 gives him nothing to say while the General is
 * after the player; the transcript has him praise Bouncer's killer then too, as after.
 */
const tree = (player: Player): DialogueTree => {
    const hello: DialogueTree = [player => [Mood.neutral, `Hello.`]];
    switch (stageOf(player)) {
        case Stage.notStarted:
            return [
                ...hello,
                local => [Mood.quiz, `Hello stranger, are you new to these parts? You look lost.`],
                local => [
                    Mood.happy,
                    `I suppose you're here for the fight arena? There are some rich folk fighting tomorrow. Should be entertaining.`,
                ],
            ];
        case Stage.started:
        case Stage.obtainedArmour:
        case Stage.spokenDrunkGuard:
        case Stage.givenKhaliBrew:
            if (wearsKhazardArmour(player)) {
                return [...hello, local => [Mood.happy, `I heard the Servil family are fighting soon. Should be very entertaining.`]];
            }
            return [
                ...hello,
                local => [Mood.quiz, `Hello stranger, are you new to these parts?`],
                player => [Mood.neutral, `I suppose I am.`],
                local => [Mood.angry, `What's your business?`],
                player => [Mood.neutral, `Just visiting friends in the cells.`],
                local => [Mood.happy, `Visiting, that's funny.`],
                local => [
                    Mood.angry,
                    `Only Khazard guards are allowed to see prisoners. Unless you know where to get some Khazard armour, you won't be visiting anyone.`,
                ],
            ];
        case Stage.enteredOgreFight:
            if (!wearsKhazardArmour(player)) {
                return [
                    ...hello,
                    local => [Mood.happy, `Hello stranger. Khazard's got some great fights lined up this week. I can't wait.`],
                ];
            }
            return [
                ...hello,
                local => [Mood.sad, `Please, I haven't done anything`],
                player => [Mood.confused, `What?`],
                local => [Mood.sad, `I love General Khazard, please believe me.`],
            ];
        case Stage.defeatedOgre:
        case Stage.sentToJail:
        case Stage.defeatedScorpion:
            return [...hello, local => [Mood.shock, `Hey you're the guy from the arena! How'd you get out!`]];
        default:
            return [
                ...hello,
                local => [Mood.shock, `You're the guy who beat Bouncer, amazing!`],
                local => [
                    Mood.shifty,
                    `That makes you a champion to many, but you'd better get out of here while you still can. General Khazard liked that brute.`,
                ],
            ];
    }
};

export const talkToLocal: npcInteractionActionHandler = async ({ player, npc }) => {
    await dialogue([player, { npc, key: 'local' }], tree(player));
};
