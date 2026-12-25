import { ICONS, type Talk, box, goodbye, player, tutor } from './talk';

/** Cordero, in the kitchen south of Bob's axes. OSRS's text of February 2020, before it rewrote him. */

/** Raw food, its sources and an own fire TU-1; the rest TU-2, how to cook being 2009's, which has our cooking box. */
const basics = async (talk: Talk): Promise<void> => {
    await talk.say(
        player('Can you teach me the basics of cooking please?'),
        tutor('The simplest thing to cook is raw meat or fish.'),
        tutor(
            'Fish can be caught, speak to the fishing tutor south of here in the swamp. Killing cows or chickens will yield raw meat to cook too.',
        ),
        box(ICONS.range, 'When you have a full inventory of meat or fish, find a range. Look for this icon on your minimap.'),
        tutor("You can use your own fire... but it's not as effective and you'll burn more. To build a fire use a tinderbox on logs."),
        tutor(
            "Once you've found your range, click on your raw meat or fish in your inventory, then click on the cooking range. This will bring up an interface which you can right-click on to select the number to cook.",
        ),
        box(
            ICONS.bank,
            'When you have a full inventory of cooked food, drop the useless burnt food and find a bank. Look for this symbol on your minimap after climbing the stairs of the Lumbridge Castle to the top. There are numerous banks around the world, all marked with that symbol.',
        ),
    );
    if (!talk.hasDone('rs:cooks_assistant')) {
        await talk.say(
            tutor(
                "If you're interested in quests, I heard my friend the cook in Lumbridge Castle is in need of a hand. Just talk to him and he'll set you off.",
            ),
        );
    }
};

/** TU-2. */
const tips = (talk: Talk): Promise<void> =>
    talk.say(
        player('I already know the basics of cooking. Got any tips?'),
        tutor(
            'Using a range cuts down the possibility of burning the food. In fact, the range in the Lumbridge Castle is particularly good for some foods, I hear.',
        ),
        tutor(
            'Compare the skills you learn to the effort put into making the food and the health that it heals, find a good combination for you.',
        ),
    );

/** TU-2. */
const advanced = (talk: Talk): Promise<void> =>
    talk.say(
        player('Any advice for an advanced chef?'),
        tutor(
            "As you get better and better you'll find that you can cook better food such as pizza! These are very good for healing you when fighting the big monsters.",
        ),
        tutor('Of course, you can try making a curry or baked potato if you feel up to it.'),
    );

type Topic = (talk: Talk) => Promise<void>;

/** TU-1. The pictures are the first of the two that the server of 2009 shows. */
const fishAndMeat: Topic = talk =>
    talk.say(
        box(
            'rs:raw_beef',
            'Fish and meat of most varieties can be cooked very simply on either a fire or range, experiment which one works for you.',
        ),
    );
const brewing: Topic = talk =>
    talk.say(
        box(
            'rs:dragon_bitter',
            'You can brew your own beers using the fermenting vats in either Keldagrim or Port Phasmatys. Use two buckets of water, two handfuls of barley malt, 4 hops of your choice and a pot of ale yeast, then leave to ferment for a few days!',
        ),
        box(
            'rs:dragon_bitter',
            'Simply turn the tap and let the ale flow into the barrel next to the vat, then use empty beer glasses on the barrel.',
        ),
    );
const vegetables: Topic = talk =>
    talk.say(
        box(
            'rs:potato',
            "Baked potatoes are excellent foods and they are healthy too! You'll need to churn some butter and cheese. Look for the churn icon on the minimap. There is a churn in the farm building northwest of Lumbridge.",
        ),
        box(
            'rs:butter',
            'The nearest dairy cow is north of the nearby water mill. Take buckets of milk with you to the churn and use the milk on the churn to make butter or cheese.',
        ),
    );
const piesAndPizza: Topic = talk =>
    talk.say(
        box(
            'rs:bucket_of_water',
            'Use a pot of flour with a bucket of water. You will then get an option to make bread dough, pitta bread dough, pastry dough, or pizza dough. Select pizza or pastry dough.',
        ),
        box('rs:pie_dish', 'Use the pastry dough with a pie dish then add your filling such as apple or red berries.'),
        tutor('Finally cook your pie by using the unbaked pie on a cooking range. Mmmm...pie.'),
        tutor(
            "There's pizza too! Find yourself some tomato and cheese, use on the Pizza dough. Cook the pizza on a range then add any other toppings you want, such as anchovies.",
        ),
    );

const differentFood: Topic = async talk => {
    await talk.say(player('Tell me about different foods.'));
    for (;;) {
        const topic = await talk.ask<Topic | null>([
            ['Fish and Meat', fishAndMeat],
            ['Brewing', brewing],
            ['Vegetables', vegetables],
            ['Pies and Pizza', piesAndPizza],
            ['Go back to teaching', null],
        ]);
        if (!topic) {
            return;
        }
        await topic(talk);
    }
};

export const cookingTutor = async (talk: Talk): Promise<void> => {
    for (;;) {
        const topic = await talk.ask<Topic>([
            talk.byLevel<readonly [string, Topic]>('cooking', [
                [1, ['Can you teach me the basics of cooking please?', basics]],
                [26, ['I already know the basics of cooking. Got any tips?', tips]],
                [36, ['Any advice for an advanced chef?', advanced]],
            ]),
            ['Tell me about different food I can make.', differentFood],
            ['Goodbye.', goodbye],
        ]);
        await topic(talk);
        if (topic === goodbye) {
            return;
        }
    }
};
