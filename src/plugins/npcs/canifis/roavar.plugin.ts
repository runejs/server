import { questProgressOf, questStageReached } from '@engine/action/hook/hook-filters';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { coinsHeld, payCoins } from '@plugins/travel/fare';

/**
 * Roavar, the innkeeper of the Hair of the Dog in Canifis. He keeps no shop: Trade buys a pint of Moonlight Mead for five coins, as
 * his talk does. The words are the OSRS wiki's Transcript:Roavar as it stood in October 2025 (rev 15010092), before The Blood
 * Moon Rises rewrote what he says of the temple; Lost City 377's werewolfinnkeeper.rs2 has the same but for two half lines it
 * lost. The moods, and what Trade says to who cannot pay, are the script's. Not here: the pickled brain he sells during Creature of
 * Fenkenstrain, which comes with that quest.
 */
const MEAD = 'rs:moonlight_mead';
const PRICE = 5;
const VAMPIRE_SLAYER = 'rs:vampire_slayer';

const pour = async (player: Player, npc: Npc): Promise<void> => {
    payCoins(player, PRICE);
    giveOrDrop(player, { itemId: gameId(MEAD), amount: 1 });
    await dialogue([player, { npc, key: 'roavar' }], [roavar => [Mood.neutral, `Here ya go pal. Enjoy!`]]);
};

const trade: npcInteractionActionHandler = async ({ player, npc }) => {
    if (coinsHeld(player) < PRICE) {
        player.sendMessage('You do not have enough gold to buy a beer.');
        return;
    }
    await pour(player, npc);
};

const theVillage: DialogueTree = [
    player => [Mood.neutral, `Tell me about this village.`],
    roavar => [
        Mood.confused,
        `You want to know about Canifis? I dunno why, not a lot happens here. We're just your typical everyday down at earth werewolf folk, after all...`,
    ],
    player => [Mood.quiz, `So... everyone here is a werewolf?`],
    roavar => [Mood.happy, `Yep. We are as Zamorak made us!`],
    player => [Mood.quiz, `You mentioned Zamorak...`],
    roavar => [
        Mood.neutral,
        `Yeah, he's great isn't he? Every year we hold a big festival to give thanks to Zamorak for keeping us well fed and happy here.`,
    ],
    roavar => [
        Mood.neutral,
        `I hear over in the West they worship Saradomin, but I dunno why! What's he ever done to help out us werewolves, huh?`,
    ],
    roavar => [
        Mood.neutral,
        `I hear he has all these crazy followers who say things like we shouldn't kill people and eat them! What's up with that?`,
    ],
    player => [Mood.quiz, `...So when is this festival?`],
    roavar => [
        Mood.sad,
        `Aaaah, not for a good few months yet. Come and ask me again nearer to the time, I'll keep some extra meat and mead back from the rest for ya pal.`,
    ],
];

