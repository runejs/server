import { canAffordSkillcape, hasRoomForSkillcape, isMaster, sellSkillcape } from '@plugins/items/capes/skillcape-sale';
import { Mood } from '@plugins/quests/mesanim';
import { give, hasRoom, ownsTool, placeOf } from './gifts';
import { ICONS, type Talk, box, goodbye, player, tutor } from './talk';

/** Wilfred, among the trees south of Lumbridge's furnace. */

/** "A bronze axe and a tinderbox, provided they do not already have them" (Jagex, October 2006). TU-2: the lines. */
const axe = async (talk: Talk): Promise<void> => {
    if (ownsTool(talk.player, 'axe')) {
        return;
    }
    if (!hasRoom(talk.player)) {
        await talk.say(tutor("I'd give you an axe to chop trees with but you don't have room in your inventory."));
        return;
    }
    give(talk.player, 'rs:bronze_axe');
    await talk.say(tutor("As you're already here, have an axe so that you can chop the trees around me."));
};

const tinderbox = async (talk: Talk): Promise<void> => {
    if (!placeOf(talk.player, 'rs:tinderbox') && hasRoom(talk.player)) {
        give(talk.player, 'rs:tinderbox');
        await talk.say(tutor("Ah, you've lost your tinderbox have you? Have another!"));
    }
};

/** TU-2. */
const basics = async (talk: Talk): Promise<void> => {
    await talk.say(
        player('Can you teach me the basics of Woodcutting and Firemaking, please?'),
        box(ICONS.trees, 'Of course... look for this icon on your minimap to find areas of trees.'),
    );
    await axe(talk);
    await talk.say(
        tutor('When you see a likely looking tree, appreciate its beauty, then simply click on it to chop it down.'),
        tutor(
            "When you have a full inventory of logs, you have a choice. You can take it to the bank, there's one on the roof of the castle in Lumbridge, or you can burn them.",
        ),
        box(
            ICONS.bank,
            'To find a bank, look for this symbol on your minimap after climbing the stairs of the Lumbridge Castle to the top. There are banks all over the world with this symbol.',
        ),
    );
    await tinderbox(talk);
    await talk.say(
        tutor(
            'Click on your tinderbox, then click on one of the logs in your inventory, this will attempt to light a fire that you can use for cooking.',
        ),
    );
};

/** TU-2. */
const tips = async (talk: Talk): Promise<void> => {
    await talk.say(player('I already know a bit about Woodcutting and Firemaking, any tips?'));
    await axe(talk);
    await talk.say(
        tutor('Choose carefully where and what you chop, you can get different trees in different places throughout the land.'),
        tutor(
            "Make sure you hang on to your logs, don't throw them away as you can get valuable firemaking experience from them! Look out for other things too...",
        ),
        tutor(
            "Watch out for the tree spirits, they really don't like you chopping trees, they can really do some damage if you're not paying attention...",
        ),
        tutor("Yes, you'll need lots of logs if you want to be a good fletcher. Talk to the ranging tutor for more information."),
    );
};

/** TU-2. */
const advanced = async (talk: Talk): Promise<void> => {
    await talk.say(player('Any advice for an advanced woodcutter?'));
    await axe(talk);
    await talk.say(
        tutor(
            "As you get better and better you'll find that you can chop trees such as Maple and Yew! These are very good for firemaking.",
        ),
        tutor("Of course, they're also very useful for fletching."),
        tutor(
            "Also, look out for birds' nests, you never know what our feathered friends have been collecting. Jewellery and Clue scrolls maybe?",
        ),
    );
};

type Topic = (talk: Talk) => Promise<void>;

/** TU-1. */
const oakAndWillow: Topic = talk =>
    talk.say(
        box(
            'rs:logs',
            "Almost every tree can be chopped down. Normal logs will be produced by chopping 'Trees' and Oak logs will come from chopping 'Oak Trees'. You can find Oak trees in amongst normal trees scattered about the lands.",
        ),
        box(
            'rs:willow_logs',
            "Willow trees will yield willow logs. You'll find willows like to grow near water, you can find some south of Draynor.",
        ),
    );
const mapleAndYew: Topic = talk =>
    talk.say(
        box(
            'rs:maple_logs',
            "Maple logs can be gleaned from Maple trees. You'll usually find Maple trees standing alone amongst other trees.",
        ),
        box(
            'rs:yew_logs',
            'Yew trees are few and far between. We do our best to cultivate them. Look for the tree icon on your minimap to find rare trees. Try North of Port Sarim.',
        ),
    );
const magicAndOthers: Topic = talk =>
    talk.say(
        box(
            'rs:magic_logs',
            'Magic trees are... magic. A difficult wood to work with, but worth it for the rewards. Find them in the areas south of Seers village or on the East side of the Mage Arena.',
        ),
        tutor('Hollow trees can be found in the Haunted Woods east of Canifis, but be careful of the leeches.'),
    );
