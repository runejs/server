import { type NpcInteractionAction, PASS } from '@engine/action/pipe/npc-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isNpc } from '@engine/world/actor/util';
import { setAttackRule } from '@plugins/combat/core/attack-rules';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import { pick } from '@plugins/npcs/by-itself';
import { Mood } from '@plugins/quests/mesanim';
import { onObstacle } from '@plugins/skills/agility/obstacles';
import { MERCENARIES, himOrHer, isHere, nearest, setsMenOn, strands } from './guards';
import { METAL_KEY, Stage, carries, isDone, reaches, stageOf, stateOf, update } from './stages';
import { comesTo, talks } from './talk';

/**
 * The Mercenary Captain before the gate of the Desert Mining Camp: mercenary_captain.rs2, with the words both games have. Whoever strikes first has all
 * his men on them; who gets him to strike first has him alone.
 */
export const CAPTAIN = 'rs:mercenary_captain';
const NEAR = 15;

/** One who has been insulted to the quick fights for himself, and his men look on. */
const provoked = new WeakSet<Player>();
const fightsHimself = (player: Player): void => {
    const captain = nearest(player, [CAPTAIN], NEAR);
    if (captain) {
        provoked.add(player);
        turnOn(captain, player);
    }
};

const pause = (ticks: number): Promise<void> => activeWorld.ticks(ticks);
const KICK = 1;

/** The men's patience, four times over: a pretence, a kick, a last warning, the desert; and from there on the desert always (Old School). */
const hisMenDealWithYou = async (player: Player): Promise<void> => {
    const man = nearest(player, MERCENARIES, NEAR);
    if (!man || isDone(player)) {
        return;
    }
    const { timesPunished } = stateOf(player);
    update(player, { timesPunished: timesPunished + 1 });
    const men = [player, { npc: man, key: 'mercenary' }];
    if (timesPunished === 0) {
        await dialogue(men, [
            text => `A guard approaches you and pretends to start hitting you.`,
            mercenary => [Mood.neutral, `Take that you infidel!`],
            text => `The guard leans closer to you and says in a low voice.`,
            mercenary => [
                Mood.neutral,
                `We're sick of having to kill every lunatic that comes along and insults the captain, it makes such a mess. Thankfully, he's a bit decrepit so he doesn't notice so please, buzz off and don't come here again.`,
            ],
        ]);
    } else if (timesPunished === 1) {
        await dialogue(men, [
            text => `The guard approaches you again and gives you a sharp kick.`,
            execute(() => {
                dealDamage(player, { damage: KICK });
                player.forceChat('Ow!');
            }),
            mercenary => [Mood.neutral, `Take that you mad child of a dog!`],
        ]);
    } else if (timesPunished === 2) {
        player.sendMessage('A guard approaches you and looks very angry, he slaps you across the face.');
        await dialogue(men, [
            mercenary => [Mood.neutral, `Prepare to die effendi!`],
            text => `The guard leans close and whispers`,
            mercenary => [
                Mood.neutral,
                `Are you mad effendi? This is your last chance! Leave now and never come back or I'll introduce you to my friend.`,
            ],
            item => ['rs:bronze_scimitar', `The guard half draws his fearsome looking scimitar.`],
            mercenary => [Mood.happy, `And we'll be pleased to clean the mess up after you've been dispatched.`],
        ]);
    } else {
        await onObstacle(player, async () => {
            player.sendMessage('An angry guard approaches you and whips out his sword.');
            for (const line of [
                'Okay, that does it!',
                `You're in serious trouble now!`,
                'Okay men, we need to teach this person a thing or two',
                'about desert survival techniques.',
            ]) {
                await pause(3);
                man.say(line);
            }
            for (const line of [
                'The guards grab you and rough you up a bit.',
                `You're grabbed and manhandled onto a cart.`,
                `Sometime later you're dumped in the middle of the desert.`,
            ]) {
                await pause(3);
                player.sendMessage(line);
            }
            if (isHere(player)) {
                strands(player);
            }
        });
    }
};