const morytania = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Tell me about the land of Morytania.`],
    roavar => [
        Mood.neutral,
        `Well, I don't know what to tell you really... This village is called Canifis and lies on the border between Morytania and Misthalin... so we're kind of on the front line if those Saradominists to the west ever decide to`,
    ],
    roavar => [Mood.neutral, `attack us... South East of here is the castle of Lord Drakan, our master.`],
    player => [Mood.quiz, `Lord Drakan? Who is that?`],
    roavar => [
        Mood.neutral,
        `Ahhh... you must be new to these parts if you haven't heard of Lord Drakan! He's the lord of this land, and we all pledge allegiance to him.`,
    ],
    roavar => [
        Mood.neutral,
        `In return for our allegiance, and the tithe of course, he keeps our land safe from any invaders and the Saradominists who want to kill us all.`,
    ],
    player => [Mood.quiz, `Tithe? What do you mean?`],
    roavar => [
        Mood.neutral,
        `Ah, well, in return for his protection, we have to give Lord Drakan a share of blood every week. If we don't have any to spare from our hunts, then we need to pick a member of the village to give their life in return`,
    ],
    roavar => [Mood.neutral, `for the blood so that the tithe is fulfilled.`],
    player => [Mood.shock, `You mean you kill someone you know in order to meet the tithe???`],
    roavar => [
        Mood.neutral,
        `That's right, but only if we haven't managed to get enough spare blood from our hunts. It's kind of severe if you look at it that way, but frankly, I think the price is fair in return for his protection and his tolerance of`,
    ],
    roavar => [
        Mood.neutral,
        `our village. He could probably kill us all if he wanted us gone, so keeping on his good side is worth the sacrifice to us. Lucky we're not human really!`,
    ],
    player => [Mood.confused, `Why's that?`],
    roavar => [
        Mood.neutral,
        questStageReached(questProgressOf(player, VAMPIRE_SLAYER), 'complete')
            ? `He hates humans! Apparently long ago his brother Draynor was trapped in Misthalin and lost much of his powers, and was recently killed by some human!`
            : `He hates humans! Apparently his brother Draynor is trapped in Misthalin, and adventurous little human wannabe-heroes keep trying to kill him!`,
    ],
    roavar => [
        Mood.neutral,
        `Man, I'd hate to be a human around here, that's for sure. Drakan would really enjoy hunting them down and killing them!`,
    ],
    player => [Mood.shock, `Uh... thanks for the info...`],
];

const shopkeepers: DialogueTree = [
    player => [Mood.neutral, `Tell me about the shopkeepers here.`],
    roavar => [Mood.quiz, `Hmmm? Why, who did you want to hear the gossip about?`],
    options => [
        `Sbott the Tanner.`,
        [
            player => [Mood.quiz, `Tell me what you know about Sbott the Tanner.`],
            roavar => [
                Mood.neutral,
                `Hey, I won't hear a word said bad about that guy! He's an honest and hard-working wolf if I ever met one! He charges a lot for his job, but he's one of the best tanners I've ever seen - and I'm over four hundred`,
            ],
            roavar => [Mood.neutral, `years old! You need stuff tanning, I recommend him!`],
        ],
        `Rufus the food seller.`,
        [
            player => [Mood.quiz, `Know anything interesting about Rufus the food seller?`],
            roavar => [
                Mood.neutral,
                `Ah yeah... good old Rufus... He's kind of getting on in years and doesn't like to come out of his wolf form so often, but let me tell you this: that guy is a hunter through and through. You seen how much food he`,
            ],
            roavar => [
                Mood.neutral,
                `catches a day? That takes real dedication! Some of the young pups think just because a wolf has a bit of grey in his fur then he's past it, but I've seen him put those pups to shame in a hunt! He's a real inspiration to us`,
            ],
            roavar => [Mood.neutral, `all!`],
        ],
        `Barker the clothes seller.`,
        [
            player => [Mood.quiz, `Got anything to share about Barker the clothes seller?`],
            roavar => [
                Mood.neutral,
                `Eh, I don't like the guy much, but you can't knock the quality of his stock. They're some fine quality threads you can get yourself there.`,
            ],
            player => [Mood.quiz, `What's wrong with him?`],
            roavar => [
                Mood.neutral,
                `Eh... I can't really tell you to be honest. Something about the guy just gets my hackles up everytime he opens his yap, know what I mean?`,
            ],
            player => [Mood.confused, `No, not really.`],
            roavar => [
                Mood.neutral,
                `Lucky for you. I can't really explain it, I just don't like the guy. Does great clothes though, you got to give him that.`,
            ],
        ],
        `Fidelio the general store owner.`,
        [
            player => [Mood.quiz, `I bet you have some juicy gossip about Fidelio the general store owner.`],
            roavar => [
                Mood.neutral,
                `That nut job? Oh sure, we all know about him. He was a real firebrand daredevil when he was younger, always taking risks to make himself a quick buck... he got himself caught up in the smuggling trade, sneaking over`,
            ],
            roavar => [Mood.neutral, `the border into Misthalin and pretending to be a human so he could buy exotic items to sell.`],
            player => [Mood.quiz, `Exotic items? From Misthalin? Like what?`],
            roavar => [
                Mood.neutral,
                `Oh man, you name it! Flour... buckets... tinderboxes... chisels... he could get the lot! He's been doing it so long now though, his nerves are shot.`,
            ],
            roavar => [
                Mood.neutral,
                `Nowadays he's a disgrace, he can barely string a sentence together and jumps at his own shadow. Makes you feel ashamed to be a werewolf.`,
            ],
        ],
    ],
];