const axes: Topic = talk =>
    talk.say(
        box(
            'rs:bronze_axe',
            'Bronze axes are easy to get, simply go visit Bob in his shop in Lumbridge, or talk to me if you have mislaid yours.',
        ),
        tutor(
            "As you progress in your combat skill you will find you can wield your woodcutting axe as a weapon, it's not very effective, but it frees up a slot for another log.",
        ),
        box(
            'rs:steel_axe',
            "As your woodcutting skill increases you will find yourself able to use better axes to chop trees faster.... anything up to steel you can buy from Bob's axe shop.",
        ),
        box(
            'rs:rune_axe',
            'Rune axes can be player made with very high level smithing and mining. They can also be obtained through killing one of the fearsome tree spirits, though this is very rare.',
        ),
    );

const treesAndAxes: Topic = async talk => {
    await talk.say(player('Tell me about different trees and axes.'));
    for (;;) {
        const topic = await talk.ask<Topic | null>([
            ['Oak and Willow', oakAndWillow],
            ['Maple and Yew', mapleAndYew],
            ...(talk.level('woodcutting') >= 29 ? ([['Magic and other trees', magicAndOthers]] as const) : []),
            ['Axes', axes],
            ['Go back to teaching', null],
        ]);
        if (!topic) {
            return;
        }
        await topic(talk);
    }
};

/** Without OSRS's later perk, "increases your chance of finding bird's nests". The menu's row TU-1, his answer TU-2. */
const cape: Topic = talk =>
    talk.say(
        player("What is that cape you're wearing?"),
        tutor('This is a Skillcape of Woodcutting. Only a person who has achieved the highest possible level in a skill can wear one.'),
    );

/** The Skillcape of Woodcutting, his to sell since 18 October 2006 (Capes of Achievement). TU-2, less the perk. */
const sellCape: Topic = async talk => {
    await talk.say(
        tutor(
            "Wow! It's not often I meet somebody as accomplished as you in Woodcutting! Perhaps you should become the tutor, instead of me! Seeing as you're so skilled, maybe you are interested in buying a Skillcape of Woodcutting?",
            Mood.happy,
        ),
    );
    const interested = await talk.ask([
        ['No, thanks.', false],
        ['Yes, please', true],
    ]);
    if (!interested) {
        await talk.say(player('No, thanks.'), tutor('Ok, come back to me if you change your mind.'));
        return;
    }
    await talk.say(
        player('Yes, please'),
        tutor("Anybody who has spent as much time cutting trees as you deserves the right to own one. That'll be 99000 coins, please."),
    );
    const pays = await talk.ask([
        ["99000! That's too rich for me.", false],
        ['No problem.', true],
    ]);
    if (!pays) {
        await talk.say(
            player("99000! That's too rich for me."),
            tutor("Well go chop down a few mahogany trees and sell the timber; then you'll be able to afford one."),
        );
        return;
    }
    await talk.say(player('No problem.'));
    if (!canAffordSkillcape(talk.player)) {
        await talk.say(player("But, unfortunately, I don't have enough money with me."), tutor('Well come back and see me when you do.'));
        return;
    }
    if (!hasRoomForSkillcape(talk.player)) {
        await talk.say(tutor(CAPE_NEEDS_ROOM));
        return;
    }
    sellSkillcape(talk.player, 'woodcutting', 'rs:woodcutting_hood');
    await talk.say(tutor('Excellent! Wear that cape with pride my friend.', Mood.happy));
};

/** UNVERIFIED (TU-2): the head chef's words for a full pack; neither Wilfred's nor Harlan's own are in a source. */
export const CAPE_NEEDS_ROOM =
    "Unfortunately all Skillcapes are only available with a free hood, it's part of a skill promotion deal; buy one get one free, you know. So you'll need to free up some inventory space before I can sell you one.";

export const woodsmanTutor = async (talk: Talk): Promise<void> => {
    if (isMaster(talk.player, 'woodcutting')) {
        await sellCape(talk);
        return;
    }
    for (;;) {
        const topic = await talk.ask<Topic>([
            talk.byLevel<readonly [string, Topic]>('woodcutting', [
                [1, ['Can you teach me the basics of Woodcutting and Firemaking, please?', basics]],
                [20, ['I already know a bit about Woodcutting and Firemaking, any tips?', tips]],
                [29, ['Any advice for an advanced woodcutter?', advanced]],
            ]),
            ...(talk.level('woodcutting') >= 19 ? ([['Tell me about different trees and axes.', treesAndAxes]] as const) : []),
            ["What is that cape you're wearing?", cape],
            ['Goodbye.', goodbye],
        ]);
        await topic(talk);
        if (topic !== tips && topic !== advanced && topic !== treesAndAxes) {
            return;
        }
    }
};
