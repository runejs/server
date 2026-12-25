import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Donie and Gee, who stand about Lumbridge since 6 June 2005 to be asked things, quests above all. They share one talk,
 * the OSRS wiki's Transcript:Donie (rev 15398478) and Transcript:Gee (rev 15398479), which offers one of four sets of
 * questions. "RuneScape" and "vampire" are as in 2006, where OSRS has since written Gielinor and vampyre.
 *
 * UNVERIFIED (MT-20): the faces are 2009scape's where it has the line (community) and neutral elsewhere. A recording
 * would settle them.
 */
const face = Mood.neutral;

interface Tip {
    /** The option, and what the player says of it. */
    option: string;
    says: string;
    tells: string[];
    quest: string;
    /** The rest, for a player who has yet to do the quest and one who has. */
    before: DialogueTree;
    after: DialogueTree;
}

const ANOTHER_TIME: [string, DialogueTree] = [`Maybe another time.`, [player => [face, `Maybe another time.`]]];

const offer = (player: Player, tips: Tip[]): unknown[] => [
    ...tips.flatMap(({ option, says, tells, quest, before, after }) => [
        option,
        [player => [face, says], ...tells.map(line => local => [face, line]), ...(player.getQuest(quest).complete ? after : before)],
    ]),
    ...ANOTHER_TIME,
];

/** What follows a wish for something small, whether or not the quest is done. */
const IMPS: DialogueTree = [
    player => [face, `Yes it can be! There could be anything from an evil chicken to a poisonous spider. They attack in numbers you know!`],
    local => [
        face,
        `Yes ok, point taken. Speaking of small monsters, I hear old Wizard Mizgog in the wizards' tower has just had all his beads taken by a gang of mischievous imps.`,
    ],
    local => [face, `Sounds like it could be a quest for you?`],
];
const DANGEROUS: Tip[] = [
    {
        option: `Big scary demons!`,
        says: `Big scary demons!`,
        tells: [
            `You are a brave soul indeed.`,
            `Now that you mention it, I heard a rumour about a fortune-teller in Varrock who is rambling about some kind of greater evil.. sounds demon-like if you ask me.`,
            `Perhaps you could check it out if you are as brave as you say?`,
        ],
        quest: 'rs:demon_slayer',
        before: [player => [face, `Thanks for the tip, perhaps I will.`]],
        after: [
            player => [face, `I've already killed the demon Delrith. He was merely a stain on my sword when I was finished with him!`],
            local => [face, `Well done! However I'm sure if you search around the world you will find more challenging foes to slay.`],
        ],
    },
    {
        option: `Vampires!`,
        says: `Vampires!`,
        tells: [
            `Ha ha. I personally don't believe in such things. However, there is a man in Draynor Village who has been scaring the village folk with stories of vampires.`,
            `He's named Morgan and can be found in one of the village houses. Perhaps you could see what the matter is?`,
        ],
        quest: 'rs:vampire_slayer',
        before: [player => [face, `Thanks for the tip.`]],
        after: [
            player => [face, `Oh I have already killed that nasty blood-sucking vampire. Draynor will be safe now.`],
            local => [face, `Yeah, yeah of course you did. Everyone knows vampires are not real....`],
            player => [face, `What! I did slay the beast..I really did.`],
            local => [face, `You're not fooling anyone you know.`],
            player => [face, `..Huh.. But... Hey! I did... believe what you like.`],
        ],
    },
    {
        option: `Small.. something small would be good.`,
        says: `Small.. something small would be good.`,
        tells: [`Small? Small isn't really that dangerous though is it?`],
        quest: 'rs:imp_catcher',
        before: [...IMPS, player => [face, `Thanks for your help.`]],
        after: [
            ...IMPS,
            player => [face, `Yes I know of Mizgog and have already helped him with his imp problem. It took me ages to find those beads!`],
            local => [face, `Imps will be imps!`],
        ],
    },
];

