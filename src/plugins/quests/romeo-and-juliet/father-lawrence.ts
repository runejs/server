import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import { Mood } from '@plugins/quests/mesanim';
import { CADAVA_POTION, QUEST_ID, Stage, carries, stageOf } from './stages';

/**
 * Father Lawrence in north-east Varrock's church: 2009scape's FatherLawrenceDialogue, 2004scape's moods where it has
 * the line. With the potion carried he says the OSRS transcript's and 2004scape's line, which 2009scape lacks: its
 * berry hint reads wrong to a player holding the potion. The berry hint itself is kept as written, though in 435
 * cadava berries come from imps, not from bushes by the mine.
 *
 * The sermon's words are the OSRS transcript's; how it plays is on four videos of 2007 (research/CUTSCENES-ON-FILM.md 3;
 * LoKzbkkwbfM, 30 July, 5:18 to 5:33, for the camera and the ticks): the view cuts to the congregation asleep in the pews
 * for two lines that pass by themselves, and the player's is heard over their head too, in the transcript's three parts.
 */

/** The bald man in the pews, Jeremy Clerksin, whose head the videos show over the name "Congregation". */
const CONGREGATION = 'rs:jeremy_clerksin';
/** From the altar over the open book: worked out from where five things of the church stand in the picture. */
const PEWS_CAMERA = { moveTo: { x: 3254, y: 3486, height: 315 }, lookAt: { x: 3255, y: 3481, height: 50 } };
const ASLEEP_TICKS = 5;
const CAPTIVE_TICKS = 9;

/** The player's line over their head, in the transcript's three parts. */
const CAPTIVE_AUDIENCE = [`Yes, well, it certainly seems`, `like you have a captive`, `audience!`];
// UNVERIFIED (CQ-2): the first part comes with the chatbox line and the others follow in one or two ticks each on the
// videos of 20 November and 24 December 2007 (AJU5eVg5Zls, 1grrZMIsT88), whose speed is uneven. A steadier one would tell.
const OVERHEAD_TICKS = 2;

const sayOverhead = async (player: Player, parts: string[]): Promise<void> => {
    for (const [index, part] of parts.entries()) {
        if (index > 0) {
            await schedule(OVERHEAD_TICKS);
        }
        // A player who has logged out in between keeps nothing of it: their next login is another object
        player.overhead(part);
    }
};

const interrupting: DialogueTree = [
    lawrence => [Mood.neutral, `"...and let Saradomin light the way for you... " Urgh!`],
    lawrence => [Mood.neutral, `Can't you see that I'm in the middle of a Sermon?!`],
    player => [Mood.neutral, `But Romeo sent me!`],
    lawrence => [Mood.neutral, `But I'm busy delivering a sermon to my congregation!`],
];

/** The congregation asleep, and what the player makes of it: false if the player left meanwhile. */
const lookAtTheCongregation = async (player: Player): Promise<boolean> => {
    const congregation = { npc: CONGREGATION, key: 'congregation', name: 'Congregation' };
    player.camera.moveTo(PEWS_CAMERA.moveTo);
    player.camera.lookAt(PEWS_CAMERA.lookAt);
    try {
        await dialogue([player, congregation], [congregation => [Mood.asleep, `Zzzzzzzzz`]], { held: true });
        await player.delayManager.scriptDelay(ASLEEP_TICKS - 1);
        await dialogue([player], [player => [Mood.neutral, `Yes, well, it certainly seems like you have a captive audience!`]], {
            held: true,
        });
        void sayOverhead(player, CAPTIVE_AUDIENCE);
        await player.delayManager.scriptDelay(CAPTIVE_TICKS - 1);
        return true;
    } catch {
        return false;
    } finally {
        player.camera.reset();
    }
};

const thePlan = (player: Player): DialogueTree => [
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

const sermon = async (player: Player, npc: Npc): Promise<void> => {
    const lawrence = { npc, key: 'lawrence' };
    if ((await dialogue([player, lawrence], interrupting)) && (await lookAtTheCongregation(player))) {
        await dialogue([player, lawrence], thePlan(player));
    }
};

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
        void sermon(player, npc);
        return;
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
