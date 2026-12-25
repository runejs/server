import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type Parts, converse } from '@plugins/quests/conversation';
import { Mood } from '@plugins/quests/mesanim';
import { ROVIN_KEY, carries, huntingKeys, owns, stageOf } from './stages';

/**
 * Captain Rovin at the top of the palace's guards' quarters. The rework made him argue before he gives up his key:
 * the OSRS wiki transcript's menus with 2009scape's lines (its CaptainRovinDialogue walks one path of them); the moods,
 * and the branches the rework left alone (the guard, the King, the ale), are 2004scape's captain_rovin.rs2. The
 * transcript's "Fortune-teller Aris" options are kept as it words them: no 2006 source has them.
 */
type Label = 'start' | 'important' | 'demon' | 'powerful' | 'whyGive' | 'reasons' | 'prysinSaid' | 'handOver';

const parts = (player: Player): Parts<Label> => ({
    start: goTo => [
        rovin => [Mood.angry, `What are you doing up here? Only the palace guards are allowed up here.`],
        options => [
            `I am one of the palace guards.`,
            [
                player => [Mood.neutral, `I am one of the palace guards.`],
                rovin => [Mood.angry, `No, you're not! I know all the palace guards.`],
                options => [
                    `I'm a new recruit.`,
                    [
                        player => [Mood.neutral, `I'm a new recruit.`],
                        rovin => [Mood.neutral, `I interview all the new recruits. I'd know if you were one of them.`],
                        player => [Mood.happy, `That blows that story out of the water then.`],
                        rovin => [Mood.angry, `Get out of my sight.`],
                    ],
                    `I've had extensive plastic surgery.`,
                    [
                        player => [Mood.neutral, `I've had extensive plastic surgery.`],
                        rovin => [
                            Mood.neutral,
                            `What sort of surgery is that? I've never heard of it. Besides, you look reasonably healthy.`,
                        ],
                        rovin => [Mood.angry, `Why is this relevant anyway? You still shouldn't be here.`],
                    ],
                ],
            ],
            `What about the King?`,
            [
                player => [Mood.neutral, `What about the King? Surely you'd let him up here.`],
                rovin => [
                    Mood.neutral,
                    `Well, yes, I suppose we'd let him up. He doesn't generally want to come up here, but if he did want to, he could.`,
                ],
                rovin => [Mood.angry, `Anyway, you're not the King either. So get out of my sight.`],
            ],
            ...(huntingKeys(stageOf(player)) ? [`Yes I know, but this is important.`, [goTo('important')]] : []),
        ],
    ],
    important: goTo => [
        player => [Mood.neutral, `Yes, I know, but this is important.`],
        rovin => [Mood.neutral, `Ok, I'm listening. Tell me what's so important.`],
        options => [
            `There's a demon who wants to invade this city.`,
            [goTo('demon')],
            `Erm I forgot.`,
            [
                player => [Mood.sad, `Erm I forgot.`],
                rovin => [Mood.angry, `Well it can't be that important then.`],
                player => [Mood.neutral, `How do you know?`],
                rovin => [Mood.angry, `Just go away.`],
            ],
            `The castle has just received its ale delivery.`,
            [
                player => [Mood.happy, `The castle has just received its ale delivery.`],
                rovin => [
                    Mood.neutral,
                    `Now that is important. However I'm the wrong person to speak to about it. Go talk to the kitchen staff.`,
                ],
            ],
        ],
    ],
    demon: goTo => {
        const said: DialogueTree = [player => [Mood.neutral, `There's a demon who wants to invade the city.`]];
        if (owns(player, ROVIN_KEY)) {
            return [
                ...said,
                rovin => [Mood.neutral, `Yes, you said before, haven't you killed it yet?`],
                player => [
                    Mood.neutral,
                    `Well I'm going to use the powerful sword Silverlight, which I believe you have one of the keys for?`,
                ],
                carries(player, ROVIN_KEY)
                    ? rovin => [Mood.neutral, `I already gave you my key. Check your pockets.`]
                    : rovin => [
                          Mood.neutral,
                          `I already gave you my key. Maybe you left it somewhere. Have you checked your bank account?`,
                      ],
            ];
        }
        return [
            ...said,
            rovin => [Mood.neutral, `Is it a powerful demon?`],
            options => [
                `Not really.`,
                [
                    player => [Mood.neutral, `Not really.`],
                    rovin => [Mood.neutral, `Well, I'm sure the palace guards can deal with it, then. Thanks for the information.`],
                ],
                `Yes, very.`,
                [player => [Mood.sad, `Yes, very.`], goTo('powerful')],
            ],
        ];
    },
    powerful: goTo => [
        rovin => [Mood.scared, `As good as the palace guards are, I don't know if they're up to taking on a very powerful demon.`],
        options => [
            `Yeah, the palace guards are rubbish!`,
            [
                player => [Mood.happy, `Yeah, the palace guards are rubbish!`],
                rovin => [Mood.neutral, `Yeah, they're--`],
                rovin => [Mood.angry, `Wait! How dare you insult the palace guards? Get out of my sight!`],
            ],
            `It's not them who are going to fight the demon, it's me.`,
            [
                player => [Mood.neutral, `It's not them who are going to fight the demon, it's me.`],
                rovin => [Mood.shock, `What, all by yourself? How are you going to do that?`],
                player => [Mood.neutral, `I'm going to use the powerful sword Silverlight, which I believe you have one of the keys for?`],
                rovin => [Mood.quiz, `Yes, I do. But why should I give it to you?`],
                goTo('reasons'),
            ],
        ],
    ],
    reasons: goTo => [
        options => [
            `Fortune-teller Aris said I was destined to kill the demon.`,
            [...fortuneTeller, goTo('reasons')],
            `Otherwise the demon will destroy the city!`,
            [...destroyTheCity, goTo('reasons')],
            `Sir Prysin said you would give me the key.`,
            [goTo('prysinSaid')],
        ],
    ],
    prysinSaid: goTo => [
        player => [Mood.neutral, `Sir Prysin said you would give me the key.`],
        rovin => [Mood.angry, `Oh, he did, did he? Well I don't report to Sir Prysin, I report directly to the king!`],
        rovin => [
            Mood.angry,
            `I didn't work my way up through the ranks of the palace guards so I could take orders from an ill-bred moron who only has his job because his great-grandfather was a hero with a silly name!`,
        ],
        goTo('whyGive'),
    ],
    whyGive: goTo => [
        options => [
            `Why did he give you one of the keys then?`,
            [goTo('handOver')],
            `Aris said I was destined to kill the demon.`,
            [...fortuneTeller, goTo('whyGive')],
            `Otherwise the demon will destroy the city!`,
            [...destroyTheCity, goTo('whyGive')],
        ],
    ],
    handOver: () => [
        player => [Mood.neutral, `Why did he give you one of the keys then?`],
        rovin => [
            Mood.neutral,
            `Only because the king ordered him to! The king couldn't get Sir Prysin to part with his precious ancestral sword, but he made him lock it up so he couldn't lose it.`,
        ],
        rovin => [Mood.neutral, `I got one key and I think some wizard got another. Now what happened to the third one?`],
        player => [Mood.neutral, `Sir Prysin dropped it down a drain!`],
        rovin => [Mood.laugh, `Ha ha ha! The idiot!`],
        rovin => [Mood.neutral, `Okay, I'll give you the key, just so that it's you that kills the demon and not Sir Prysin!`],
        ...(player.inventory.hasSpace()
            ? [execute(() => player.giveItem(ROVIN_KEY)), item => [ROVIN_KEY, `Captain Rovin hands you a key.`]]
            : // UNVERIFIED (MR-94): 2009scape's words alone. A film would settle it.
              [rovin => [Mood.neutral, `Talk to me again when you have free inventory space.`]]),
    ],
});

const fortuneTeller: DialogueTree = [
    player => [Mood.neutral, `Fortune-teller Aris said I was destined to kill the demon.`],
    rovin => [
        Mood.angry,
        `A fortune-teller? Destiny? I don't believe in that stuff. I got where I am today by hard work, not by destiny! Why should I care what that mad old fortune-teller says?`,
    ],
];

const destroyTheCity: DialogueTree = [
    player => [Mood.shock, `Otherwise the demon will destroy the city!`],
    rovin => [Mood.angry, `You can't fool me! How do I know you haven't just made that story up to get my key?`],
];

export const talkToRovin: npcInteractionActionHandler = async ({ player, npc }) => {
    await converse([player, { npc, key: 'rovin' }], parts(player), 'start');
};
