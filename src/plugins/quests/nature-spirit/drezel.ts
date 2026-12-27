import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { SICKLE, Stage, reach, stageOf, stepsOn } from './stages';
import { type Star, flies } from './stars';

/** Drezel by the monuments, once the Salve is safe: Lost City 377's drezel.rs2. UNVERIFIED (CQ-113), all of it. */
const FOOD = ['rs:meat_pie:0', 'rs:apple_pie:0'] as const;
const PIES = 3;
/** human_pray and human_casting. */
const PRAYS = { id: 645, delay: 30 };
const CASTS = { id: 811, delay: 30 };
const STAR: Star = { height: 32, landsAt: 32, delay: 30, slope: 90, flight: 50 };
const BLESSING = { id: 259, height: 0, delay: 30 };

const begins = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Yes, I'm sure.`],
    drezel => [
        Mood.neutral,
        `That's great! Many thanks! Now then, please be aware of the Ghasts, you cannot attack them, only Filliman knew how to take them on.`,
    ],
    drezel => [Mood.neutral, `Just run from them if you can. If you start to get lost, try to make your way back to the temple.`],
    execute(() => {
        if (stageOf(player) === Stage.notStarted) {
            reach(player, Stage.started);
            FOOD.forEach(pie => Array.from({ length: PIES }, () => giveOrDrop(player, { itemId: gameId(pie), amount: 1 })));
        }
    }),
    items => [...FOOD, `The cleric hands you some food.`],
    drezel => [
        Mood.neutral,
        `Please take this food to Filliman, he'll probably appreciate a bit of cooked food. Now, he's never revealed where he lives in the swamps but I guess he'd be to the south, search for him won't you?`,
    ],
    player => [Mood.neutral, `I'll do my very best, don't worry, if he's in there and he's still alive I'll definitely find him.`],
];

const cannotHelp: DialogueTree = [
    player => [Mood.neutral, `Sorry, I don't think I can help.`],
    drezel => [
        Mood.neutral,
        `That's fine, I'm sure someone else will be along shortly who can. Now, if you will excuse me, I do have some things to be getting on with.`,
    ],
];

const whoIsHe: DialogueTree = [
    player => [Mood.neutral, `Who is this Filliman?`],
    drezel => [
        Mood.neutral,
        `Filliman Tarlock is his full name and he's a druid. He lives in Mort Myre much like a hermit, but there's many a traveller who he's helped.`,
    ],
    drezel => [
        Mood.happy,
        `Most people that come this way tell stories of when they were lost and paths that just seemed to 'open up' before them! I think it was Filliman Tarlock helping out.`,
    ],
    leadTo(() => questions()),
];
const whereIsMortMyre: DialogueTree = [
    player => [Mood.neutral, `Where's Mort Myre?`],
    drezel => [
        Mood.neutral,
        `Mort Myre is a decayed and dangerous swamp to the south east of here. It was once a beautiful forest but has since become filled with vile emanations from within Morytania.`,
    ],
    drezel => [
        Mood.neutral,
        `The swamp decays everything. We put a fence around\nit to stop unwary travellers going in. Anyone who dies in\nthe swamp is forever cursed to haunt it as a Ghast.\nGhasts attack travellers, turning food to rotten filth.`,
    ],
    leadTo(() => questions()),
];
const FILLIMAN_KNEW = `Filliman knew how to tackle them, but I've not heard from him in a long time. Ghasts, when they attack, will devour any food you have. If you have no food, they'll draw their nourishment from you!`;
const whatIsAGhast: DialogueTree = [
    player => [Mood.neutral, `What's a ghast?`],
    drezel => [
        Mood.neutral,
        `A Ghast is a poor soul who died in Mort Myre. They're undead of a special class, they're untouchable as far as I'm aware!`,
    ],
    drezel => [Mood.neutral, FILLIMAN_KNEW],
    leadTo(() => questions()),
];

