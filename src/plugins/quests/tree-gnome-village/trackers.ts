import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, hears, stageOf, xOf } from './stages';

/**
 * Montai's three trackers: tracker_gnome.rs2, but for what they found out, which is Old School's transcript: "they do not tell you the actual
 * numbers" (tip.it 50, 10 May 2006). UNVERIFIED (CQ-120).
 */
const talk =
    (tree: (player: Player, stage: number) => DialogueTree): npcInteractionActionHandler =>
    async ({ player, npc }) => {
        await dialogue([player, { npc, key: 'npc' }], tree(player, stageOf(player)));
    };

export const talkToFirst = talk((player, stage) => {
    switch (stage) {
        case Stage.heardMontai:
            return [
                player => [Mood.neutral, `Hi there.`],
                npc => [Mood.bored, `We're trying to hold them back,\nbut without more wood we won't be able to last long.`],
                player => [Mood.neutral, `Hang in there little man.`],
            ];
        case Stage.seeksTrackers:
            return [
                player => [Mood.quiz, `Do you know the coordinates of the Khazard stronghold?`],
                npc => [Mood.happy, `I managed to get one, although it wasn't easy.`],
                execute(() => hears(player, 'height')),
                text => `The gnome tells you the @dbl@height@bla@ coordinate.`,
                player => [Mood.happy, `Well done.`],
                npc => [Mood.neutral, `The other two tracker gnomes\nshould have the other coordinates\nif they're still alive.`],
                player => [Mood.neutral, `OK, take care.`],
            ];
        case Stage.firedBallista:
            return [
                player => [Mood.neutral, `Hello again.`],
                npc => [Mood.neutral, `Well done, you've broken down their defences. This battle must be ours.`],
            ];
        case Stage.foundOrb:
            return [
                player => [Mood.neutral, `How are you tracker?`],
                npc => [Mood.happy, `Now we have the orb I'm much better.\nThey won't stand a chance without it.`],
            ];
        default:
            return stage > Stage.foundOrb
                ? [
                      player => [Mood.neutral, `Hello.`],
                      npc => [Mood.bored, `When will this battle end?\nI feel like I've been fighting forever.`],
                  ]
                : [
                      player => [Mood.neutral, `Hello.`],
                      npc => [Mood.angry, `I can't talk now.\nCan't you see we're trying to win a battle here?`],
                  ];
    }
});

/** He is held by Khazard's men, and heard through the bars from so far. */
export const THROUGH_BARS = 2;
export const talkToSecond = talk((player, stage) => {
    switch (stage) {
        case Stage.notStarted:
        case Stage.started:
            return [
                player => [Mood.neutral, `Hello.`],
                npc => [Mood.shifty, `I can't talk now.\nIf the guards catch me I'll be dead gnome meat.`],
            ];
        case Stage.heardMontai:
        case Stage.gaveLogs:
            return [
                player => [Mood.neutral, `Hi there.`],
                npc => [Mood.neutral, `The battle is far from over.\nIf you have a pure heart you will help us win.`],
            ];
        case Stage.seeksTrackers:
            return [
                player => [Mood.quiz, `Are you OK?`],
                npc => [Mood.bored, `They caught me spying on the stronghold.\nThey beat and tortured me.`],
                npc => [Mood.angry, `But I didn't crack. I told them nothing. They can't break me!`],
                player => [Mood.sad, `I'm sorry little man.`],
                npc => [Mood.shifty, `Don't be. I have the position of the stronghold!`],
                execute(() => hears(player, 'y')),
                text => `The gnome tells you the @dbl@y@bla@ coordinate.`,
                player => [Mood.happy, `Well done.`],
                npc => [Mood.shifty, `Now leave before they find you and all is lost.`],
                player => [Mood.neutral, `Hang in there.`],
                npc => [Mood.angry, `Go!`],
            ];
        case Stage.firedBallista:
            return [
                player => [Mood.neutral, `Hello again.`],
                npc => [Mood.neutral, `Well done, you've broken down their defences.\nThis battle must be ours.`],
            ];
        case Stage.foundOrb:
            return [
                player => [Mood.neutral, `How are you tracker?`],
                npc => [Mood.happy, `Now we have the orb I'm much better. Soon my comrades will come and free me.`],
            ];
        default:
            return [
                player => [Mood.neutral, `Hello.`],
                npc => [Mood.bored, `When will this battle end?\nI feel like I've been locked up my whole life.`],
            ];
    }
});

/**
 * What he makes of 0001 to 0004: as short as tip.it has them on 10 May 2006 and the RuneScape wiki on 27 February 2007, in the words of RuneScape's
 * transcript; Old School's are longer ("More than my head, less than my fingers.", "More than we, less than our feet.").
 */
const RIDDLES = [`Less than my hands.`, `More than my head.`, `Less than our feet.`, `My legs and your legs, ha ha ha!`] as const;
export const talkToThird = talk((player, stage) => {
    switch (stage) {
        case Stage.notStarted:
        case Stage.started:
            return [
                player => [Mood.neutral, `Hello.`],
                npc => [Mood.angry, `I can't talk now.\nCan't you see we're trying to win a battle here?`],
            ];
        case Stage.heardMontai:
        case Stage.gaveLogs:
            return [
                player => [Mood.neutral, `Hi there.`],
                npc => [Mood.sad, `I can't stand this war.\nThe misery, the pain, it's driving me crazy!\nWhen will it end?`],
            ];
        case Stage.seeksTrackers:
            return [
                player => [Mood.quiz, `Are you OK?`],
                npc => [Mood.confused, `OK? Who's OK? Not me! Hee hee!`],
                player => [Mood.quiz, `What's wrong?`],
                npc => [Mood.confused, `You can't see me, no one can.\nMonsters, demons, they're all around me!`],
                player => [Mood.quiz, `What do you mean?`],
                npc => [Mood.confused, `They're dancing, all of them, hee hee.`],
                text => `He's clearly lost the plot.`,
                player => [Mood.quiz, `Do you have the coordinate for the Khazard stronghold?`],
                npc => [Mood.confused, `Who holds the stronghold?`],
                player => [Mood.confused, `What?`],
                execute(() => hears(player, 'x')),
                npc => [Mood.confused, RIDDLES[xOf(player)]],
                player => [Mood.confused, `You're mad.`],
                npc => [Mood.confused, `Dance with me, and Khazard's men are beat.`],
                text => `The toll of war has affected his mind.`,
                player => [Mood.sad, `I'll pray for you little man.`],
                npc => [Mood.quiz, `All day we pray in the hay, hee hee.`],
            ];
        case Stage.firedBallista:
        case Stage.foundOrb:
            return [
                player => [Mood.neutral, `Hello again.`],
                npc => [Mood.confused, `Don't talk to me, you can't see me.\nNo one can, just the demons.`],
            ];
        default:
            return [
                player => [Mood.neutral, `Hello.`],
                npc => [Mood.confused, `I feel dizzy, where am I?\nOh dear, oh dear I need some rest.`],
                player => [Mood.confused, `I think you do.`],
            ];
    }
});
