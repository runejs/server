import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, leadTo } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The people of Rellekka, and the three about it who belong to the same quest, to an outerlander: somebody who has not begun The Fremennik
 * Trials. Lost City 377 has none of them; the words are OSRS's, from each one's own transcript. What Brundt asks last, whether to begin, is
 * the quest's; the Bouncer's door and the shops' refusals are not here either.
 *
 * UNVERIFIED (MF-188): that OSRS's words are those of 2006, and all the faces, which no transcript gives. The quest is of 2 November 2004 and
 * no rework of it is known. A film of 2006 in Rellekka, or a recording of somebody new there, would settle them.
 */
const brundtsMenu: DialogueTree = [
    options => [
        `What is this place?`,
        [
            player => [Mood.quiz, `What is this place?`],
            npc => [
                Mood.happy,
                `This place? Why, this is Rellekka! Homeland of all Fremennik! I do not recognise your face outerlander; Where do you come from?`,
            ],
            player => [Mood.neutral, `That's not important...`],
            npc => [Mood.neutral, `Hmmm... I will not press the issue then outerlander. How may my tribe and I help you?`],
            leadTo(() => brundtsMenu),
        ],
        `Do you have any quests?`,
        [
            player => [Mood.quiz, `Do you have any quests?`],
            npc => [
                Mood.neutral,
                `Quests, you say outerlander? Well, I would not call it a quest as such, but if you are brave of heart and strong of body, perhaps...`,
            ],
            npc => [Mood.neutral, `No, you would not be interested. Forget I said anything, outerlander.`],
            options => [
                `Yes, I am interested.`,
                [
                    player => [Mood.happy, `Actually, I would be very interested to hear what you have to offer.`],
                    leadTo(() => brundtsOffer),
                ],
                `No, I'm not interested.`,
                [
                    player => [Mood.neutral, `You're right. I really couldn't care less.`],
                    npc => [
                        Mood.neutral,
                        `It is as I thought outerlander. Your kind care nothing for the Fremennik, and we feel the same about you. This is the way of the world.`,
                    ],
                ],
            ],
        ],
        `Why will no-one talk to me?`,
        [
            player => [Mood.sad, `Why will no-one talk to me?`],
            npc => [
                Mood.neutral,
                `Do not take it personally, outerlander! We are a simple people, and it is our experience that keeping ourselves to ourselves is best. This is why speaking to outerlanders is forbidden.`,
            ],
            npc => [
                Mood.neutral,
                `We do not wish to enter war with the outerlanders and their strange magics, so we limit all unauthorised communication.`,
            ],
            player => [Mood.quiz, `Then how come you're talking to me?`],
            npc => [
                Mood.neutral,
                `Ah, this is because I am the chieftain. I am the one who authorises contact. You will not find many of my tribe so forthcoming with you, as I.`,
            ],
            player => [Mood.quiz, `Is there a way for you to authorise your tribe to talk to me then?`],
            npc => [Mood.neutral, `Well, there is one way... but I doubt it is of any interest to you.`],
            player => [Mood.happy, `Actually, I would be very interested to hear what you have to offer.`],
            leadTo(() => brundtsOffer),
        ],
    ],
];

const brundtsOffer: DialogueTree = [
    npc => [
        Mood.happy,
        `You would? These are unusual sentiments to hear from an outerlander! My suggestion was going to be that if you crave adventure and battle,`,
    ],
    npc => [
        Mood.happy,
        `and your heart sings for glory, then perhaps you would be interested in joining our clan, and becoming a Fremennik yourself?`,
    ],
    player => [Mood.quiz, `What would that involve exactly?`],
    npc => [
        Mood.neutral,
        `Well, there are two ways to become a member of our clan and call yourself a Fremennik: be born a Fremennik, or be voted in by our council of elders.`,
    ],
    player => [
        Mood.quiz,
        `Well, I think I've missed the first way, but how can I get the council of elders to vote to let me join your clan?`,
    ],
    npc => [
        Mood.neutral,
        `Well, that I cannot answer myself. You will need to speak to each of them and see what they require of you as proof of your dedication.`,
    ],
    npc => [
        Mood.neutral,
        `There are twelve council members around this village; you will need to gain a majority vote of at least seven councillors in your favour.`,
    ],
    npc => [Mood.quiz, `So what say you? Give me the word, and I will tell all of my tribe of your intentions, be they yea or nay.`],
];