const theTemple: DialogueTree = [
    player => [Mood.neutral, `Tell me about the temple to the west.`],
    roavar => [
        Mood.angry,
        `Well, I'm not old enough to remember the full story behind it, but it was a terrible day for our kingdom when it was built there.`,
    ],
    roavar => [
        Mood.angry,
        `Apparently Morytania had a once strong kingdom, with lands spreading far further west than they do today, and south into the desert, until the day when a sneak attack by the hated human forces who worship`,
    ],
    roavar => [Mood.angry, `Saradomin burned our villages and slaughtered our peoples in mass.`],
    roavar => [
        Mood.angry,
        `They then cursed the river, so that it would burn our kind should we touch it! Can you imagine??? To make an entire river poisonous to us???`,
    ],
    roavar => [
        Mood.angry,
        `Luckily they seem to have calmed down somewhat recently, and tend to stay on their side of the river... but the wrong they have done my people will never be forgotten, and will never be forgiven. What is worse is`,
    ],
    roavar => [
        Mood.angry,
        `that they then had the nerve to build that gigantic statue on the river mouth to mock the slaughter of our people and the poisoning of our river! I can understand Lord Drakan's hatred for them even if I do not share`,
    ],
    roavar => [Mood.angry, `it to his extent.`],
    player => [Mood.confused, `So you hate humans too?`],
    roavar => [Mood.neutral, `Absolutely! If I ever met one I would gobble him up where he stands! And then chew the bones for dessert!`],
    player => [Mood.shock, `...Um, okay, thanks, bye.`],
];

