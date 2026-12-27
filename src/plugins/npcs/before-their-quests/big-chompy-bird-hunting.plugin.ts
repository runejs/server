import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * Rantz the ogre in the Feldip Hills, to somebody who has not begun Big Chompy Bird Hunting: Lost City 377's rantz.rs2. To make him his arrows is the
 * quest's to offer. The ogre's bow is shown as the script has it.
 */
const STABBERS = `What are 'stabbers'?`;
const CHOMPY = `What's a 'chompy'?`;
const HOW = `How do I make the 'stabbers'?`;
const YOUR_OWN = `Er, make you're own 'stabbers'!`;
const BOW = 'rs:ogre_bow';

const makeYourOwn: DialogueTree = [
    player => [Mood.neutral, YOUR_OWN],
    npc => [Mood.angry, `When I make 'stabbers', I pretend you chompy and practice on you!`],
];
const stabbers: DialogueTree = [
    player => [Mood.neutral, `What are stabbers?`],
    npc => [
        Mood.neutral,
        `For da stabbie chucker, I's wanna hunt da chompy! Creature knows what Rantz wants... ...flyin' to stabbie da chompy!`,
    ],
    item => [BOW, `The ogre shows you a huge but crude bow and then starts to nod energetically in an effort to help you understand.`],
    player => [Mood.neutral, `I think I understand. You want me to make some arrows for you?`],
    npc => [Mood.neutral, `Yeah, is what Rantz sayed, make da stabbers for da stabby chucker!`],
    options => [HOW, [leadTo(() => how)], CHOMPY, [leadTo(() => chompy)], YOUR_OWN, makeYourOwn],
];
const chompy: DialogueTree = [
    player => [Mood.neutral, CHOMPY],
    npc => [
        Mood.neutral,
        `Da chompy is der bestest yummies for Rantz, Fycie and Bugs! We's looking for da yummies all da time. Da chompy is a big flapper, Rantz want's stabbers to sneaky, sneaky, stick da chompy.`,
    ],
    player => [Mood.quiz, `Ah, so 'da chompy' is some kind of bird?`],
    npc => [
        Mood.neutral,
        `Yeah, is what Rantz sayed, Da chompy is da big flapper and is bestest yummies. But Rantz needs stabbers to stick da chompy... Will creatures make dem stabbers for us?`,
    ],
    options => [STABBERS, [leadTo(() => stabbers)], CHOMPY, [leadTo(() => chompy)], YOUR_OWN, makeYourOwn],
];
const how: DialogueTree = [
    player => [Mood.neutral, HOW],
    npc => [
        Mood.neutral,
        `Ahhh, da creature wants to know Rantz secret for stabbers? Rantz not say till da creature says will make da stabbers for us else you Creature steals da chompy from us!`,
    ],
    options => [CHOMPY, [leadTo(() => chompy)], YOUR_OWN, makeYourOwn],
];

export default {
    pluginId: 'rs:before_big_chompy_bird_hunting',
    hooks: [
        plainTalk('rs:rantz', [
            npc => [Mood.neutral, `Hey you creature! Make me some stabbers! I wanna hunt da chompy?`],
            options => [STABBERS, [leadTo(() => stabbers)], CHOMPY, [leadTo(() => chompy)], YOUR_OWN, makeYourOwn],
        ]),
    ],
} satisfies ContentPlugin;