const askingForBeer: DialogueTree = [
    text => `The workman winks at you`,
    npc => [
        Mood.neutral,
        `Just make sure yer don't get me none of that non alcoholic rubbish from that poison salesman guy at the tavern!`,
    ],
];

export default {
    pluginId: 'rs:before_the_fremennik_trials',
    hooks: [
        plainTalk(
            [
                'rs:agnar',
                'rs:borrokar',
                'rs:freidir',
                'rs:freygerd',
                'rs:inga',
                'rs:jennella',
                'rs:lanzig',
                'rs:lensa',
                'rs:pontak',
                'rs:sassilik',
            ],
            [npc => [Mood.neutral, `I cannot speak to you outerlander! Talk to Brundt, the Chieftain!`]],
        ),
        plainTalk('rs:askeladden', [
            player => [Mood.happy, `Hello there.`],
            npc => [Mood.happy, `Hey there, buddy. You're an outerlander, huh? I'm not really supposed to talk to you.`],
            player => [Mood.quiz, `Why not?`],
            npc => [
                Mood.neutral,
                `I dunno buddy. Some stupid tradition or other. We're always told not to talk to outerlanders unless the Chieftain has allowed it.`,
            ],
            player => [Mood.quiz, `The Chieftain? Who is that?`],
            npc => [Mood.neutral, `His names Brundt, buddy. He's a real boring guy. You can find him in the longhall there.`],
            player => [Mood.quiz, `Can you take me to see him?`],
            npc => [
                Mood.neutral,
                `Sorry buddy, I'm not allowed into the Longhall. Don't worry, he's easy to spot. He's the one in the fancy helmet. Oh, and he only has one eye.`,
            ],
            player => [Mood.quiz, `He's a cyclops?`],
            npc => [Mood.laugh, `Nah, nah, nah... He just wears an eyepatch! Well, see ya around buddy!`],
        ]),
        plainTalk(
            ['rs:bjorn', 'rs:eldgrim'],
            [
                player => [Mood.happy, `Hello there.`],
                npc => [Mood.drunk, `Hey! scheck it out! Itsh an outerlandub! Yer shud go shpeak to the chieftain!`],
                player => [Mood.quiz, `The who?`],
                npc => [Mood.drunk, `That guy over there by that stuff! (hic) Yeh, abshoultely! He's da bosh!`],
            ],
        ),
        plainTalk('rs:brundt_the_chieftain', [npc => [Mood.happy, `Greetings outerlander!`], leadTo(() => brundtsMenu)]),
        plainTalk('rs:council_workman', [
            player => [Mood.happy, `Hello.`],
            npc => [Mood.happy, `How do. You planning on crossing this here bridge and heading up to Rellekka then?`],
            options => [
                `Yes`,
                [
                    player => [Mood.neutral, `Yes, actually I was.`],
                    npc => [
                        Mood.neutral,
                        `Aye, 'tis a good thing we fixed this 'ere bridge, I reckon. You best be careful up there. Them Fremenniks are odd 'uns.`,
                    ],
                    player => [Mood.quiz, `So you fixed this bridge yourself?`],
                    npc => [
                        Mood.neutral,
                        `Aye, that I did. 'Twas real thirsty work too. If only some kind stranger would buy us a bit of beer to sup, eh?`,
                    ],
                    npc => [Mood.happy, `What with that inn at seers so close by and all, eh?`],
                    leadTo(() => askingForBeer),
                ],
                `No`,
                [
                    player => [Mood.neutral, `I wasn't planning on it, no.`],
                    npc => [
                        Mood.neutral,
                        `Aye, that's what I told t'gaffer. Nobody wants to go up and hang out with a buncha dumb barbarians when there's a perfectly good inn to sup in, in t'seers village.`,
                    ],
                    npc => [
                        Mood.happy,
                        `Ain't much better in life than having a nice cold beer to sup on a hot day like this, eh? Better'n fixing bridges, eh?`,
                    ],
                    leadTo(() => askingForBeer),
                ],
            ],
        ]),
        plainTalk('rs:fisherman:1302', [
            player => [Mood.happy, `Hello there.`],
            npc => [Mood.neutral, `Don't talk to me outerlander. Anything you have to say to me, you can say to the Chieftain. Goodbye.`],
        ]),
        plainTalk(['rs:fridgeir', 'rs:ospak', 'rs:styrmir'], [npc => [Mood.neutral, `Shhh! I'm waiting for the show!`]]),
        plainTalk('rs:fur_trader:1316', [npc => [Mood.neutral, `I don't sell to outerlanders.`]]),
        plainTalk('rs:fish_monger', [npc => [Mood.neutral, `I don't sell to outerlanders.`]], ({ player }) =>
            player.sendMessage('Only Fremenniks may purchase fish here.'),
        ),
        plainTalk('rs:lalli', [
            player => [Mood.happy, `Hello there.`],
            npc => [Mood.angry, `Bah! Puny humans always try steal Lallis' golden apples! You go away now!`],
            player => [Mood.confused, `Uh.... okay...`],
        ]),
        plainTalk('rs:longhall_bouncer', [npc => [Mood.neutral, `Hey, outerlander. You can't go through there. Talent only, backstage.`]]),
        plainTalk('rs:manni_the_reveller', [
            player => [Mood.happy, `Hello there!`],
            npc => [
                Mood.neutral,
                `Do not think me rude outerlander, but our customs forbid me talking to you. All contact with outerlanders must be vetted by our chieftain, Brundt.`,
            ],
            player => [Mood.quiz, `Where is this Brundt?`],
            npc => [Mood.neutral, `He is standing just over there. He will speak for the tribe.`],
        ]),
        plainTalk('rs:olaf_the_bard', [
            player => [Mood.quiz, `Hello there. So you're a bard?`],
            npc => [Mood.neutral, `I am afraid I cannot speak to outerlanders. Besides, I am busy composing an epic.`],
        ]),
        plainTalk('rs:peer_the_seer', [npc => [Mood.neutral, `I have no interest in talking to you just now outerlander.`]]),
        plainTalk('rs:sigli_the_huntsman', [
            npc => [Mood.neutral, `I do not speak to outerlanders. If you have anything of import to say, go and speak to the Chieftain.`],
        ]),
        plainTalk('rs:sigmund_the_merchant', [
            player => [Mood.happy, `Hiya.`],
            npc => [
                Mood.neutral,
                `Hello outerlander. By the laws of our tribe, I am afraid I may not speak to you without the express permission of the chieftain.`,
            ],
        ]),
        plainTalk('rs:skulgrimen', [
            player => [Mood.happy, `Hello!`],
            npc => [Mood.neutral, `Sorry. I can't sell weapons to outerlanders. Wouldn't be right. Against our beliefs.`],
        ]),
        plainTalk('rs:swensen_the_navigator', [
            player => [Mood.happy, `Hello!`],
            npc => [Mood.neutral, `Hello outerlander. This is my home, I would be grateful if you would leave.`],
            player => [Mood.neutral, `Oh. Okay.`],
            npc => [
                Mood.neutral,
                `I am sorry outerlander, I will not offer you hospitality until my Chieftain has vouched for your honesty. This is our way.`,
            ],
        ]),
        {
            ...plainTalk('rs:thora_the_barkeep', [
                player => [Mood.happy, `Hello there.`],
                npc => [Mood.happy, `Hello yourself, outerlander. A little out of the way up here, aren't you?`],
                npc => [
                    Mood.neutral,
                    `I would love to stop and chat with you, but unfortunately we have a custom that no Fremennik may speak with the outerlanders without the permission of our chieftain.`,
                ],
                npc => [
                    Mood.neutral,
                    `Don't take it personally. The Chieftain is stood just over there, his name is Brundt. I suggest you go and introduce yourself.`,
                ],
                npc => [Mood.quiz, `You wouldn't want to go making any enemies because you weren't aware of our customs now, would you?`],
                player => [Mood.neutral, `No, I guess not. Thanks anyway.`],
                npc => [
                    Mood.happy,
                    `Not a problem, outerlander. It's always nice to see a new face in the Longhall; it happens so rarely.`,
                ],
            ]),
            options: 'talk to',
        },
        plainTalk('rs:thorvald_the_warrior', [npc => [Mood.angry, `Leave me be, outerlander. I have nothing to say to the likes of you.`]]),
        plainTalk('rs:yrsa', [
            player => [Mood.happy, `Hello!`],
            npc => [Mood.sad, `I'm sorry outerlander, I cannot sell you any clothes. Our customs forbid it.`],
        ]),
    ],
} satisfies ContentPlugin;
