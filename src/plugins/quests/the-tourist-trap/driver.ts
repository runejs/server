import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, takeExactly } from '@plugins/travel/fare';
import { GUARDS, locksUp, nearest, shouts } from './guards';
import { COINS, Stage, holdsAna, losesAna, stageOf, stateOf, update } from './stages';
import { comesTo, talks } from './talk';

/**
 * The driver of the wagon by the camp's middle, who takes a joke, or a hundred coins, and a fright: mine_cart_driver.rs2.
 */
export const DRIVER = 'rs:mine_cart_driver';
const NEAR = 10;
const PRICE = 100;
const GUARD_WITHIN = 4;

/** One time in two somebody hears him (Lost City). */
const callsGuards = async (player: Player): Promise<void> => {
    const guard = nearest(player, GUARDS, GUARD_WITHIN);
    if (guard && randomBetween(1, 2) === 1) {
        player.sendMessage('Some guards notice you and come over.');
        shouts(guard, player, `Hey, what are you doin'!`);
        await locksUp(player, guard);
        return;
    }
    player.sendMessage('You quickly slope away and hide from the guards.');
};

const saysHello = (): DialogueTree => [
    player => [Mood.neutral, `Hello!`],
    driver => [Mood.neutral, `Can't you see I'm busy? Now get out of here!`],
    options => [`Oh, okay, sorry.`, [leadTo(okaySorry)], `Nice cart.`, [leadTo(niceCart)], `Pssst...`, [leadTo(pssst)]],
];
const niceCart = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Nice cart.`],
    text => `The cart driver looks around at you and tries to weigh you up.`,
    driver => [Mood.quiz, `Hmmm.`],
    text => `He tuts to himself and starts checking the wheels.`,
    execute(() => {
        nearest(player, [DRIVER], NEAR)?.say('Tut !');
        player.sendMessage('The cart driver chuckles to himself.');
    }),
    options => [
        `I wonder if you could help me?`,
        [leadTo(couldYouHelp)],
        `One wagon wheel says to the other, 'I'll see you around'.`,
        [leadTo(wagonWheel)],
        `Can I help you at all?`,
        [leadTo(canIHelp)],
    ],
];
const wagonWheel = (): DialogueTree => [
    player => [Mood.happy, `One wagon wheel says to the other, 'I'll see you around'.`],
    driver => [Mood.happy, `<col=000080>-- The cart driver smirks a little. --</col>`],
    text => `He starts checking the steering on the cart.`,
    options => [`'One good turn deserves another'`, [leadTo(goodTurn)], `Can you get me the heck out of here please?`, [leadTo(getMeOut)]],
];
const goodTurn = (): DialogueTree => [
    player => [Mood.neutral, `'One good turn deserves another.'`],
    text => `The cart driver smiles a bit and then turns to you.`,
    driver => [Mood.happy, `Are you trying to get me fired?`],
    options => [`No`, [leadTo(saysNo)], `Yes`, [leadTo(saysYes)], `Fired... no, shot perhaps!`, [leadTo(shotPerhaps)]],
];
const shotPerhaps = (): DialogueTree => [
    player => [Mood.neutral, `Fired... no, shot perhaps!`],
    driver => [
        Mood.happy,
        `Ha ha ha! You're funny! <col=000080>-- The cart driver checks that guards aren't watching. --</col> What're you in fer?`,
    ],
    options => [
        `Oh, I'm not supposed to be here at all actually.`,
        [leadTo(notSupposedToBe)],
        `I'm in for murder, so you'd better get me out of here!`,
        [leadTo(inForMurder)],
        `In for a penny in for a pound.`,
        [leadTo(inForAPenny)],
    ],
];
const inForAPenny = (): DialogueTree => [
    player => [Mood.happy, `In for a penny in for a pound.`],
    text => `The cart driver laughs at your pun...`,
    driver => [Mood.happy, `Ha ha ha, oh stop it!`],
    text => `The cart driver seems much happier now.`,
    driver => [Mood.happy, `What can I do for you anyway?`],
    options => [
        `Can you smuggle me out on your cart?`,
        [leadTo(smuggleMe)],
        `Can you smuggle my friend Ana out on your cart?`,
        [leadTo(smuggleAna)],
        `Well, you see, it's like this...`,
        [leadTo(itsLikeThis)],
    ],
];
const notSupposedToBe = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Oh, I'm not supposed to be here at all actually.`],
    driver => [
        Mood.happy,
        `Hmmm, interesting... let me guess. You're completely innocent... like all the other inmates in here. Ha ha ha!`,
    ],
    execute(() => player.sendMessage('The Cart driver goes back to his work.')),
];
const inForMurder = (player: Player): DialogueTree => [
    player => [Mood.shifty, `I'm in for murder, so you'd better get me out of here!`],
    driver => [Mood.confused, `Hmm, well, I wonder what the guards are gonna say about that! Guards! Guards!`],
    comesTo(player, () => callsGuards(player)),
];
const smuggleMe = (): DialogueTree => [
    player => [Mood.neutral, `Can you smuggle me out on your cart?`],
    text => `The cart driver points at a nearby guard.`,
    driver => [Mood.happy, `Ask that man over there if it's okay and I'll consider it! Ha ha ha!`],
    text => `The cart driver goes back to his work, laughing to himself.`,
];
const smuggleAna = (): DialogueTree => [
    player => [Mood.neutral, `Can you smuggle my friend out on your cart?`],
    driver => [Mood.happy, `As long as your friend is a barrel full of rocks. I don't think it would be a problem at all! Ha ha ha!`],
];
const itsLikeThis = (): DialogueTree => [
    player => [Mood.shifty, `Well, you see, it's like this...`],
    driver => [Mood.confused, `Yeah!`],
    options => [
        `Prison riot in ten minutes, get your cart out of here!`,
        [leadTo(prisonRiot)],
        `There's ten gold in it for you if you leave now - no questions asked.`,
        [leadTo(tenGold)],
    ],
];
const tenGold = (): DialogueTree => [
    player => [Mood.shifty, `There's ten gold in it for you if you leave now no questions asked.`],
    driver => [
        Mood.happy,
        `If you're going to bribe me, at least make it worth my while. Now, let's say 100 Gold pieces should we? Ha ha ha!`,
    ],
    options => [`A hundred it is!`, [leadTo(aHundred)], `Forget it!`, [leadTo(forgetIt)]],
];
const aHundred = (player: Player): DialogueTree => [
    player => [Mood.neutral, `A hundred it is!`],
    driver => [Mood.happy, `Great!`],
    ...(coinsHeld(player) < PRICE
        ? [
              driver => [Mood.angry, `You little cheat, trying to trick me! I'll show you! Guards! Guards!`],
              execute(() => player.sendMessage('You quickly slope away and hide from the guards.')),
          ]
        : [
              execute(() => {
                  takeExactly(player, [COINS, PRICE]);
                  update(player, { driverWaits: true });
              }),
              driver => [Mood.happy, `Okay, get in the back of the cart then!`],
          ]),
];
const prisonRiot = (): DialogueTree => [
    player => [Mood.neutral, `Prison riot in ten minutes, get your cart out of here!`],
    text => `The cart driver seems visibly shaken...`,
    driver => [Mood.shock, `Oh, right..yes... yess, okay...`],
    text => `The cart driver quickly starts preparing the cart.`,
    options => [`Good luck!`, [leadTo(wishesLuck)], `You can't leave me here, I'll get killed!`, [leadTo(cantLeaveMe)]],
];
const cantLeaveMe = (player: Player): DialogueTree => [
    player => [Mood.neutral, `You can't leave me here, I'll get killed!`],
    execute(() => update(player, { driverWaits: true })),
    driver => [Mood.confused, `Oh, right... Okay, you'd better jump in the cart then! Quickly!`],
];
const forgetIt = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Forget it!`],
    driver => [Mood.angry, `Okay, fair enough! But don't bother me anymore.`],
    execute(() => player.sendMessage('The cart driver goes back to his work.')),
];
const wishesLuck = (player: Player): DialogueTree => [
    player => [Mood.confused, `Good luck!`],
    driver => [Mood.confused, `Yeah, you too!`],
    text =>
        `The cart sets off at a hectic pace. The guards at the gate get suspiscious and search the cart. They find Ana in the Barrel and take her back into the mine.`,
    comesTo(player, async () => {
        losesAna(player);
        await locksUp(player);
    }),
];
const saysNo = (player: Player): DialogueTree => [
    player => [Mood.neutral, `No`],
    driver => [Mood.angry, `It certainly sounds like it, now leave me alone. If you bug me again, I'm gonna call the guards.`],
    execute(() => player.sendMessage('The cart driver goes back to his work.')),
];
const saysYes = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Yes`],
    driver => [Mood.quiz, `And why would you want to do a crazy thing like that for? I ought to teach you a lesson! Guards! Guards!`],
    comesTo(player, () => callsGuards(player)),
];
const pssst = (): DialogueTree => [
    player => [Mood.neutral, `Pssst...`],
    text => `The cart driver completely ignores you.`,
    options => [`Psssst...`, [leadTo(pssst2)], `Psssssst...`, [leadTo(pssst3)], `Pssssssssttt!!!`, [leadTo(pssst4)]],
];
const pssst2 = (): DialogueTree => [
    player => [Mood.neutral, `Psssst...`],
    text => `The driver completely ignores you.`,
    options => [`Psssssst...`, [leadTo(pssst3)], `Pssst...`, [leadTo(pssst)], `Pssssssssttt!!!`, [leadTo(pssst4)]],
];
const pssst3 = (): DialogueTree => [
    player => [Mood.neutral, `Psssssst...`],
    text => `The driver completely ignores you.`,
    options => [`Psssst...`, [leadTo(pssst2)], `Pssst...`, [leadTo(pssst)], `Pssssssssttt!!!`, [leadTo(pssst4)]],
];
const pssst4 = (): DialogueTree => [
    player => [Mood.neutral, `Pssssssssttt!!!`],
    text => `The cart driver turns around quickly to face you.`,
    driver => [Mood.angry, `What! Can't you see I'm busy?`],
    options => [
        `Oh, okay, sorry.`,
        [leadTo(okaySorry)],
        `Shhshhh!`,
        [leadTo(shhh)],
        `I wonder if you could help me?`,
        [leadTo(couldYouHelp)],
    ],
];
const okaySorry = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Oh, okay, sorry.`],
    driver => [Mood.angry, `Look just leave me alone!`],
    execute(() => player.sendMessage('The cart driver goes back to his work.')),
];
const shhh = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Shhshhh!`],
    driver => [Mood.neutral, `Shush yourself!`],
    execute(() => player.sendMessage('The cart driver goes back to his work.')),
];
const couldYouHelp = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I wonder if you could help me?`],
    driver => [Mood.neutral, `Sorry friend, I'm busy, go bug the guards, I'm sure they'll give ya the time of day.`],
    execute(() => nearest(player, [DRIVER], NEAR)?.say('He, he, he, ha!')),
    options => [`Can I help you at all?`, [leadTo(canIHelp)], `Can you get me the heck out of here please?`, [leadTo(getMeOut)]],
];
const canIHelp = (): DialogueTree => [
    player => [Mood.neutral, `Can I help you at all?`],
    driver => [Mood.angry, `I'm quite capable thanks... Now get lost before I call the guards.`],
    options => [
        `Can you get me the heck out of here please?`,
        [leadTo(getMeOut)],
        `I could help, I know a lot about carts.`,
        [leadTo(knowsCarts)],
    ],
];
const knowsCarts = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I could help, I know a lot about carts.`],
    driver => [Mood.neutral, `Are you saying I don't know anything about carts?`],
    driver => [
        Mood.angry,
        `Why you cheeky little....\n<col=000080>-- The cart driver seems mortally offended --</col>\n<col=000080>-- his temper explodes as he calls the guards.--</col>\nGuards! Guards!`,
    ],
    comesTo(player, () => callsGuards(player)),
];
const getMeOut = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Can you get me the heck out of here please?`],
    driver => [Mood.angry, `No way, and if you bug me again, I'm gonna call the guards.`],
    execute(() => player.sendMessage('The cart driver goes back to his work.')),
];