const story: DialogueTree = [
    player => [Mood.quiz, `Can I hear a story?`],
    roavar => [Mood.neutral, `A story??? Heh, well the only one I can think of right now is one my dear old mammy told me as a pup...`],
    roavar => [Mood.neutral, `Now how did it go... Ah yes!`],
    roavar => [
        Mood.neutral,
        `Once upon a time a brave young wolf was walking through a forest, when he came upon a human dressed all in red. 'Aha!' he thought to himself, 'Here's a nice easy meal!' But the human talked to him, and as he was`,
    ],
    roavar => [Mood.neutral, `always taught to be a polite wolf, he spoke back to it.`],
    roavar => [
        Mood.neutral,
        `Well, this cunning human told him that there was a better meal that would not run away in a house in the woods. As the brave young wolf could see that this human was not fully grown, he figured maybe he'd`,
    ],
    roavar => [
        Mood.neutral,
        `better get a better meal at this house, so he ran as fast as his paws could carry him to the house the human told him about... inside he found an old human lying in bed, and although the meat was a little tough, as the`,
    ],
    roavar => [
        Mood.neutral,
        `human was older than he thought, he had a good meal and decided to sleep it off in the house for awhile. He had not been asleep long though, when he was woken by a knocking at the door. The human in red had followed`,
    ],
    roavar => [
        Mood.neutral,
        `him to the house! Suspecting a human trap, the brave young wolf put on the old humans clothes and jumped into the bed, so that he could pretend to be human and escape from this terrible trap! Well now, this human`,
    ],
    roavar => [
        Mood.neutral,
        `dressed in red came into the house, and pretended to believe the brave wolf was really a human, and began to talk to him. But then the human started asking strange questions of the wolf, because the human knew that it`,
    ],
    roavar => [
        Mood.neutral,
        `was not a human at all! The brave young wolf decided to try and escape, for it was only a young human, and not very strong, so the brave young wolf said he would eat the human if they did not let him escape! As he said`,
    ],
    roavar => [
        Mood.neutral,
        `this however, the human in red shouted out at him: 'Aha! You are a wolf!' and as the human shouted this another bigger human ran into the room from outside! This bigger human was much stronger and was`,
    ],
    roavar => [Mood.neutral, `carrying an axe, and the poor young wolf died in this terrible trap made for him by the humans.`],
    roavar => [Mood.quiz, `And do you know what the moral of this story is?`],
    player => [Mood.confused, `Um... no, not really.`],
    roavar => [
        Mood.neutral,
        `It's 'Never trust humans' of course! My dear old mammy told me that story when I was a pup, and I'm still alive and well to tell it to you today!`,
    ],
    roavar => [Mood.happy, `Pretty good story huh?`],
    player => [Mood.confused, `Um... yeah. It was great. Really.`],
];

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'roavar' }];
    let wantsBeer = false;
    const heard = await dialogue(participants, [
        player => [Mood.happy, `Hello there!`],
        roavar => [Mood.happy, `Greetings traveller. Welcome to 'The Hair Of The Dog' Tavern. What can I do you for?`],
        options => [
            `Can I buy a beer?`,
            [
                player => [Mood.quiz, `Can I buy a beer?`],
                roavar => [
                    Mood.happy,
                    `Well that's my speciality! The local brew's named 'Moonlight Mead' and will set you back 5 gold. Whaddya say? Fancy a pint?`,
                ],
                options => [
                    `Yes please.`,
                    [player => [Mood.happy, `Yes please.`], execute(() => (wantsBeer = true))],
                    `Actually, no thanks.`,
                    [
                        player => [Mood.neutral, `Actually, no thanks.`],
                        roavar => [Mood.neutral, `Eh, suit yourself. You're missing out on a genuine taste experience.`],
                    ],
                ],
            ],
            `Can I hear some gossip?`,
            [
                player => [Mood.quiz, `Can I hear some gossip?`],
                roavar => [
                    Mood.quiz,
                    `Well, I dunno... The village is kind of on the fringe out here, I dunno how up to date the stuff I hear about is...`,
                ],
                options => [
                    `Tell me about this village.`,
                    theVillage,
                    `Tell me about the land of Morytania.`,
                    morytania(player),
                    `Tell me about the shopkeepers here.`,
                    shopkeepers,
                    `Tell me about the temple to the West.`,
                    theTemple,
                ],
            ],
            `Can I hear a story?`,
            story,
            `Nothing thanks.`,
            [
                player => [Mood.quiz, `Nothing thanks.`],
                roavar => [Mood.confused, `...I don't know why you talked to me if you don't want anything then...`],
            ],
        ],
    ]);
    if (!heard || !wantsBeer) {
        return;
    }
    if (coinsHeld(player) >= PRICE) {
        await pour(player, npc);
        return;
    }
    await dialogue(participants, [
        player => [Mood.sad, `I don't have the money on me right now though... can I start a tab?`],
        roavar => [Mood.angry, `You see that sign behind me there?`],
        player => [
            Mood.confused,
            `The one that says; 'Please Do Not Ask For Credit As Being Attacked By A Large Angry Werewolf Inn Keeper Often Offends'?`,
        ],
        roavar => [Mood.angry, `Bingo.`],
    ]);
};

const hook = { type: 'npc_interaction', npcs: 'rs:roavar', walkTo: true, priority: -20, mayPass: true } as const;

export default {
    pluginId: 'rs:roavar',
    hooks: [
        { ...hook, options: 'talk-to', handler: talk },
        { ...hook, options: 'trade', handler: trade },
    ],
} satisfies ContentPlugin;