const asksOnceMore = (): DialogueTree => {
    const menu = titled(`Accept Quest to look for Filliman?`, [
        `Yes, I'm sure.`,
        [leadTo(begins)],
        `Who is this Filliman?`,
        whoIsHe,
        `Where's Mort Myre?`,
        whereIsMortMyre,
        `What's a Ghast?`,
        whatIsAGhast,
        `Sorry, I don't think I can help.`,
        cannotHelp,
    ]);
    return [
        player => [Mood.neutral, `Yes, I'll go and look for him.`],
        drezel => [Mood.neutral, `That's great, but it is very dangerous. Are you sure you want to do this?`],
        options => menu,
    ];
};

const questions = (): DialogueTree => [
    options => [
        `Who is this Filliman?`,
        whoIsHe,
        `Where's Mort Myre?`,
        whereIsMortMyre,
        `What's a Ghast?`,
        whatIsAGhast,
        `Yes, I'll go and look for him.`,
        [leadTo(asksOnceMore)],
        `Sorry, I don't think I can help.`,
        cannotHelp,
    ],
];

const notStarted: DialogueTree = [
    drezel => [Mood.neutral, `Greetings again adventurer. How go your travels in Morytania? Is it as evil as I have heard?`],
    options => [
        `Well, I'm going to look around a bit more.`,
        [
            player => [Mood.neutral, `Well, I'm going to look around a bit more.`],
            drezel => [Mood.neutral, `Well, that sounds like a good idea. Don't get into any trouble though!`],
        ],
        `Is there anything else interesting to do around here?`,
        [
            player => [Mood.quiz, `Is there anything else interesting to do around here?`],
            drezel => [
                Mood.neutral,
                `Well, not a great deal... but there is something you could do for me if you're interested. Though it is quite dangerous.`,
            ],
            options => [
                `Sorry, not interested...`,
                [player => [Mood.neutral, `Sorry, not interested.`], drezel => [Mood.neutral, `Well, I understand. You must be busy.`]],
                `Well, what is it, I may be able to help?`,
                [
                    player => [Mood.neutral, `Well, what is it, I may be able to help?`],
                    drezel => [
                        Mood.neutral,
                        `There's a man called Filliman who lives in Mort Myre, I wonder if you could look for him? The swamps of Mort Myre are dangerous though, they're infested with Ghasts!`,
                    ],
                    leadTo(questions),
                ],
            ],
        ],
    ],
];

const asksAgain = (player: Player): DialogueTree => [
    options => [
        `Where should I look for Filliman Tarlock again?`,
        [
            player => [Mood.neutral, `Where should I look for Filliman Tarlock again?`],
            drezel => [
                Mood.neutral,
                `Search to the south of Mort Myre. Remember that he's a druid so he can conceal himself within nature quite well. My guess is that he lives in the southern area of the swamp, though he could be anywhere.`,
            ],
            leadTo(asksAgain),
        ],
        `Explain to me what a Ghast is again.`,
        [
            player => [Mood.neutral, `Explain to me what a Ghast is again.`],
            drezel => [
                Mood.neutral,
                `A Ghast is a poor soul who died in Mort Myre. They're undead of a special class, they're untouchable apart from with special druidic items.`,
            ],
            drezel => [Mood.neutral, FILLIMAN_KNEW],
            leadTo(asksAgain),
        ],
        `What's the story with Mort Myre?`,
        [
            player => [Mood.neutral, `What's the story with Mort Myre?`],
            drezel => [
                Mood.neutral,
                `Mort Myre was once a beautiful forest by the name of Humblethorn until the evil denizens of Morytania descended. Now their evil emanations have putrified and diseased the forest into a decaying swamp of death.`,
            ],
            leadTo(asksAgain),
        ],
        `What's the story with Filliman Tarlock?`,
        [
            player => [Mood.neutral, `What's the story with Filliman Tarlock?`],
            drezel => [
                Mood.neutral,
                `Filliman is a druid of some considerable power. He helped many people in Morytania escape when the evil descended upon the land. His knowledge of plants and nature was exceptional.`,
            ],
            drezel => [
                Mood.neutral,
                `But one day, he was betrayed by some of the people who he had tried to help. This naturally made him more careful when dealing with strangers again and so, instead of showing himself, he would follow them.`,
            ],
            drezel => [
                Mood.neutral,
                `He would follow them at a distance and make the path clear for them, showing them to the temple and to salvation. Saradomin bless him! He is a good man.`,
            ],
            leadTo(asksAgain),
        ],
        `Ok, thanks.`,
        [player => [Mood.neutral, `Ok, thanks`], drezel => [Mood.neutral, `Many thanks to you, ${player.displayName}!`]],
    ],
];

