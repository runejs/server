import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { turnOn } from '@plugins/combat/core/turn-on';
import { type GoTo, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import { JAIL_GUARD, KEY_PRINT, ROPE, SOFT_CLAY, Stage, carries, nearestNpc, setStage, stageOf } from './stages';

/**
 * Lady Keli, outside her jail near Draynor: 2004scape's lady_keli.rs2 and quest_prince.rs2. She boasts of her
 * prisoner and shows off the key, which takes a print in soft clay; the rope ties her up and puts her in a cupboard
 * until she comes back as an NPC does after dying; once tricked, she calls her guards on the player.
 */

/** How near a jail guard must be to answer Keli's call (2004scape's npc_find distance). */
const GUARD_CALL_DISTANCE = 7;

type Label =
    | 'start'
    | 'famous'
    | 'katrine'
    | 'kill'
    | 'never'
    | 'bell'
    | 'notDisturb'
    | 'hoodlums'
    | 'stillKatrine'
    | 'trained'
    | 'plan'
    | 'skillful'
    | 'pay'
    | 'out'
    | 'secrets'
    | 'keyPlease'
    | 'touchKey';

const katrineAnswer: DialogueTree = [
    keli => [
        Mood.angry,
        `Well you can think that all you like. I know those blackarm cowards dare not leave the city. Out here, I am the toughest. You can tell them that! Now get out of my sight, before I call my guards.`,
    ],
];

const parts = (player: Player) => ({
    start: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.happy, `Are you the famous Lady Keli? Leader of the toughest gang of mercenary killers around?`],
        keli => [Mood.bored, `I am Keli, you have heard of me then?`],
        options => [
            `Heard of you? You are famous in RuneScape!`,
            [goTo('famous')],
            `I have heard a little, but I think Katrine is tougher.`,
            [goTo('katrine')],
            `I have heard rumours that you kill people.`,
            [goTo('kill')],
            `No I have never really heard of you.`,
            [goTo('never')],
        ],
    ],
    famous: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.happy, `The great Lady Keli, of course I have heard of you. You are famous in RuneScape!`],
        keli => [
            Mood.happy,
            `That's very kind of you to say. Reputations are\nnot easily earned. I have managed to succeed\nwhere many fail.`,
        ],
        options => [
            `I think Katrine is still tougher.`,
            [goTo('stillKatrine')],
            `What is your latest plan then?`,
            [goTo('plan')],
            `You must have trained a lot for this work.`,
            [goTo('trained')],
            `I should not disturb someone as tough as you.`,
            [goTo('notDisturb')],
        ],
    ],
    kill: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `I have heard rumours that you kill people.`],
        keli => [Mood.neutral, `There's always someone ready to spread rumours. I hear all sort of ridiculous things these days.`],
        options => [
            `I think Katrine is still tougher.`,
            [goTo('stillKatrine')],
            `What is your latest plan then?`,
            [goTo('plan')],
            `You must have trained a lot for this work.`,
            [goTo('trained')],
            `I should not disturb someone as tough as you.`,
            [goTo('notDisturb')],
        ],
    ],
    trained: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.happy, `You must have trained a lot for this work.`],
        keli => [Mood.angry, `I have used a sword since I was a small girl. I stabbed three people before I was 6 years old.`],
        // The four and their order: aCLYSayRErw (29 November 2007), 3:51; Lost City 377 has three, without the one just asked.
        // UNVERIFIED (CQ-97): that asked again she says the same and offers them again: Old School's transcript. Nobody on film asks twice.
        options => [
            `What is your latest plan then?`,
            [goTo('plan')],
            `You must have trained a lot for this work.`,
            [goTo('trained')],
            `I think Katrine is still tougher.`,
            [goTo('stillKatrine')],
            `I should not disturb someone as tough as you.`,
            [goTo('notDisturb')],
        ],
    ],
    never: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `No I have never really heard of you.`],
        keli => [Mood.shock, `You must be new to this land then. EVERYONE knows of Lady Keli and her prowess with the sword.`],
        options => [
            `No, still doesn't ring a bell.`,
            [goTo('bell')],
            `Yes, of course I have heard of you.`,
            [goTo('famous')],
            `You must have trained a lot for this work.`,
            [goTo('trained')],
            `I should not disturb someone as tough as you.`,
            [goTo('notDisturb')],
        ],
    ],
    bell: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.confused, `No, still doesn't ring a bell.`],
        keli => [Mood.angry, `Well, you know of me now. I will wring your neck if you do not show respect.`],
        options => [
            `I do not show respect to killers and hoodlums.`,
            [goTo('hoodlums')],
            `You must have trained a lot for this work`,
            [goTo('trained')],
            `I should not disturb someone as tough as you, great lady`,
            [goTo('notDisturb')],
        ],
    ],
    notDisturb: (): DialogueTree => [
        player => [Mood.happy, `I should not disturb someone as tough as you, great lady.`],
        keli => [Mood.neutral, `I need to do a lot of work, goodbye. When you get a little tougher, maybe I will give you a job.`],
    ],
    hoodlums: (): DialogueTree => [
        player => [Mood.neutral, `I do not show respect to killers and hoodlums.`],
        keli => [
            Mood.angry,
            `You should, you really should. I am wealthy enough to place a bounty on your head. Or just remove your head myself. Now go, I am busy, too busy to fight a would-be hoodlum.`,
        ],
    ],
    katrine: (): DialogueTree => [player => [Mood.neutral, `I have heard a little, but I think Katrine is tougher.`], ...katrineAnswer],
    stillKatrine: (): DialogueTree => [player => [Mood.neutral, `I think Katrine is still tougher.`], ...katrineAnswer],
    plan: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `What is your latest plan then? Of course, you need\nnot go into specific details.`],
        keli => [Mood.neutral, `Well, I can tell you I have a valuable prisoner here\nin my cells.`],
        keli => [
            Mood.neutral,
            `I can expect a high reward to be paid very soon for this guy. I can't tell you who he is, but he is a lot colder now.`,
        ],
        options => [
            // UNVERIFIED (CQ-96): aCLYSayRErw (29 November 2007), 3:53; Lost City 377 has no comma, and no "please" below
            `Ah, I see. You must have been very skillful.`,
            [goTo('skillful')],
            `Thats great, are you sure they will pay?`,
            [goTo('pay')],
            `Can you be sure they will not try to get him out?`,
            [goTo('out')],
            `I should not disturb someone as tough as you.`,
            [goTo('notDisturb')],
        ],
    ],
    skillful: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `You must have been very skillful.`],
        // UNVERIFIED (CQ-101): gfWdQJH2Pmc (15 January 2008), 7:32; Lost City 377 has "Yes."
        keli => [Mood.neutral, `Yes, I did most of the work. We had to grab the Pr...`],
        keli => [Mood.neutral, `Er, we had to grab him without his ten bodyguards noticing. It was a stroke of genius.`],
        options => [
            `Are you sure they will pay?`,
            [goTo('pay')],
            `Can you be sure they will not try to get him out?`,
            [goTo('out')],
            `I should not disturb someone as tough as you.`,
            [goTo('notDisturb')],
        ],
    ],
    pay: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.quiz, `Are you sure they will pay?`],
        keli => [Mood.neutral, `They will pay, or we will cut his hair off and send it to them.`],
        player => [Mood.quiz, `How about trying something tougher? Maybe cut his finger off?`],
        keli => [Mood.neutral, `That's a good idea, I could use talented people like you. I may call on you if I need work doing.`],
        options => [
            `You must have been very skillful.`,
            [goTo('skillful')],
            `Can you be sure they will not try to get him out?`,
            [goTo('out')],
            `I should not disturb someone as tough as you.`,
            [goTo('notDisturb')],
        ],
    ],
    out: (goTo: GoTo<Label>): DialogueTree => [
        player => [Mood.neutral, `Can you be sure they will not try to get him out?`],
        keli => [
            Mood.neutral,
            `There is no way to release him. The only key to the door is on a chain around my neck and the locksmith who made the lock died suddenly when he had finished.`,
        ],
        keli => [Mood.neutral, `There is not another key like this in the world.`],
        options => [
            `Could I see the key please?`,
            [goTo('keyPlease')],
            `That is a good way to keep secrets.`,
            [goTo('secrets')],
            `I should not disturb someone as tough as you.`,
            [goTo('notDisturb')],
        ],
    ],
    secrets: (): DialogueTree => [
        player => [Mood.neutral, `That is a good way to keep secrets.`],
        keli => [Mood.neutral, `It is the best way I know. Dead men tell no tales.`],
        player => [Mood.neutral, `I am glad I know none of your secrets, Keli.`],
    ],
    keyPlease: (goTo: GoTo<Label>): DialogueTree => [
        player => [
            Mood.neutral,
            `Could I see the key please? Just for a moment. It would be something I can tell my grandchildren. When you are even more famous than you are now.`,
        ],
        keli => [Mood.happy, `As you put it that way I am sure you can see it. You cannot steal the key, it is on a Runite chain.`],
        text => `Keli shows you a small key on a strong looking chain.`,
        ...(stageOf(player) === Stage.spokenOsman && carries(player, SOFT_CLAY)
            ? [
                  options => [
                      // UNVERIFIED (CQ-96): aCLYSayRErw, 3:57, and gfWdQJH2Pmc (15 January 2008), 8:06
                      `Could I touch the key for a moment please?`,
                      [goTo('touchKey')],
                      `I should not disturb someone as tough as you.`,
                      [goTo('notDisturb')],
                  ],
              ]
            : [keli => [Mood.neutral, `There, run along now, I am very busy.`]]),
    ],
    touchKey: (): DialogueTree => [
        player => [Mood.happy, `Could I touch the key a moment please?`],
        keli => [Mood.neutral, `Only for a moment then.`],
        text => `You put a piece of your soft clay in your hand. As you touch the key, you take an imprint of it.`,
        execute(() => {
            if (takeItems(player, gameId(SOFT_CLAY), 1) === 1) {
                player.giveItem(KEY_PRINT);
            }
        }),
        player => [Mood.happy, `Thank you so much, you are too kind, o great Keli.`],
        keli => [Mood.neutral, `You are welcome, run along now, I am very busy.`],
    ],
});