const EASY: Tip[] = [
    {
        option: `The Lumbridge cook.`,
        says: `Tell me about the Lumbridge cook.`,
        tells: [
            `It's funny really, the cook would forget his head if it wasn't screwed on. This time he forgot to get ingredients for the Duke's birthday cake.`,
            `Perhaps you could help him? You will probably find him in the Lumbridge Castle kitchen.`,
        ],
        quest: 'rs:cooks_assistant',
        before: [player => [face, `Thank you. I shall go speak with him.`]],
        after: [
            player => [face, `I have already helped the cook in Lumbridge.`],
            local => [face, `Oh yes, so you have. I am sure the Duke will be pleased.`],
        ],
    },
    {
        option: `The Duke's strange talisman.`,
        says: `Tell me about the Duke's strange talisman.`,
        tells: [
            `Well the Duke of Lumbridge has found a strange talisman that no one seems to understand. Perhaps you could help him? You can probably find him upstairs in Lumbridge Castle.`,
        ],
        quest: 'rs:rune_mysteries',
        before: [player => [face, `Sounds mysterious. I may just do that. Thanks.`]],
        after: [
            player => [face, `Yes, I have already solved the Rune mysteries.`],
            local => [face, `Ah excellent. Thank you very much adventurer.`],
        ],
    },
    {
        option: `Romeo and his girlfriend.`,
        says: `Tell me about Romeo and his girlfriend please.`,
        tells: [
            `Romeo in Varrock needs help with finding his beloved Juliet, you may be able to help him out.`,
            `Unless of course you manage to find Juliet first in which case she has probably lost Romeo.`,
        ],
        quest: 'rs:romeo_and_juliet',
        before: [
            player => [face, `Right, ok. Romeo is in Varrock?`],
            local => [face, `Yes you can't miss him, he's wandering aimlessly in the square.`],
        ],
        after: [
            player => [face, `Oh yes, I've already helped Romeo in the best possible way I can...`],
            local => [face, `Really?`],
            player => [face, `Yup.`],
            local => [face, `...How?`],
            player => [face, `He thinks Juliet is dead...`],
            local => [face, `Well.. ok.. well done... I think...`],
        ],
    },
];

const skilled = (player: Player): Tip[] => [
    {
        option: `Fred the farmer.`,
        says: `Tell me about Fred the farmer please.`,
        tells: [`You can find Fred next to the field of sheep in Lumbridge. Perhaps you should go and speak with him.`],
        quest: 'rs:sheep_shearer',
        before: [player => [face, `Thanks, maybe I will.`]],
        after: [
            player => [face, `I have already helped Fred the farmer. I sheared his sheep and made 20 balls of wool for him.`],
            player => [face, `He wouldn't let me kill his chickens though.`],
            local => [face, `Lumbridge chickens do make good target practice.`],
            local => [face, `You will have to wait until he isn't looking.`],
        ],
    },
    {
        option: `Doric the dwarf.`,
        says: `Tell me about Doric the dwarf.`,
        tells: [
            `Doric the dwarf is located north of Falador. He might be able to help you with smithing. You should speak to him. He may let you use his anvils.`,
        ],
        quest: 'rs:dorics_quest',
        before: [player => [face, `Thanks for the tip.`]],
        after: [
            player => [
                face,
                `Yes, I've been to see Doric already. He was happy to let me use his anvils after I ran a small errand for him.`,
            ],
            local => [face, `Oh good, Thank you ${player.username}!`],
        ],
    },
];