const bhasimsInfo = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I've some information for you about Al Zaba Bhasim`],
    captain => [Mood.happy, `Oh yes and what might that be?`],
    player => [
        Mood.neutral,
        `Al Zaba Bhasim is a figment of your diseased imagination. Go look for him yourself and waste your own time if you think he still exists.`,
    ],
    captain => [
        Mood.angry,
        `Why, I've never been so insulted in all my days. Prepare to defend yourself wretch, I'll run you through myself!`,
    ],
    text => `The guards gather around to watch the fight.`,
    comesTo(player, () => fightsHimself(player)),
];
const realCaptain = (): DialogueTree => [
    player => [Mood.neutral, `Wow! A real captain!`],
    captain => [Mood.neutral, `Be off effendi, you are not wanted around here.`],
    options => [
        `That's rude, I ought to teach you some manners.`,
        [leadTo(rude)],
        `I'd love to work for a tough guy like you!`,
        [leadTo(tough)],
    ],
];
const tough = (): DialogueTree => [
    player => [Mood.neutral, `I'd love to work for a tough guy like you!`],
    captain => [Mood.neutral, `Hmmm, oh yes, what can you do?`],
    options => [`I can mine!`, [leadTo(canMine)], `Can't I do something for a strong Captain like you?`, [leadTo(strongCaptain)]],
];
const canMine = (): DialogueTree => [
    player => [Mood.neutral, `I can mine!`],
    captain => [
        Mood.happy,
        `Ha, ha, ha! You come to a mining camp and offer us your mining skills! Thanks effendi, but we have all the miners we'll ever need.`,
    ],
    captain => [Mood.angry, `Now be off with you, before we reduce you to a bloody mess on the sand.`],
    options => [
        `Can't I do something for a strong Captain like you?`,
        [leadTo(strongCaptain)],
        `You don't scare me!`,
        [leadTo(dontScareMe)],
    ],
];
const strongCaptain = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Can't I do something for a strong Captain like you?`],
    text => `The Captain ponders a moment and then looks at you critically.`,
    captain => [Mood.neutral, `You could bring me the head of Al Zaba Bhasim.`],
    captain => [
        Mood.neutral,
        `He is the leader of the notorius desert bandits, they plague us daily. You should find them west of here. You should have no problem in finishing them all of. Do this for me and maybe I will consider helping you.`,
    ],
    execute(() => update(player, { seeksBhasim: true })),
    options => [`Consider it done.`, [leadTo(considerItDone)], `Sorry Sir, I don't think I can do that.`, [leadTo(sorrySir)]],
];
const considerItDone = (): DialogueTree => [
    player => [Mood.neutral, `Consider it done.`],
    captain => [Mood.angry, `Good... run along then. You stand around flapping your tongue chatting like an insane camel.`],
];
const sorrySir = (): DialogueTree => [
    player => [Mood.sad, `Sorry Sir, I don't think I can do that.`],
    captain => [
        Mood.neutral,
        `Hmm, well yes, I did consider that you might not be right for the job. Be off with you then before I turn my men loose on you.`,
    ],
    options => [
        `It's a funny captain who can't fight his own battles!`,
        [leadTo(ownBattles)],
        `Okay, I'll be moving along then.`,
        [leadTo(movingAlong)],
    ],
];
const ownBattles = (player: Player): DialogueTree => [
    player => [Mood.quiz, `It's a funny captain who can't fight his own battles!`],
    text => `The men around you fall silent and the Captain silently fumes. All eyes turn to the Captain...`,
    captain => [Mood.angry, `Very well, if you're challenging me, let's get on with it!`],
    text => `The guards gather around to watch the fight.`,
    comesTo(player, () => fightsHimself(player)),
];
const movingAlong = (): DialogueTree => [
    player => [Mood.neutral, `Okay, I'll be moving along then.`],
    captain => [Mood.happy, `Effendi, I think you'll find that is the wisest decision you have made today.`],
];
const rude = (): DialogueTree => [
    player => [Mood.neutral, `That's rude, I ought to teach you some manners.`],
    captain => [Mood.neutral, `Oh yes! How might you do that? You seem little more than a gutter dweller. How could you teach me manners?`],
    options => [
        `With my right fist and a good deal of force.`,
        [leadTo(fist)],
        `Err, sorry, I thought I was talking to someone else.`,
        [leadTo(sorry)],
    ],
];
const fist = (player: Player): DialogueTree => [
    player => [Mood.neutral, `With my right fist and a good deal of force.`],
    captain => [
        Mood.happy,
        `Oh yes, ready your weapon then! I'm sure you won't mind if my men join in? Har, har, har! Guards, kill this gutter dwelling slime.`,
    ],
    comesTo(player, () => hisMenDealWithYou(player)),
];
const sorry = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Err, sorry, I thought I was talking to someone else.`],
    captain => [
        Mood.neutral,
        `Well, Effendi, you do need to be careful of what you say to people. Or they may take it the wrong way. Thankfully, I'm very understanding. I'll just let my guards deal with you.`,
    ],
    captain => [Mood.neutral, `Guards, teach this desert weed some manners.`],
    comesTo(player, () => hisMenDealWithYou(player)),
];
const youThere = (): DialogueTree => [
    player => [Mood.neutral, `You there!`],
    captain => [
        Mood.neutral,
        `How dare you talk to me like that! Explain your business quickly... or my guards will slay you where you stand.`,
    ],
    text => `Some guards close in around you.`,
    options => [`I'm lost, can you help me?`, [leadTo(lost)], `What are you guarding?`, [leadTo(guarding)]],
];
const heyUgly = (player: Player): DialogueTree => [
    player => [Mood.happy, `Hey ugly!`],
    captain => [Mood.angry, `I will not tolerate such insults.. Guards, kill ${himOrHer(player)}!`],
    text => `The captain marches away in disgust leaving his guards to tackle you.`,
    comesTo(player, () => hisMenDealWithYou(player)),
];
const lost = (): DialogueTree => [
    player => [Mood.neutral, `I'm lost, can you help me?`],
    text => `The captain smiles broadly and with a sickening voice says...`,
    captain => [Mood.neutral, `We are not a charity effendi, Be off with you before I have your head removed from your body.`],
    options => [`What are you guarding?`, [leadTo(guarding)], `You don't scare me!`, [leadTo(dontScareMe)]],
];
const guarding = (): DialogueTree => [
    player => [Mood.neutral, `What are you guarding?`],
    captain => [Mood.happy, `Effendi...`],
    captain => [Mood.happy, `For just one second, imagine that it's none of your business!`],
    captain => [Mood.angry, `Also imagine having your limbs pulled from your body one at a time.`],
    captain => [Mood.quiz, `Now, what was the question again?`],
    options => [
        `Do you have sand in your ears, I said, 'What are you guarding?'`,
        [leadTo(sandInYourEars)],
        `You don't scare me!`,
        [leadTo(dontScareMe)],
    ],
];
const dontScareMe = (player: Player): DialogueTree => [
    player => [Mood.neutral, `You don't scare me!`],
    captain => [Mood.neutral, `Well, perhaps I can try a little harder. Guards, kill this infidel.`],
    comesTo(player, () => hisMenDealWithYou(player)),
];
const sandInYourEars = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Do you have sand in your ears, I said, 'What are you guarding?'`],
    captain => [
        Mood.angry,
        `Why... you ignorant, rude and eternally damned infidel, <col=000080>-- The Captain is very angry at what you just said. --</col> Guards, kill this infidel!`,
    ],
    comesTo(player, () => hisMenDealWithYou(player)),
];

const approaches = (player: Player): DialogueTree => [
    text => `You approach the Mercenary Captain.`,
    execute(() => reaches(player, Stage.approachedCaptain)),
    options => [
        `Wow! A real captain!`,
        [leadTo(realCaptain)],
        `You there!`,
        [leadTo(youThere)],
        `Hey ugly!`,
        [leadTo(heyUgly)],
        ...(stateOf(player).knowsOfBhasim ? [`I've some information for you about Al Zaba Bhasim`, [leadTo(bhasimsInfo)]] : []),
    ],
];

