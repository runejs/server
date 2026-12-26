import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { plainTalk } from '../talk/plain-talk';

/**
 * The gnomes who came with the Gnome Restaurant's deliveries on 7 August 2006, at home in the Stronghold and abroad: what each says
 * to one who brings no food of theirs. The words are the OSRS wiki's transcripts of each, with Runescape for Gielinor.
 */
// UNVERIFIED (MT-54): the faces, by the words, but for Captain Ninto's, recorded (OSRS 3250 t9369 to t9378). A recording of the
// others would settle them.
const TALKS: Record<string, DialogueTree | ((player: Player) => DialogueTree)> = {
    'rs:burkor': [
        player => [Mood.neutral, `Hello.`],
        npc => [Mood.neutral, `Be vigilant, citizen.`],
        player => [Mood.neutral, `Err, right.`],
    ],
    'rs:damwin': [
        npc => [Mood.quiz, `Hiya! Do you want to buy me a drink?`],
        player => [Mood.neutral, `I think I'll pass on that.`],
        npc => [Mood.neutral, `Fine, I'm sure somebody else round here will know how to treat a woman...`],
    ],
    'rs:eebel': [
        player => [Mood.quiz, `Hello?`],
        npc => [Mood.quiz, `Hello there. Can I do anything for you?`],
        player => [Mood.neutral, `No I'm fine, I'm just wandering around.`],
    ],
    'rs:ermin': [
        npc => [Mood.neutral, `Ooh, I'm all dizzy...`],
        player => [Mood.quiz, `Why's that?`],
        npc => [Mood.neutral, `Well, watching that wheel go round and round and round...`],
        npc => [Mood.neutral, `and round and round and round...`],
        player => [Mood.neutral, `Looks like you need a bit of a rest.`],
        npc => [Mood.neutral, `and round and round and round again...`],
        player => [Mood.happy, `See you around!`],
        npc => [Mood.neutral, `Very funny.`],
    ],
    'rs:froono': [
        npc => [Mood.happy, `Pretty Trees!`],
        player => [Mood.quiz, `Having fun?`],
        npc => [Mood.neutral, `I'm just looking at the magic trees. I think they're cool.`],
        player => [Mood.neutral, `Well, they are magical. Valuable as well...`],
        npc => [Mood.neutral, `When I grow up I want to chop down trees and make magic bows. Then I'd be rich.`],
        player => [Mood.neutral, `Well, that does seem to be a common career around here.`],
    ],
    'rs:guard_vemmeldo': [
        player => [Mood.quiz, `Good day. What are you up to?`],
        npc => [
            Mood.neutral,
            `My job is to ensure that everyone can use the bank safely. Shifty types always hang around banks, you know.`,
        ],
        npc => [Mood.quiz, `You're not shifty, are you?`],
        player => [Mood.neutral, `No, of course not.`],
        npc => [Mood.neutral, `Jolly good. Carry on then.`],
    ],
    'rs:meegle': [
        player => [Mood.quiz, `So what do you do?`],
        npc => [Mood.neutral, `I breed Terrorbirds.`],
        player => [Mood.quiz, `Why are they called Terrorbirds?`],
        npc => [Mood.neutral, `Well, they're supposed to look terrifying but I think they are rather cute.`],
        player => [Mood.neutral, `I'm sure they are cute, unless they are biting your arm off.`],
        npc => [Mood.neutral, `Oh they'd never do that - unless I tell them to, of course.`],
        player => [Mood.happy, `I'd better stay on your good side then!`],
    ],
    'rs:sarble': [
        text => `This gnome lady appears to be singing ... to her toads.`,
        npc => [Mood.happy, `La La La, toadies in their holeys! .. Oh hello, I didn't notice you.`],
        player => [Mood.quiz, `Hello, What do you do here?`],
        npc => [Mood.neutral, `I look after the toads and worms. They are very useful in gnome cooking, don't you know.`],
        player => [Mood.quiz, `Does singing to the toads help them grow?`],
        npc => [Mood.happy, `Don't be silly, I just sing to pass the time while looking after them!`],
        player => [Mood.neutral, `Of course...`],
    ],
    'rs:wurbel': [
        npc => [Mood.angry, `Gah! You play like a donkey, don't just sit there, get up and get the ball back!`],
        player => [Mood.quiz, `Hello?`],
        npc => [Mood.happy, `That's more like it, get in there!`],
        player => [Mood.quiz, `Excuse me?`],
        npc => [Mood.neutral, `Oof. That's got to hurt.`],
        text => `You think this guy is far too engrossed in the sport to pay any attention to anything else.`,
    ],
    'rs:ambassador_ferrnook': [
        player => [Mood.quiz, `Hello Ambassador. Are you here visiting King Roald?`],
        npc => [Mood.neutral, `Well, in theory, but he always seems to be busy.`],
        player => [Mood.neutral, `You don't seem that upset by that, though...`],
        npc => [Mood.neutral, `Oh no, I like travelling, and if you become a diplomat patience is a vital skill.`],
        player => [Mood.neutral, `I'll try to remember that.`],
    ],
    'rs:ambassador_gimblewap': [
        npc => [Mood.neutral, `I can't believe that I've been made to wait so long.`],
        player => [Mood.quiz, `What are you waiting for?`],
        npc => [Mood.angry, `I have been waiting for an audience with the King for days!`],
        player => [Mood.neutral, `Well, he's clearly a busy man.`],
        npc => [
            Mood.angry,
            `Bah! I think he's just trying to insult the gnome nation, by making me wait. The cheek of these humans. Just because they're vertically challenged they think they can ignore us.`,
        ],
        player => [Mood.neutral, `I'm not ignoring you.`],
        npc => [Mood.neutral, `Hmm. I should be thankful for small mercies, I suppose.`],
    ],
    'rs:ambassador_spanfipple': [
        npc => [Mood.quiz, `It's all very bright round here, isn't it?`],
        player => [Mood.neutral, `Well, it is the White Knights' Castle.`],
        npc => [Mood.neutral, `I think it would all look better in a nice dark green. At least then I wouldn't be squinting all the time.`],
        player => [Mood.neutral, `Yes, but then they'd have to become the Dark Green Knights. Doesn't really have the same ring to it.`],
        npc => [Mood.angry, `Bah, humans have no sense of style...`],
    ],
    'rs:captain_daerkin': [
        npc => [Mood.neutral, `Hello old chap.`],
        player => [Mood.quiz, `What are you doing here? Shouldn't you be looking after your glider?`],
        npc => [
            Mood.neutral,
            `I'm pretty much retired these days old fellow. My test piloting days are over. I'm just relaxing here and enjoying the primal clash between man and man.`,
        ],
        player => [Mood.quiz, `You're watching the duels then. Are you going to challenge someone yourself?`],
        npc => [
            Mood.happy,
            `I do find the duels entertaining to watch, but I suspect that actually being involved would be a lot less fun for me. I'm a lover, not a fighter!`,
        ],
        player => [Mood.neutral, `Errm, I suppose you are.`],
    ],
    'rs:captain_ninto': [
        player => [Mood.quiz, `Hello, what are you doing here, so far from home?`],
        npc => [Mood.happy, `I'm enjoyn' the local hoschpitalieee. hee hee.`],
        player => [Mood.happy, `Looks like you've enjoyed more than your fair share of hospitality.`],
        npc => [
            Mood.happy,
            `tee hee, I probblie schoodn' 'av anuva drinkie right now. But dis dwarven beer ish kind of moreish after the fiff pint.`,
        ],
        player => [Mood.happy, `I'd go easy on the dwarven stout if I were you.`],
        npc => [Mood.sad, `I yousht to be a tesht pilot yoo know. I reeel hero.`],
        npc => [Mood.sad, `But I loscht my bottle. Scho I now ffind scholiss in the bottle.`],
        player => [Mood.quiz, `What happened? Did you have a glider crash or get attacked by huge flying birds or something?`],
        npc => [Mood.sad, `Naaah, I realished I woz scared ov heightsh.`],
        player => [Mood.sad, `Ah, I can see that would be a problem ... You should keep an eye on your drinking, though.`],
        npc => [Mood.sad, `I'll try. Bofe eyez...`],
    ],
    'rs:professor_imblewyn': (player: Player) => [
        player => [Mood.neutral, `I didn't realise gnomes were interested in magic.`],
        npc => [Mood.neutral, `Gnomes are interested in everything, ${player.appearance.gender === 0 ? 'lad' : 'lass'}.`],
        player => [Mood.neutral, `Of course.`],
        npc => [
            Mood.neutral,
            `We have a saying, 'Curiosity killed the cat'. But cats aren't clever enough to understand what they find. Gnomes are.`,
        ],
    ],
    'rs:professor_manglethorp': [
        npc => [
            Mood.neutral,
            `Fascinating, fascinating. It's remarkable what these young dwarves have managed to create. Oh, hello young one.`,
        ],
        player => [Mood.quiz, `Hello, what's a gnome like you doing in a place like this?`],
        npc => [
            Mood.neutral,
            `Ah, well I have been sent by King to talk with the dwarves here and find out more about their recent advances in technology.`,
        ],
        player => [Mood.quiz, `Found anything interesting?`],
        npc => [
            Mood.neutral,
            `The rideable carts are a very handy way to get to mining sites, and the Blast Furnace is a magnificent beast of a machine.`,
        ],
        player => [Mood.neutral, `I'll have a look, thanks.`],
    ],
    'rs:professor_onglewip': [
        player => [Mood.quiz, `Do you live here too?`],
        npc => [Mood.neutral, `Oh no, I come from the Gnome Stronghold. I've been sent here by King Narnode to learn about human magics.`],
        player => [Mood.quiz, `So where's this Gnome Stronghold?`],
        npc => [
            Mood.neutral,
            `It's in the North West of the continent - a long way away. You should visit us there some time. The food's great, and the company's delightful.`,
        ],
        player => [Mood.neutral, `I'll try and make time for it. Sounds like a nice place.`],
        npc => [Mood.quiz, `Well, it's full of gnomes. How much nicer could it be?`],
    ],
    'rs:timble': [
        npc => [Mood.quiz, `Good Day, how can I help you?`],
        player => [Mood.neutral, `I was just wondering what you were up to.`],
        npc => [
            Mood.happy,
            `I work for Aluft Aloft Gnome Food Delivery Service. It's a growing business you know. We get more customers every day!`,
        ],
        player => [Mood.quiz, `So do you have any spare jobs then?`],
        npc => [Mood.neutral, `Aluft Gianne jnr. is in charge - he'll be able to help you.`],
        player => [Mood.neutral, `Thanks.`],
        npc => [Mood.neutral, `Have a nice day.`],
    ],
    'rs:tamble': [
        npc => [Mood.neutral, `Busy Busy Busy.`],
        player => [Mood.quiz, `Why are you so busy?`],
        npc => [
            Mood.neutral,
            `Aluft Aloft is a bustling new business, here in the Gnome restaurant. We're getting food orders all the time.`,
        ],
        player => [Mood.quiz, `Do you have any jobs then?`],
        npc => [Mood.neutral, `If you want to get a job, talk to Aluft Gianne jnr. I'm sure he has plenty.`],
        npc => [Mood.neutral, `Have a nice day.`],
    ],
    'rs:spang': [
        npc => [Mood.angry, `I hate this job. All the other staff are so happy all the time. It depresses me.`],
        player => [Mood.quiz, `Why don't you get a new job?`],
        npc => [Mood.neutral, `I can't find any other work. I wanted to be a Gnomeball player but I wasn't big enough.`],
        player => [Mood.neutral, `That's a shame. I'd better let you get on with your work.`],
        npc => [Mood.angry, `OK, whatever.`],
        player => [Mood.quiz, `Aren't you going to wish me a nice day?`],
        npc => [Mood.neutral, `Have a day. It can be nice if you can be bothered. I know I can't.`],
        player => [Mood.neutral, `... nice.`],
    ],
};