const ALL_KINDS: Tip[] = [
    {
        option: `Hetty the Witch.`,
        says: `Tell me about Hetty the witch.`,
        tells: [
            `Hetty the witch can be found in Rimmington, south of Falador. She's currently working on some new potions. Perhaps you could give her a hand? She might be able to offer help with your magical abilities.`,
        ],
        quest: 'rs:witchs_potion',
        before: [player => [face, `Ok thanks, let's hope she doesn't turn me into a potato or something..`]],
        after: [
            player => [
                face,
                `Yes, I have already been to see Hetty, she gave me super cosmic powers after I helped out with her potion! I could probably destroy you with a single thought!`,
            ],
            local => [face, `Did she really?`],
            player => [face, `No not really...`],
            local => [face, `Right.....`],
        ],
    },
    {
        option: `Pirate's treasure.`,
        says: `Tell me about Pirate's Treasure.`,
        tells: [
            `RedBeard Frank in Port Sarim's bar, the Rusty Anchor, might be able to tell you about the rumored treasure that is buried somewhere in RuneScape.`,
        ],
        quest: 'rs:pirates_treasure',
        before: [player => [face, `Sounds adventurous, I may have to check that out. Thank you.`]],
        after: [
            player => [face, `Yarr! I already found the booty!`],
            local => [face, `Yarr indeed my friend. A most excellent find.`],
            player => [face, `Yarr!`],
            local => [face, `Yarrr!`],
            player => [face, `YARRR!`],
            local => [face, `Right, that's enough of that!`],
            player => [face, `..Sorry.`],
        ],
    },
    {
        option: `Ernest and Draynor Manor.`,
        says: `Tell me about Ernest please.`,
        tells: [
            `The best place to start would be at the gate to Draynor Manor. There you will find Veronica who will be able to tell you more.`,
            `I suggest you tread carefully in that place; it's haunted.`,
        ],
        quest: 'rs:ernest_the_chicken',
        before: [player => [face, `Sounds like fun. I've never been to a Haunted Manor before.`]],
        after: [
            player => [face, `Yeah, I found Ernest already. Professor Oddenstein had turned him into a chicken!`],
            local => [face, `A chicken!?`],
            player => [face, `Yeah a chicken. It could have been worse though.`],
            local => [face, `Very true, poor guy.`],
        ],
    },
];

const WHICH = `Tell me about..`;

const quests = (player: Player): DialogueTree => [
    player => [face, `Do you know of any quests I can do?`],
    local => [face, `What kind of quest are you looking for?`],
    options => [
        `I fancy a bit of a fight, anything dangerous?`,
        [local => [face, `Hmm.. dangerous you say? What sort of creatures are you looking to fight?`], options => offer(player, DANGEROUS)],
        `Something easy please, I'm new here.`,
        [
            player => [face, `Something easy please, I'm new here.`],
            local => [face, `I can tell you about plenty of small easy tasks.`],
            local => [
                face,
                `The Lumbridge cook has been having problems, the Duke is confused over some strange talisman and on top of all that, poor lad Romeo in Varrock has girlfriend problems.`,
            ],
            options => titled(WHICH, offer(player, EASY)),
        ],
        `I'm a thinker rather than fighter, anything skill oriented?`,
        [
            player => [face, `I'm a thinker rather than fighter, anything skill orientated?`],
            local => [
                face,
                `Skills play a big part when you want to progress in knowledge throughout RuneScape. I know of a few skill-related quests that can get you started.`,
            ],
            local => [face, `You may be able to help out Fred the farmer who is in need of someones crafting expertise.`],
            local => [face, `Or, there's always Doric the dwarf who needs an errand running for him?`],
            options => titled(WHICH, offer(player, skilled(player))),
        ],
        `I want to do all kinds of things, do you know of anything like that?`,
        [
            player => [face, `I want to do all kinds of things, do you know of anything like that?`],
            local => [face, `Of course I do. RuneScape is a huge place you know, now let me think...`],
            local => [face, `Hetty the witch in Rimmington might be able to offer help in the ways of magical abilities..`],
            local => [face, `Also, pirates are currently docked in Port Sarim, Where pirates are, treasure is never far away...`],
            local => [face, `Or you could go help out Ernest who got lost in Draynor Manor, spooky place that.`],
            options => titled(WHICH, offer(player, ALL_KINDS)),
        ],
        ...ANOTHER_TIME,
    ],
];

