import { type DialogueTree, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { Stage, goesFrom } from './stages';
import { BOW } from './words';

/** Rantz to somebody who has not begun: rantz.rs2, whose words are RuneScape's of today too. */
const STABBERS = `What are 'stabbers'?`;
const CHOMPY = `What's a 'chompy'?`;
const WILL_MAKE = `Ok, I'll make you some 'stabbers'.`;
const HOW = `How do I make the 'stabbers'?`;
const YOUR_OWN = `Er, make you're own 'stabbers'!`;

const makeYourOwn: DialogueTree = [
    player => [Mood.neutral, YOUR_OWN],
    rantz => [Mood.angry, `When I make 'stabbers', I pretend you chompy and practice on you!`],
];
const willMake = (player: Player): DialogueTree => [
    player => [Mood.neutral, `OK, I'll make you some 'stabbers'.`],
    rantz => [Mood.neutral, `Good you creature, you need sticksies from achey tree and stabbies from dog bones.`],
    execute(() => goesFrom(player, Stage.notStarted, Stage.started)),
];
const stabbers: DialogueTree = [
    player => [Mood.neutral, `What are stabbers?`],
    rantz => [
        Mood.neutral,
        `For da stabbie chucker, I's wanna hunt da chompy! Creature knows what Rantz wants... ...flyin' to stabbie da chompy!`,
    ],
    item => [BOW, `The ogre shows you a huge but crude bow and then starts to nod energetically in an effort to help you understand.`],
    player => [Mood.neutral, `I think I understand. You want me to make some arrows for you?`],
    rantz => [Mood.neutral, `Yeah, is what Rantz sayed, make da stabbers for da stabby chucker!`],
    options => [HOW, [leadTo(() => how)], CHOMPY, [leadTo(() => chompy)], WILL_MAKE, [leadTo(willMake)], YOUR_OWN, makeYourOwn],
];
const chompy: DialogueTree = [
    player => [Mood.neutral, CHOMPY],
    rantz => [
        Mood.neutral,
        `Da chompy is der bestest yummies for Rantz, Fycie and Bugs! We's looking for da yummies all da time. Da chompy is a big flapper, Rantz want's stabbers to sneaky, sneaky, stick da chompy.`,
    ],
    player => [Mood.quiz, `Ah, so 'da chompy' is some kind of bird?`],
    rantz => [
        Mood.neutral,
        `Yeah, is what Rantz sayed, Da chompy is da big flapper and is bestest yummies. But Rantz needs stabbers to stick da chompy... Will creatures make dem stabbers for us?`,
    ],
    options => [STABBERS, [leadTo(() => stabbers)], CHOMPY, [leadTo(() => chompy)], WILL_MAKE, [leadTo(willMake)], YOUR_OWN, makeYourOwn],
];
const how: DialogueTree = [
    player => [Mood.neutral, HOW],
    rantz => [
        Mood.neutral,
        `Ahhh, da creature wants to know Rantz secret for stabbers? Rantz not say till da creature says will make da stabbers for us else you Creature steals da chompy from us!`,
    ],
    options => [CHOMPY, [leadTo(() => chompy)], `OK, I'll make you some 'stabbers'.`, [leadTo(willMake)], YOUR_OWN, makeYourOwn],
];

export const NOT_BEGUN: DialogueTree = [
    rantz => [Mood.neutral, `Hey you creature! Make me some stabbers! I wanna hunt da chompy?`],
    options => [STABBERS, [leadTo(() => stabbers)], CHOMPY, [leadTo(() => chompy)], WILL_MAKE, [leadTo(willMake)], YOUR_OWN, makeYourOwn],
];
