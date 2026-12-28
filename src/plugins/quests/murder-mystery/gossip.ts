import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, leadTo } from '@engine/world/actor/dialogue';
import { pick } from '@plugins/npcs/by-itself';
import { Mood } from '@plugins/quests/mesanim';
import { isDone, isUnderWay } from './case';

/** The Gossip by Seers' Village, who has something to tell of everybody: gossip.rs2. UNVERIFIED (MT-89). */
const NOT_BEGUN: DialogueTree = [
    gossip => [Mood.neutral, `There's some kind of commotion up at the Sinclair place I hear. Not surprising all things considered.`],
];
/** Classic's, by Lost City: what both games have him say today leads to King's Ransom, which is of 24 July 2007. */
const AFTERWARDS: DialogueTree = [gossip => [Mood.quiz, `I heard you solved the murder.\nWas I of any help to you at all?`]];

const HINTS: DialogueTree[] = [
    [
        gossip => [
            Mood.neutral,
            `Well, I don't know if it's related, but I heard from that Poison Salesman in town that he sold some poison to one of the Sinclair family`,
        ],
        gossip => [Mood.neutral, `the other day. I don't think he has any stock left now though...`],
    ],
    [
        gossip => [
            Mood.neutral,
            `Well, I don't know how much help this is, but I heard that their guard dog will bark loudly at anyone it doesn't recognise. Maybe you should find out if anyone heard anything suspicious?`,
        ],
    ],
    [
        gossip => [
            Mood.neutral,
            `My father used to be in the guard. He always wrote himself notes on a piece of paper so he could keep track of information easily.`,
        ],
        gossip => [Mood.neutral, `Maybe you should try that? Don't forget to thank me if I help you solve the case!`],
    ],
    [
        gossip => [Mood.neutral, `Well, this might be of some help to you. My father was in the guards when he was younger,`],
        gossip => [
            Mood.neutral,
            `and he always said that there isn't a crime that can't be solved through careful examination of the crime scene and all surrounding areas.`,
        ],
    ],
    [
        gossip => [
            Mood.neutral,
            `I don't know how much help this is to you but my dad was in the guard once, and he told me that the marks on your hands are totally unique. He called them 'finger prints'.`,
        ],
        gossip => [
            Mood.neutral,
            `He said you can find them easily on any shiny metallic surface by using a fine powder to mark out where the marks are, and then using some sticky paper to lift the print from the object.`,
        ],
        gossip => [
            Mood.neutral,
            `I bet if you could find a way to get everyone's 'finger prints' you could solve the crime pretty easily!`,
        ],
    ],
];