export const talkToDriver = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    const driver = { npc, key: 'driver' };
    const { ana, driverWaits, isOut } = stateOf(player);
    if (ana === 'wagon' && !driverWaits) {
        await talks(
            [player, driver],
            [
                text => `The cart driver seems to be festidiously cleaning his cart. It doesn't look as if he wants to be disturbed.`,
                options => [`Hello!`, [leadTo(saysHello)], `Nice cart.`, [leadTo(niceCart)], `Pssst...`, [leadTo(pssst)]],
            ],
        );
    } else if (ana === 'wagon') {
        await dialogue([player, driver], [driver => [Mood.neutral, `Hurry up, get in the cart or I'll go without you!`]]);
    } else if (holdsAna(player)) {
        await dialogue(
            [player, driver],
            [
                driver => [
                    Mood.quiz,
                    `What're you doing carrying that big barrel around? Put it in the back of the cart like all the others!`,
                ],
            ],
        );
    } else if (stageOf(player) === Stage.escaped && !isOut) {
        await dialogue(
            [player],
            [player => [Mood.neutral, `I should find Ana before attempting to escape again. She must have been caught by the guards.`]],
        );
    } else {
        await dialogue([player, driver], [driver => [Mood.angry, `Don't trouble me, can't you see I'm busy?`]]);
    }
};