const lookingForHim: DialogueTree = [
    player => [Mood.neutral, `Hello again!`],
    drezel => [Mood.neutral, `Have you managed to find Filliman yet?`],
    player => [Mood.neutral, `No not yet.`],
    drezel => [Mood.neutral, `Please go and look for him, I would appreciate it!`],
    leadTo(asksAgain),
];

const asksForBlessing: DialogueTree = [
    player => [
        Mood.neutral,
        `Hello again! I'm helping Filliman, he plans to become a nature spirit. I have a spell to cast but first I need to be blessed. Can you bless me?`,
    ],
    drezel => [Mood.laugh, `But you haven't sneezed!`],
    player => [Mood.laugh, `You're so funny!`],
    player => [Mood.angry, `But can you bless me?`],
    drezel => [Mood.neutral, `Very well my friend, prepare yourself for the blessings of Saradomin. Here we go!`],
];
const isBlessed: DialogueTree = [
    drezel => [
        Mood.neutral,
        `There you go my friend, you're now blessed. It's funny, now I look at you, there seems to be something of the faith about you. Anyway, good luck with your quest!`,
    ],
    player => [Mood.happy, `Many thanks!`],
];

const hasTold = (count: number, left: string): DialogueTree => [
    player => [Mood.neutral, `Hiya, I'm a mighty Ghast killer! I've killed ${count} so far!`],
    drezel => [Mood.neutral, `That's great! How many did Filliman ask you kill?`],
    player => [Mood.neutral, `He asked me to kill 3!`],
    drezel => [Mood.neutral, left],
];

const withoutSickle: DialogueTree = [
    player => [
        Mood.neutral,
        `Hi again. Filliman has turned into the Nature Spirit. I now need to get a silver sickle so that I can try and defeat the Ghasts. Do you know where I could get something like that?`,
    ],
    drezel => [
        Mood.neutral,
        `Well, let me think now. Aha, yes, if you're making something from silver, you'll more than likely need a mould, most crafting shops sell them, you could get one from Al Kharid.`,
    ],
    drezel => [Mood.neutral, `You can mine silver from a silver rock, you can find some on the way to Al Kharid.`],
];
const withSickle: DialogueTree = [
    player => [
        Mood.neutral,
        `Hi again. Filliman has turned into the Nature Spirit. I've just gotten the Silver sickle that he asked me to get. He says he's going to bless it!`,
    ],
    drezel => [Mood.neutral, `Well, that's great! You'd best take it to him then with all haste!`],
];