const ASKED: DialogueTree = [
    player => [Mood.neutral, `I'm investigating the murder up at the Sinclair place.`],
    gossip => [Mood.neutral, `Murder is it? Well, I'm not really surprised...`],
    options => [
        `What can you tell me about the Sinclairs?`,
        [
            player => [Mood.neutral, `What can you tell me about the Sinclairs?`],
            gossip => [Mood.neutral, `Well, what do you want to know?`],
            options => [
                `Tell me about Lord Sinclair.`,
                [
                    player => [Mood.neutral, `Tell me about Lord Sinclair.`],
                    gossip => [
                        Mood.neutral,
                        `Old Lord Sinclair was a great man with a lot of respect in these parts. More than his worthless children have anyway.`,
                    ],
                    player => [Mood.neutral, `His children? They have something to gain by his death?`],
                    gossip => [Mood.neutral, `Yes. You could say that. Not that I'm one to gossip.`],
                ],
                `Why do the Sinclairs live so far from town?`,
                [
                    player => [Mood.neutral, `Why do the Sinclairs live so far from town?`],
                    gossip => [
                        Mood.neutral,
                        `Well, they used to live in the big castle, but old Lord Sinclair gave it up so that those strange knights could live there instead. So the king built him a new house to the North.`,
                    ],
                    gossip => [
                        Mood.neutral,
                        `It's more cramped than his old place, but he seemed to like it. His children were furious at him for doing it though!`,
                    ],
                ],
                `What can you tell me about his sons?`,
                [
                    player => [Mood.neutral, `What can you tell me about his sons?`],
                    gossip => [
                        Mood.neutral,
                        `His sons eh? They all have their own skeletons in their cupboards. You'll have to be more specific. Who are you interested in exactly?`,
                    ],
                    options => [
                        `Tell me about Bob.`,
                        [
                            player => [Mood.neutral, `Tell me about Bob.`],
                            gossip => [
                                Mood.neutral,
                                `Bob is an odd character indeed... I'm not one to gossip, but I heard Bob is addicted to Tea. He can't make`,
                            ],
                            gossip => [Mood.neutral, `it through the day without having at least 20 cups!`],
                            gossip => [
                                Mood.neutral,
                                `You might not think that's such a big thing, but he has spent thousands of gold to feed his habit!`,
                            ],
                            gossip => [
                                Mood.neutral,
                                `At one point he stole a lot of silverware from the kitchen and pawned it just so he could afford to buy his daily tea allowance.`,
                            ],
                            gossip => [
                                Mood.shock,
                                `If his father ever found out, he would be in so much trouble... he might even get disowned!`,
                            ],
                        ],
                        `Tell me about David.`,
                        [
                            player => [Mood.neutral, `Tell me about David.`],
                            gossip => [
                                Mood.neutral,
                                `David... oh David... not many people know this, but David really has an anger problem. He's always screaming and shouting`,
                            ],
                            gossip => [
                                Mood.neutral,
                                `at the household servants when he's angry, and they live in a state of fear, always walking on eggshells around him, but none of them have the courage`,
                            ],
                            gossip => [
                                Mood.neutral,
                                `to talk to his father about his behaviour. If they did, Lord Sinclair would almost certainly`,
                            ],
                            gossip => [
                                Mood.neutral,
                                `kick him out of the house, as some of the servants have been there longer than he has, and he definitely has no right to treat them like he does... but I'm not one to gossip about people.`,
                            ],
                        ],
                        `Tell me about Frank.`,
                        [
                            player => [Mood.neutral, `Tell me about Frank.`],
                            gossip => [
                                Mood.neutral,
                                `I'm not one to talk ill of people behind their back, but Frank is a real piece of work. He is an absolutely terrible gambler... he can't pass 2 dogs in the street without putting a bet on which one will bark first!`,
                            ],
                            gossip => [
                                Mood.neutral,
                                `He has already squandered all of his allowance, and I heard he had stolen a number of paintings of his fathers to sell to try and cover his debts, but he still owes a lot of`,
                            ],
                            gossip => [
                                Mood.neutral,
                                `people a lot of money. If his father ever found out, he would stop his income, and then he would be in serious trouble!`,
                            ],
                        ],
                    ],
                ],
                `What can you tell me about his daughters?`,
                [
                    player => [Mood.neutral, `What can you tell me about his daughters?`],
                    gossip => [
                        Mood.neutral,
                        `His daughters eh? They're all nasty pieces of work. which of them specifically did you want to know about?`,
                    ],
                    options => [
                        `Tell me about Anna.`,
                        [
                            player => [Mood.neutral, `Tell me about Anna.`],
                            gossip => [Mood.neutral, `Anna... ah yes... Anna has 2 great loves:`],
                            gossip => [
                                Mood.neutral,
                                `Sewing and gardening. But one thing she has kept secret is that she once had an affair with Stanford the gardener, and tried to get him fired when they broke up,`,
                            ],
                            gossip => [
                                Mood.neutral,
                                `by killing all of the flowers in the garden. If her father ever found out she had done that he would be so furious he would probably disown her.`,
                            ],
                        ],
                        `Tell me about Carol.`,
                        [
                            player => [Mood.neutral, `Tell me about Carol.`],
                            gossip => [
                                Mood.neutral,
                                `Oh Carol... she is such a fool. You didn't hear this from me, but I heard a while ago she was conned out of a lot of money by a travelling salesman who sold her a box full`,
                            ],
                            gossip => [
                                Mood.neutral,
                                `of beans by telling her they were magic. But they weren't. She sold some rare books from the library to cover her debts, but`,
                            ],
                            gossip => [
                                Mood.shock,
                                `her father would be incredibly annoyed if he ever found out - he might even throw her out of the house!`,
                            ],
                        ],
                        `Tell me about Elizabeth.`,
                        [
                            player => [Mood.neutral, `Tell me about Elizabeth.`],
                            gossip => [
                                Mood.neutral,
                                `Elizabeth? Elizabeth has a strange problem... She cannot help herself, but is always stealing small objects - it's pretty sad that she is rich enough to afford to buy things, but would rather steal them instead.`,
                            ],
                            gossip => [
                                Mood.neutral,
                                `Now, I don't want to spread stories, but I heard she even stole a silver needle from her father that had great sentimental value for him.`,
                            ],
                            gossip => [Mood.sad, `He was devastated when it was lost, and cried for a week thinking he had lost it!`],
                            gossip => [
                                Mood.shock,
                                `If he ever found out that it was her who had stolen it he would go absolutely mental, maybe even disowning her!`,
                            ],
                        ],
                    ],
                ],
            ],
        ],
        `Who do you think was responsible?`,
        [
            player => [Mood.neutral, `Who do you think was responsible?`],
            gossip => [
                Mood.neutral,
                `Well, I guess it could have been an intruder, but with that big guard dog of theirs I seriously doubt it. I suspect it was someone closer to home...`,
            ],
            gossip => [
                Mood.neutral,
                `Especially as I heard that the poison salesman in the Seers' village made a big sale to one of the family the other day.`,
            ],
        ],
        `I think the butler did it.`,
        [
            player => [Mood.neutral, `I think the butler did it.`],
            gossip => [
                Mood.neutral,
                `And I think you've been reading too many cheap detective novels. Hobbes is kind of uptight, but his loyalty to old Lord Sinclair is beyond question.`,
            ],
        ],
        `I am so confused about who did it.`,
        [
            player => [Mood.sad, `I am so confused about who did it...`],
            player => [Mood.confused, `Think you could give me any hints?`],
            leadTo(() => pick(HINTS)),
        ],
    ],
];

export const talkToGossip = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue([player, { npc, key: 'gossip' }], isUnderWay(player) ? ASKED : isDone(player) ? AFTERWARDS : NOT_BEGUN);
};