const HOW_ARE_YOU: DialogueTree = [
    player => [face, `How are you today?`],
    local => [face, `Aye, not too bad thank you. Lovely weather in RuneScape this fine day.`],
    player => [face, `Weather?`],
    local => [face, `Yes weather, you know.`],
    local => [
        face,
        `The state or condition of the atmosphere at a time and place, with respect to variables such as temperature, moisture, wind velocity, and barometric pressure.`,
    ],
    player => [face, `...`],
    local => [face, `Not just a pretty face eh? Ha ha ha.`],
];

const SHOE_LACE: DialogueTree = [
    player => [face, `Your shoe lace is untied.`],
    local => [Mood.angry, `No it's not!`],
    player => [face, `No you're right. I have nothing to back that up.`],
    local => [Mood.angry, `Fool! Leave me alone!`],
];

const HAIRCUT: DialogueTree = [
    player => [face, `Where can I get a haircut like yours?`],
    local => [face, `Yes, it does look like you need a hairdresser.`],
    player => [face, `Oh thanks!`],
    local => [face, `No problem. The hairdresser in Falador will probably be able to sort you out.`],
    local => [face, `The Lumbridge general store sells useful maps if you don't know the way.`],
];

const WHATS_UP: DialogueTree = [
    player => [face, `What's up?`],
    local => [face, `I assume the sky is up..`],
    player => [face, `You assume?`],
    local => [face, `Yeah, unfortunately I don't seem to be able to look up.`],
];

const STICK: DialogueTree = [
    player => [face, `Can I buy your stick?`],
    local => [Mood.angry, `It's not a stick! I'll have you know it's a very powerful staff!`],
    player => [face, `Really? Show me what it can do!`],
    local => [face, `Um..It's a bit low on power at the moment..`],
    player => [face, `It's a stick isn't it?`],
    local => [face, `...Ok it's a stick.. But only while I save up for a staff. Zaff in Varrock square sells them in his shop.`],
    player => [face, `Well good luck with that.`],
];

const FREE_STUFF: DialogueTree = [
    player => [face, `Do you have anything of value which I can have?`],
    local => [face, `Are you asking for free stuff?`],
    player => [face, `Well... er... yes.`],
    local => [face, `No I do not have anything I can give you. If I did have anything of value I wouldn't want to give it away.`],
];

const whereAmI = (player: Player): DialogueTree => [
    player => [Mood.quiz, `Where am I?`],
    local => [face, `This is the town of Lumbridge my friend.`],
    options => [
        `How are you today?`,
        HOW_ARE_YOU,
        `Do you know of any quests I can do?`,
        quests(player),
        `Your shoe lace is untied.`,
        SHOE_LACE,
    ],
];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const anyQuests = [`Are there any quests I can do here?`, quests(player)];
    const sets = [
        [
            `Where am I?`,
            whereAmI(player),
            `How are you today?`,
            HOW_ARE_YOU,
            ...anyQuests,
            `Where can I get a haircut like yours?`,
            HAIRCUT,
        ],
        [`What's up?`, WHATS_UP, ...anyQuests, `Can I buy your stick?`, STICK],
        [`Do you have anything of value which I can have?`, FREE_STUFF, ...anyQuests, `Can I buy your stick?`, STICK],
        [`Where am I?`, whereAmI(player), `How are you today?`, HOW_ARE_YOU, ...anyQuests, `Your shoe lace is untied.`, SHOE_LACE],
    ];
    const set = sets[randomBetween(0, sets.length - 1)];
    await dialogue([player, { npc, key: 'local' }], [local => [Mood.happy, `Hello there, can I help you?`], options => set]);
};

export default {
    pluginId: 'rs:donie_and_gee',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: ['rs:donie', 'rs:gee'],
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