/** His word at each stage. */
const TALKS: Record<number, DialogueTree> = {
    [Stage.notStarted]: notStarted,
    [Stage.started]: lookingForHim,
    [Stage.enteredSwamp]: lookingForHim,
    [Stage.onlyMoans]: [
        player => [Mood.neutral, `I've found Filliman and you should prepare for some sad news.`],
        drezel => [Mood.neutral, `You mean... he's dead?`],
        player => [
            Mood.neutral,
            `Well, er sort of. I got to his camp and I encountered a spirit of some kind. I don't think it was a Ghast, it tried to communicate with me, but made no sense, it was all 'ooooh' this and 'oooh' that.`,
        ],
        drezel => [
            Mood.neutral,
            `Hmmm, that's very interesting, I seem to remember Father Aereck in Lumbridge and his predecessor Father Urhney having a similar issue. Though this is probably not related to your problem.`,
        ],
        drezel => [
            Mood.neutral,
            `I will pray that it wasn't the spirit of my friend Filliman, but some lost soul who needs some help. Please do let me know how you get on with it.`,
        ],
    ],
    [Stage.spokeWithFilliman]: [
        player => [Mood.neutral, `I've spoken with the spirit and it is Filliman Tarlock, he's been slain.`],
        drezel => [Mood.neutral, `Oh dear, such grave news. Filliman and I used to have such lovely chats...`],
        player => [
            Mood.neutral,
            `Well, he's still quite conversational actually but he won't accept that he's dead. No matter what I say, he won't accept it.`,
        ],
        drezel => [
            Mood.neutral,
            `Hmm, it sounds like he's trapped here until he can accept that he's dead. He still see's the world as if he were in it. If he could somehow see that he is no longer here, that might just do the trick.`,
        ],
        player => [Mood.neutral, `How would I do that?`],
        drezel => [
            Mood.neutral,
            `Hmm, I've no clue really my friend, the life of a priest does not mirror your adventurous life style. I'll certainly reflect on the matter, but I'm sure you'll come up with the answer before too long.`,
        ],
    ],
    [Stage.shownMirror]: [
        player => [Mood.neutral, `Filliman wants his journal.`],
        drezel => [Mood.neutral, `He was always losing things in his camp, take a good look around.`],
    ],
    [Stage.givenJournal]: [
        player => [Mood.neutral, `Filliman has to make some plans, but I'm not sure what to do.`],
        drezel => [Mood.neutral, `Well, it sounds like he needs some help, have you tried offering to help him?`],
    ],
    [Stage.blessed]: [
        drezel => [Mood.happy, `How's life been treating you since you got blessed?`],
        player => [Mood.neutral, `Not so bad!`],
        drezel => [
            Mood.happy,
            `It's funny, because when I look at you, there does seem to be something of the faith about you. Have you considered a life of service to Saradomin?`,
        ],
        player => [Mood.neutral, `I serve Saradomin in other ways.`],
        drezel => [Mood.happy, `Fair enough!`],
    ],
    [Stage.castSpell]: [
        player => [Mood.neutral, `Hello there, I've cast the spell in the swamp, but I'm not sure what to do now.`],
        drezel => [Mood.neutral, `Perhaps the nature of the spell should give some guidance here. It is a bloom spell isn't it?`],
        drezel => [
            Mood.neutral,
            `Perhaps you should harvest natures bounty? In any case, you'll need another bloom scroll, go and see Filliman, he may have another.`,
        ],
        player => [Mood.neutral, `Ok, thanks.`],
    ],
    [Stage.pickedFungus]: [
        player => [Mood.neutral, `I've picked the Fungus, but I'm not sure what to do now.`],
        drezel => [Mood.neutral, `Well, perhaps Filliman needs it? Why not show it to him.`],
    ],
    [Stage.shownFungus]: [
        player => [Mood.neutral, `I've shown Filliman the fungus, but I'm not sure what to do now?`],
        drezel => [
            Mood.neutral,
            `Well, what does he need now? Has he asked for any other things? What does it take to become a Nature Spirit?`,
        ],
    ],
    [Stage.stonesWorked]: [
        player => [Mood.neutral, `I've placed all the items and Filliman said that spell was cast. What do I do now?`],
        drezel => [Mood.neutral, `Where did he go to? Why not ask him for some help. Perhaps he went into his grotto.`],
    ],
    [Stage.enteredGrotto]: [
        player => [Mood.neutral, `I've entered Fillimans underground grotto, but I'm not sure what to do.`],
        drezel => [
            Mood.neutral,
            `Well, is there anything down there that might relate to Filliman? Perhaps if you search around you can contact him.`,
        ],
    ],
    [Stage.sickleBlessed]: [
        player => [
            Mood.neutral,
            `Hey there, Filliman blessed my silver sickle, but now I've got to kill three Ghasts, but I'm not sure how to make them appear.`,
        ],
        drezel => [Mood.neutral, `Well, did Filliman give you any special instructions on how to combat them?`],
        player => [Mood.neutral, `Only something about harvesting natures bounty... that's all!`],
        drezel => [
            Mood.neutral,
            `Well, perhaps it has something to do with the silver sickle, do you think that in blessing it, it did something special to it?`,
        ],
    ],
    [Stage.castSickle]: [
        player => [Mood.neutral, `Hey again.. I've cast the spell in the swamp, but I'm not too sure what to do now.`],
        drezel => [
            Mood.neutral,
            `Well, did anything happen when you cast the spell? If there was no effect I would keep trying. I know that Filliman always used to be able to survive in the swamp by collecting things that grow there.`,
        ],
        player => [Mood.neutral, `But nothing does grow there!`],
        drezel => [
            Mood.neutral,
            `Yes, you're right, come to think of it, that's a bit odd now isn't it? I always thought that there was something a bit odd about that man.`,
        ],
    ],
    [Stage.pickedWithSickle]: [
        player => [Mood.neutral, `Hello again. I've collected something from the swamp, but I'm not sure what to do with it?`],
        drezel => [
            Mood.neutral,
            `Hmm, did Filliman ask you to do something special with it? Perhaps it has a special purpose? I'd keep it safe until you need it though, do you have somewhere safe to keep it?`,
        ],
    ],
    [Stage.filledPouch]: [
        player => [Mood.neutral, `Hi there, I've added the blossomed things to the pouch, but I'm not sure what to do now.`],
        drezel => [Mood.neutral, `Perhaps it has some effect in the swamp? Have you tried using it?`],
    ],
    [Stage.killedOne]: hasTold(1, `So, you've got two more to kill then!`),
    [Stage.killedTwo]: hasTold(2, `So, you've got one more to kill then!`),
    [Stage.killedThree]: hasTold(3, `So, you've killed them all then! Go and tell him, I'll bet he'll be pleased.`),
};

