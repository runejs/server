import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { CADAVA_POTION, QUEST_ID, Stage, carries, stageOf } from './stages';

/**
 * Father Lawrence in north-east Varrock's church: 2009scape's FatherLawrenceDialogue, 2004scape's moods where it has
 * the line. With the potion carried he says the OSRS transcript's and 2004scape's line, which 2009scape lacks: its
 * berry hint reads wrong to a player holding the potion. The berry hint itself is kept as written, though in 435
 * cadava berries come from imps, not from bushes by the mine.
 */

const sermon = (player: Player): DialogueTree => [
    lawrence => [Mood.neutral, `...and let Saradomin light the way for you... Urgh!`],
    lawrence => [Mood.neutral, `Can't you see that I'm in the middle of a Sermon?!`],
    player => [Mood.neutral, `But Romeo sent me!`],
    lawrence => [Mood.neutral, `But I'm busy delivering a sermon to my congregation!`],
    player => [Mood.neutral, `Yes, well, it certainly seems like you have a captive audience!`],
    lawrence => [Mood.neutral, `Ok, ok...what do you want so I can get rid of you and continue with my sermon?`],
    player => [Mood.neutral, `Romeo sent me. He says you may be able to help.`],
    lawrence => [Mood.confused, `Ah Romeo, yes. A fine lad, but a little bit confused.`],
    player => [
        Mood.neutral,
        `Yes, very confused....Anyway, Romeo wishes to be married to Juliet! She must be rescued from her father's control!`,
    ],
    lawrence => [Mood.happy, `I agree, and I think I have an idea! A potion to make her appear dead...`],
    player => [Mood.neutral, `Dead! Sounds a bit creepy to me...but please, continue.`],
    lawrence => [Mood.neutral, `The potion will only make Juliet 'appear' dead...then she'll be taken to the crypt...`],
    player => [Mood.neutral, `Crypt! Again...very creepy! You must have some strange hobbies.`],
    lawrence => [
        Mood.happy,
        `Then Romeo can collect her from the crypt! Go to the Apothecary, tell him I sent you and that you'll need a 'Cadava' potion.`,
    ],
    player => [Mood.neutral, `Apart from the strong overtones of death, this is turning out to be a real love story.`],
    execute(() => {
        if (stageOf(player) === Stage.passedMessage) {
            player.setQuestProgress(QUEST_ID, Stage.spokenFather);
        }
    }),
];

const didYouFindTheApothecary = (player: Player): DialogueTree => [
    lawrence => [Mood.quiz, `Did you find the Apothecary?`],
    ...(carries(player, CADAVA_POTION)
        ? ([
              player => [Mood.happy, `I've got the cadava potion.`],
              lawrence => [
                  Mood.happy,
                  `Good! Good work! Ok, take it to Juliet, she's expecting you. I'll talk to Romeo and make sure he knows what to do.`,
              ],
          ] as DialogueTree)
        : ([
              player => [Mood.neutral, `Yes I did. He's told me I must find some Cadava berries.`],
              lawrence => [Mood.neutral, `Well, good luck with that...they're quite tricky to find.`],
              player => [Mood.neutral, `Any clues where I can start to look?`],
              lawrence => [
                  Mood.neutral,
                  `I heard some kids saying they saw some the other day. They were visiting the mining place to the south east of Varrock.`,
              ],
              player => [Mood.neutral, `Ok, that's as good a place to start looking as any.`],
          ] as DialogueTree)),
];

export const talkToFatherLawrence: npcInteractionActionHandler = ({ player, npc }) => {
    const stage = stageOf(player);
    let tree: DialogueTree;
    if (stage === 'complete') {
        tree = [
            player => [Mood.neutral, `Hi again!`],
            lawrence => [Mood.happy, `I sing and I drink and I wake up in gutters.`],
            lawrence => [Mood.happy, `Top of the morning to you.`],
        ];
    } else if (stage === Stage.passedMessage) {
        tree = sermon(player);
    } else if (stage === Stage.spokenFather) {
        tree = [lawrence => [Mood.quiz, `Ah, have you found the Apothecary yet? Remember, Cadava potion, for Juliet.`]];
    } else if (stage >= Stage.spokenApothecary) {
        tree = didYouFindTheApothecary(player);
    } else {
        tree = [
            lawrence => [Mood.happy, `Oh to be a father in the times of whiskey.`],
            lawrence => [Mood.happy, `I sing and I drink and I wake up in gutters.`],
            lawrence => [Mood.happy, `Top of the morning to you.`],
        ];
    }
    dialogue([player, { npc, key: 'lawrence' }], tree);
};
