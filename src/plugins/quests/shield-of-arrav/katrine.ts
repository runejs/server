import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type GoTo, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { takeExactly } from '@plugins/travel/fare';
import { BlackArm, PHOENIX_CROSSBOW, carried, gangsOf, isPhoenix, setBlackArm } from './stages';

/**
 * Katrine, who leads the Black Arm Gang from its house off Varrock's south-west alley: 377's katrine.rs2. She wants
 * two Phoenix crossbows of a player the tramp sent, and lets them into the gang for them; a Phoenix she spits at. Her
 * lines for Heroes' Quest, which is not built, are left out.
 */
// Her first boxes, up to "I'd rather not reveal my sources.", are OSRS recording 1705's, ticks 3080 to 3088, word for word.
// UNVERIFIED (CQ-34): the rest: Lost City 377's shorter lines. A video of 19 November 2007 (iWb7Oj_H8bs, 4:13 to 4:38) has
// most of them, but a longer plan for the crossbows, and OSRS has rewritten them again. With both the curator hands out
// half certificates, which the 435 cache does not have: the quest was changed after it. A video of 2006 would settle it.

/** Katrine's price for joining. */
export const CROSSBOWS_WANTED = 2;

type Label = 'standard' | 'member' | 'hint' | 'doorOut';

const parts = (player: Player) => ({
    standard: (goTo: GoTo<Label>): DialogueTree => {
        const heardOf: [string, DialogueTree] = [
            `I've heard you're the Black Arm Gang.`,
            [
                player => [Mood.quiz, `I've heard you're the Black Arm Gang.`],
                katrine => [Mood.angry, `Who told you that?`],
                options => [
                    `I'd rather not reveal my sources.`,
                    [
                        player => [Mood.neutral, `I'd rather not reveal my sources.`],
                        katrine => [Mood.neutral, `Yes, I can understand that. So what do you want with us?`],
                    ],
                    `It was the tramp outside.`,
                    [
                        player => [Mood.neutral, `It was the tramp outside.`],
                        katrine => [
                            Mood.neutral,
                            `Is that guy still out there? He's getting to be a nuisance. Remind me to send someone to kill him.`,
                        ],
                        katrine => [Mood.neutral, `So now you've found us, what do you want?`],
                    ],
                    `Everyone knows - it's no great secret.`,
                    [
                        player => [Mood.neutral, `Everyone knows. It's no great secret.`],
                        katrine => [Mood.shock, `I thought we were safe back here!`],
                        player => [Mood.neutral, `Oh no, not at all... It's so obvious! Even the town guard have caught on...`],
                        katrine => [Mood.neutral, `Wow! We MUST be obvious! I guess they'll be expecting bribes again soon in that case.`],
                        katrine => [Mood.neutral, `Thanks for the information.`],
                        katrine => [Mood.quiz, `Is there anything else you want to tell me?`],
                    ],
                ],
                options => [
                    `I want to become a member of your gang.`,
                    [goTo('member')],
                    `I want some hints for becoming a thief.`,
                    [goTo('hint')],
                    `I'm looking for the door out of here.`,
                    [goTo('doorOut')],
                ],
            ],
        ];
        return [
            player => [Mood.quiz, `What is this place?`],
            katrine => [Mood.neutral, `It's a private business. Can I help you at all?`],
            options => [
                ...(gangsOf(player).blackArm === BlackArm.started ? heardOf : []),
                `What sort of business?`,
                [
                    player => [Mood.quiz, `What sort of business?`],
                    katrine => [Mood.neutral, `A small, family business. We give financial advice to other companies.`],
                ],
                `I'm looking for fame and riches.`,
                [
                    player => [Mood.neutral, `I'm looking for fame and riches.`],
                    katrine => [Mood.shock, `And you expect to find it up the back streets of Varrock?`],
                ],
            ],
        ];
    },
    member: (): DialogueTree => [
        player => [Mood.neutral, `I want to become a member of your gang.`],
        katrine => [Mood.neutral, `How unusual.`],
        katrine => [
            Mood.neutral,
            `Normally we recruit for our gang by watching local thugs and thieves in action. People don't normally waltz in here saying 'hello, can I play'.`,
        ],
        katrine => [Mood.neutral, `How can I be sure you can be trusted?`],
        options => [
            `Well, you can give me a try can't you?`,
            [player => [Mood.neutral, `Well, you can give me a try can't you?`], katrine => [Mood.neutral, `I'm not so sure.`]],
            `Well, people tell me I have an honest face.`,
            [
                player => [Mood.happy, `Well, people tell me I have an honest face!`],
                katrine => [
                    Mood.neutral,
                    `... How unusual. Someone honest wanting to join a gang of thieves. Excuse me if I remain unconvinced.`,
                ],
            ],
        ],
        katrine => [Mood.neutral, `Thinking about it... I may have a solution actually.`],
        katrine => [Mood.neutral, `Our rival gang - the Phoenix Gang - has a weapons stash a little east of here.`],
        katrine => [
            Mood.neutral,
            `We're fresh out of crossbows, so if you could steal a couple of crossbows for us it would be very much appreciated.`,
        ],
        katrine => [Mood.neutral, `Then I'll be happy to call you a Black Arm.`],
        options => [
            `Ok, no problem.`,
            [
                player => [Mood.happy, `Ok, no problem.`],
                execute(() => setBlackArm(player, BlackArm.spokenKatrine)),
                katrine => [Mood.neutral, `Great! You'll find the Phoenix gang's weapon stash just next to a temple, due east of here.`],
            ],
            `Sounds a little tricky. Got anything easier?`,
            [
                player => [Mood.confused, `Sounds a little tricky...`],
                player => [Mood.quiz, `Got anything easier?`],
                katrine => [Mood.angry, `If you're not up to a little bit of danger I don't think you've got anything to offer our gang.`],
            ],
        ],
    ],
    hint: (): DialogueTree => [
        player => [Mood.neutral, `I want some hints for becoming a thief.`],
        katrine => [Mood.neutral, `Well, I'm sorry luv, I'm not giving away any of my secrets.`],
        katrine => [Mood.neutral, `Not to people who ain't Black Arm members anyway.`],
    ],
    doorOut: (): DialogueTree => [
        player => [Mood.neutral, `I'm looking for the door out of here.`],
        text => `Katrine groans.`,
        katrine => [Mood.confused, `Try... the one you just came in?`],
    ],
});