/** The two at dinner, who answer for one another whichever is spoken to. */
const DALILA = 'rs:dalila';
const PERRDUR = 'rs:perrdur';
const DINNER: DialogueTree = [
    dalila => [Mood.happy, `Ooh, lovely view, dear.`],
    perrdur => [Mood.bored, `Yes dear.`],
    dalila => [Mood.neutral, `I hope the food's better here than it was last time.`],
    perrdur => [Mood.bored, `I'm sure it will be, dear.`],
    player => [Mood.quiz, `Sorry to disturb you, but what are you two doing here?`],
    dalila => [Mood.happy, `Perrdur and I are having a nice romantic dinner, aren't we dear?`],
    dalila => [Mood.happy, `We are celebrating the anniversary of our marriage, aren't we dear?`],
    perrdur => [Mood.bored, `Yes dear.`],
    dalila => [Mood.happy, `And we are having a very enjoyable time, aren't we dear?`],
    perrdur => [Mood.bored, `Yes dear.`],
    player => [Mood.neutral, `Clearly. I'll let you two lovebirds carry on, then.`],
];
const other = (npc: Npc, key: string): Npc =>
    activeWorld.findNearbyNpcs(npc.position, 5, npc.instance.instanceId).find(each => each.key === key) ?? npc;

/** What the explorers know of their gifts, asked by one who holds it. */
const EXPLORERS: Record<string, { question: string; answer: DialogueTree }> = {
    'rs:brambickle': {
        question: `You're a long way from home, what are you doing here?`,
        answer: [
            player => [Mood.quiz, `You're a long way from home, what are you doing here?`],
            npc => [
                Mood.neutral,
                `I'm on an expedition to try and extend the bounds of gnome knowledge. King Narnode has sent out a number of gnome explorers to map the furthest reaches of Runescape.`,
            ],
            player => [Mood.neutral, `Seems like a hard job.`],
            npc => [Mood.neutral, `Oh no, I enjoy it - I've always had itchy feet ever since I was a little gnome.`],
            player => [Mood.neutral, `Still, you seem to have drawn the short straw here - there's nothing but snow...`],
            npc => [Mood.neutral, `Oh, I like it - very peaceful. Avoiding those Trolls can be tricky though.`],
            player => [Mood.neutral, `Tell me about it...`],
        ],
    },
    'rs:penwie': {
        question: `Are you hunting animals then?`,
        answer: [
            player => [Mood.quiz, `Are you hunting animals, then?`],
            npc => [Mood.neutral, `I'm exploring the region for the good of the gnome people.`],
            player => [Mood.neutral, `You're not tracking down huge beasts to kill - you look equipped for it.`],
            npc => [
                Mood.neutral,
                `Well, if I find anything interesting I'll try and bring it back to the King. That might include animals, I suppose. I'd rather not kill it, though - most animals are more useful alive.`,
            ],
            player => [Mood.quiz, `How would you get it home, then?`],
            npc => [Mood.neutral, `Never underestimate the ingenuity of a gnome, friend.`],
            player => [Mood.quiz, `Have you found anything else interesting around here?`],
            npc => [
                Mood.neutral,
                `I've heard strange rumours about something the locals call the Broodoo. I haven't quite worked out what they are but they seem to be some sort of undead whose ghastly fate depends on the way they were killed.`,
            ],
            npc => [
                Mood.neutral,
                `I think they may be sacrifice victims - but I'm not sure why they are sacrificed. Either way the locals seem to be very scared of them.`,
            ],
            player => [Mood.neutral, `That's interesting. Thanks.`],
        ],
    },
    'rs:wingstone': {
        question: `It's a bit hot and dry round here for a gnome isn't it?`,
        answer: [
            player => [
                Mood.neutral,
                `It's a bit hot and dry round here for a gnome isn't it? I thought you gnomes liked your home comforts.`,
            ],
            npc => [
                Mood.neutral,
                `Certainly I miss home cooking, but gnomes are also fundamentally curious people. I'm here exploring the furthest reaches of the world for the King.`,
            ],
            player => [Mood.quiz, `Found anything interesting?`],
            npc => [
                Mood.neutral,
                `Sophanem is a curious place, if you can get into the blighted place. There are several pyramids round here as well. Fascinating architecture, I've heard stories that some of them contain treasure tombs and mummies.`,
            ],
            npc => [
                Mood.neutral,
                `Cats seem to have considerable importance round here, they certainly seem tied into their religion. The Gods round here seem very alien to me - I've never heard of them before.`,
            ],
            player => [Mood.neutral, `Thanks.`],
        ],
    },
};
const MINT_CAKE: DialogueTree = [
    player => [Mood.quiz, `What does this mint cake do?`],
    npc => [
        Mood.neutral,
        `Gnomish mint cake is a great source of energy for the gnome traveller. It will give you that extra bit of zip when you are running out of steam.`,
    ],
    player => [Mood.quiz, `Ooh, that might come in very handy. Do you have any spare?`],
    npc => [Mood.sad, `I need all the mint cake I have, I'm afraid.`],
];
const SEED_POD: DialogueTree = [
    player => [Mood.quiz, `What does this seed pod do?`],
    npc => [
        Mood.neutral,
        `Ah, the seed pod of the Grand Tree is a fascinating spirit artefact. It is a very useful thing, though one must treat it with respect, since the Grand Tree has a connection with all of its parts, however distant they may be. How do you think the Spirit Trees work?`,
    ],
    npc => [
        Mood.neutral,
        `If you launch its seeds in a far flung location, you will be helping the tree survive, so the grand tree will help a gnome glider pilot find you, using the seed burst itself (which marks the sky) and a little magic, and bring you back home as an act of gratitude. Budding farmers will also find their link with plants to be just a little bit better than before.`,
    ],
    npc => [
        Mood.neutral,
        `However, it takes time for a pilot to find you, and if you are in a real hurry, and I mean a real emergency, you can just squash the seed pod. The Grand Tree doesn't like this, but will pull you back home straight away. Don't do this if you need to do anything with plants straight away, though - your fingers will be considerably less green for a while after using the seed pod this way, and the journey is not very pleasant...`,
    ],
    player => [Mood.happy, `Wow, that's very interesting. Thanks.`],
];
const explorerTalk =
    ({ question, answer }: (typeof EXPLORERS)[string]) =>
    (player: Player): DialogueTree => {
        const gifts = [
            ...(player.inventory.has('rs:mint_cake') ? [`What does this mint cake do?`, MINT_CAKE] : []),
            ...(player.inventory.has('rs:grand_seed_pod') ? [`What does this seed pod do?`, SEED_POD] : []),
        ];
        // With nothing to choose between, it is simply asked
        return gifts.length === 0 ? answer : [options => [question, answer, ...gifts]];
    };

const PLAIN = Object.entries(TALKS).map(([npc, talk]) => plainTalk(npc, talk));

export default {
    pluginId: 'rs:gnome_restaurant_folk',
    hooks: [
        ...PLAIN,
        ...Object.entries(EXPLORERS).map(([npc, about]) => plainTalk(npc, explorerTalk(about))),
        {
            ...plainTalk([DALILA, PERRDUR], []),
            handler: async ({ player, npc }) => {
                const participants = [player, { npc: other(npc, DALILA), key: 'dalila' }, { npc: other(npc, PERRDUR), key: 'perrdur' }];
                await dialogue(participants, DINNER);
            },
        },
    ],
} as ContentPlugin;