/**
 * Keli, tricked, calls her guards: the nearest jail guard answers in the same breath (AYgahiNzRkw, 18 February 2007, 4:36.0 and
 * 4:39.2; Lost City 377 has him wait a p_delay(1)) and attacks the player.
 */
const callTheGuards = (player: Player, keli: Npc): void => {
    keli.say(`You tricked me, and tied me up, Guards kill this stranger!!`);
    const guard = nearestNpc(player, activeWorld.findNpcsByKey(JAIL_GUARD, player.instance.instanceId), GUARD_CALL_DISTANCE);
    if (guard) {
        guard.say(`Yes M'lady`);
        turnOn(guard, player);
    }
};

export const talkToKeli: npcInteractionActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (stage === 'complete' || stage >= Stage.tiedKeli) {
        callTheGuards(player, npc);
        return;
    }
    await converse([player, { npc, key: 'keli' }], parts(player), 'start');
};

/**
 * The rope used on Keli: once the guard is drunk she is overpowered, tied up and put in a cupboard, out of the world
 * until she comes back as she would after dying.
 */
export const ropeOnKeli: itemOnNpcActionHandler = async ({ player, npc }) => {
    const stage = stageOf(player);
    if (stage === Stage.notStarted) {
        player.sendMessage('Nothing interesting happens.');
        return;
    }
    if (stage === 'complete' || stage >= Stage.saved) {
        player.sendMessage('You have rescued the prince already, you cannot use the same plan again!');
        return;
    }
    if (stage < Stage.guardDrunk) {
        player.sendMessage('You cannot tie Keli up until you have all equipment and disabled the guard!');
        return;
    }
    await dialogue(
        [player],
        [
            text => `You overpower Keli, tie her up, and put her in a cupboard.`,
            execute(() => {
                if (npc.exists && takeItems(player, gameId(ROPE), 1) === 1) {
                    npc.kill(true);
                    setStage(player, Stage.tiedKeli);
                }
            }),
        ],
    );
};