/** "Have you got those crossbows for me yet?" */
export const crossbowsYet = (player: Player): DialogueTree => {
    const crossbows = carried(player, PHOENIX_CROSSBOW);
    if (crossbows >= CROSSBOWS_WANTED) {
        return [
            katrine => [Mood.quiz, `Have you got those crossbows for me yet?`],
            player => [Mood.happy, `Yes, I have.`],
            text => `You give the crossbows to Katrine.`,
            execute(() => {
                takeExactly(player, [PHOENIX_CROSSBOW, CROSSBOWS_WANTED]);
                setBlackArm(player, BlackArm.joined);
            }),
            katrine => [Mood.neutral, `Ok. You can join our gang now. Feel free to enter any of the rooms of the ganghouse.`],
        ];
    }
    if (crossbows === 1) {
        return [
            katrine => [Mood.quiz, `Have you got those crossbows for me yet?`],
            player => [Mood.neutral, `I have one...`],
            katrine => [Mood.neutral, `I need two. Come back when you have them.`],
        ];
    }
    return [
        katrine => [Mood.quiz, `Have you got those crossbows for me yet?`],
        player => [Mood.sad, `No, I haven't found them yet.`],
        katrine => [
            Mood.neutral,
            `I need two crossbows stolen from the Phoenix Gang weapons stash, which if you head east for a bit, is a building on the south side of the road.`,
        ],
        katrine => [Mood.neutral, `Come back when you got 'em.`],
    ];
};

const blackArmMember: DialogueTree = [
    player => [Mood.neutral, `Hey.`],
    katrine => [Mood.neutral, `Hey.`],
    options => [
        `Who are all those people in there?`,
        [
            player => [Mood.quiz, `Who are all those people in there?`],
            katrine => [Mood.neutral, `They're just various rogues and thieves.`],
            player => [Mood.quiz, `They don't say a lot...`],
            katrine => [Mood.neutral, `Nope.`],
        ],
        `Teach me to be a top class criminal.`,
        [player => [Mood.neutral, `Teach me to be a top class criminal.`], katrine => [Mood.neutral, `Teach yourself.`]],
    ],
];

export const talkToKatrine: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'katrine' }];
    if (isPhoenix(player)) {
        await dialogue(participants, [
            katrine => [Mood.angry, `You've got some guts coming here, Phoenix ${player.appearance.gender === 0 ? 'guy' : 'gal'}!`],
            text => `Katrine spits.`,
            katrine => [Mood.angry, `Now get lost!`],
        ]);
        return;
    }
    const { blackArm } = gangsOf(player);
    if (blackArm === BlackArm.spokenKatrine) {
        await dialogue(participants, crossbowsYet(player));
    } else if (blackArm >= BlackArm.joined) {
        await dialogue(participants, blackArmMember);
    } else {
        await converse(participants, parts(player), 'standard');
    }
};