const AFTERWARDS: DialogueTree = [
    player => [Mood.neutral, `Hi there! Filliman says I've completed the quest!`],
    drezel => [Mood.neutral, `That's fantastic, well done!`],
];

const talks = (player: Player, drezel: Npc, tree: DialogueTree): Promise<boolean> =>
    dialogue([player, { npc: drezel, key: 'drezel' }], tree);

const blesses = async (player: Player, drezel: Npc): Promise<void> => {
    if (!(await talks(player, drezel, asksForBlessing))) {
        return;
    }
    player.playAnimation(PRAYS);
    drezel.playAnimation(CASTS);
    drezel.say('Ashustru, blessidium, adverturasi, fidum!');
    if (!(await waitsThere(player, 0))) {
        return;
    }
    flies(STAR, drezel.position, player.position, player.instance, player);
    if (!(await waitsThere(player, 0))) {
        return;
    }
    player.playGraphics(BLESSING);
    if (!(await waitsThere(player, 0))) {
        return;
    }
    stepsOn(player, Stage.hasSpell, Stage.blessed);
    await talks(player, drezel, isBlessed);
};

/** For whoever has done all else with him: Priest in Peril's own talk leads here. */
export const talkToDrezelAfterwards = async (player: Player, drezel: Npc): Promise<void> => {
    const stage = stageOf(player);
    if (stage === Stage.hasSpell) {
        await blesses(player, drezel);
    } else if (stage === Stage.transformed) {
        await talks(player, drezel, player.hasItemOnPerson(SICKLE) ? withSickle : withoutSickle);
    } else {
        await talks(player, drezel, TALKS[stage] ?? AFTERWARDS);
    }
};
