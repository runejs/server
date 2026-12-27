import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { isTakenAway } from './prison';
import { COMPLETE, Stage, goesFrom, stageOf } from './stages';

/** Glough, at home: glough.rs2. UNVERIFIED (CQ-119). */
const says = (player: Player): DialogueTree => {
    switch (stageOf(player)) {
        case Stage.toldGlough:
        case Stage.openedTrapdoor:
        case Stage.beatDemon:
        case Stage.searchesRoots:
        case COMPLETE:
            return [
                player => [Mood.quiz, `Hello?`],
                glough => [Mood.angry, `I warn you now, human: stay out of my affairs!`],
                player => [Mood.angry, `I've stopped you before, Glough, and I'll stop you again!`],
            ];
        case Stage.heardOfKey:
            return [
                player => [Mood.angry, `I'm going to stop you, Glough!`],
                glough => [Mood.angry, `You're becoming quite annoying traveller!`],
                text => `Glough is searching his pockets.`,
                glough => [Mood.angry, `Where are that darn key?`],
                glough => [Mood.angry, `Leave human, before I have you put in the cage!`],
            ];
        case Stage.hasOrder:
            return [
                player => [Mood.angry, `I know what you're up to Glough!`],
                glough => [Mood.angry, `You have no idea human!`],
                player => [
                    Mood.angry,
                    `You may be able to make a fleet but the tree gnomes will never follow you into battle against humans.`,
                ],
                glough => [
                    Mood.angry,
                    `So, you know more than I thought! The gnomes fear humanity more than any other race. I just need to give them a push in the right direction. There's nothing you can do traveller! Leave before it's too late!`,
                ],
                player => [Mood.angry, `King Narnode won't allow it!`],
                glough => [Mood.angry, `The King's a fool and a coward! He'll bow to me! You'll soon be back in that cage!`],
            ];
        case Stage.foundJournal:
            return [
                player => [Mood.angry, `Glough! I don't know what you're up to but I know you paid Charlie to get those rocks!`],
                glough => [Mood.angry, `You're a fool human! You have no idea what's going on.`],
                player => [Mood.angry, `I know the Grand Tree's dying!\nAnd I think you're part of the reason.`],
                glough => [Mood.angry, `How dare you accuse me! I'm the head tree guardian!`],
                glough => [Mood.angry, `Guards! Guards!`],
            ];
        case Stage.toldKing:
            return [
                player => [Mood.neutral, `Hello.`],
                text => `The gnome is munching on a worm hole.`,
                glough => [Mood.angry, `Can I help human?\nCan't you see I'm eating?!`],
                text => `The gnome continues to eat.`,
                player => [Mood.sad, `The King asked me to inform you\nthat the Daconia rocks have been taken!`],
                glough => [Mood.shock, `Surely not!`],
                player => [Mood.neutral, `Apparently a human took them from Hazelmere. Hazelmere believed him; he had the King's seal!`],
                glough => [Mood.angry, `I should've known! The humans are going to invade!`],
                player => [Mood.shock, `Never!`],
                execute(() => goesFrom(player, Stage.toldKing, Stage.toldGlough)),
                glough => [Mood.angry, `Your type can't be trusted!\nI'll take care of this! Go back to the King.`],
            ];
        default:
            return [
                player => [Mood.happy, `Hello there!`],
                glough => [Mood.angry, `You shouldn't be here human!`],
                player => [Mood.sad, `What do you mean?`],
                glough => [Mood.angry, `The Gnome Stronghold is for gnomes alone!`],
                player => [Mood.angry, `Surely not!`],
                glough => [Mood.angry, `We don't need your sort round here!`],
                text => `He doesn't seem very nice!`,
            ];
    }
};

export const talkToGlough = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const isAccused = stageOf(player) === Stage.foundJournal;
    if ((await dialogue([player, { npc, key: 'glough' }], says(player))) && isAccused) {
        await isTakenAway(player);
    }
};