/** Before Irena has asked, and again once he has been beaten, unless one stands there without his key. */
const hasHadEnough = (player: Player): boolean => {
    const stage = stageOf(player);
    return stage < Stage.started || (stage >= Stage.killedCaptain && carries(player, METAL_KEY)) || isDone(player);
};
export const talkToCaptain = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await talks(
        [player, { npc, key: 'captain' }],
        hasHadEnough(player) ? [captain => [Mood.angry, `Move along now... we've had enough of your sort!`]] : approaches(player),
    );
};

export const captainFalls = (killer: Player): void => {
    provoked.delete(killer);
    reaches(killer, Stage.killedCaptain);
};

const SHOUTS = [
    'Destroy this low life desert rat guards!',
    'Guards! Attack that Desert Jackal!',
    'Kill that intruder guards!',
    'Men! Kill this filthy vermin.',
    'Kill this madman guards!',
];
const asksFirst = (player: Player): Promise<boolean> =>
    talks(
        [player],
        [
            text => `This mercenary Captain looks very fierce. Are you sure you want to attack him?`,
            options => [
                `Yes, I can take him on!`,
                [
                    comesTo(player, async () => {
                        nearest(player, [CAPTAIN], NEAR)?.say(pick(SHOUTS));
                        await setsMenOn(player);
                    }),
                ],
                `Er, no thanks, I've had second thoughts about it.`,
                [text => `You decide not to fight the Mercenary Captain.`],
            ],
        ],
    );
/** Struck first, he leaves it to his men: only one he has come for himself may strike him, and anybody after the quest. */
const mayStrike = (player: Player, captain: Npc): boolean =>
    isDone(player) || provoked.has(player) || combatStateOf(captain).target === player;
export const attacksCaptain = ({ player, npc }: NpcInteractionAction): Promise<boolean> | typeof PASS =>
    mayStrike(player, npc) ? PASS : asksFirst(player);
/** By a spell or an arrow neither, though nobody asks them then. */
setAttackRule('the-tourist-trap-captain', (player, target) =>
    isNpc(target) && target.key === CAPTAIN && !mayStrike(player, target) ? '' : undefined,
);
