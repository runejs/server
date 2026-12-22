import { ICONS, type Talk, box, goodbye, player, tutor } from './talk';

/** Cadmus, by the spinning wheel in Lumbridge Castle. Everything here is in one source only: TU-2. */

type Topic = (talk: Talk) => Promise<void>;

/** 2009's. UNVERIFIED (TU-4): between where to start and the bank an answer is missing, which no source has. */
const basics: Topic = talk =>
    talk.say(
        player('Can you teach me the basics of crafting please?'),
        tutor(
            "Firstly, you should know that not all places associated with crafting will be marked on your mini map. Some take quite a bit of hunting down to find, don't lose heart!",
        ),
        player('I see... so where should I start?'),
        tutor('When you have a full inventory, take it to the bank, you can find it on the roof of this very castle.'),
    );

/** OSRS's, January 2019, as all below. UNVERIFIED (TU-4): the middle level had advice of its own, which is lost. */
const advanced: Topic = talk =>
    talk.say(
        player('Any advice for an advanced crafter?'),
        tutor(
            'At high levels, you will want to focus on jewellery. Collect gems and gold to make the various useful necklaces, amulets and rings.',
        ),
    );

/** The pictures of these boxes are in no source: the thing spoken of. */
const armour: Topic = talk =>
    talk.say(
        box(
            'rs:leather',
            'Leather armour can be crafted from cow hide which tanners can turn into leather. This is good armour for the starting ranger and not bad for melee combat either.',
        ),
        box(
            'rs:cowhide',
            "For the armour you will need to kill cows and collect their hide. You'll also need a little bit of cash to get them tanned by a tanner, there's one over in Al Kharid. This will turn the hide into soft leather.",
        ),
        box(
            'rs:needle',
            'Next you will need some thread and a needle, these can both be bought from a crafting shop, again, try Al Kharid for these items.',
        ),
        player("Sounds like I'll need a bit of gold for this, is it best to stockpile cow hide first?"),
        tutor('Yes indeed. When you have a full inventory, take it to the bank, you can find it on the roof of the castle in Lumbridge.'),
        box(
            ICONS.bank,
            'To find a bank, look for this symbol on your minimap after climbing the stairs of the Lumbridge Castle to the top. There are banks all over the world with this symbol.',
        ),
    );
const spinningAndPottery: Topic = talk =>
    talk.say(
        tutor(
            'Spinning is fairly easy, simply gather your wool from the sheep in the field using the shears sold in general stores, then click on the spinning wheel and you will be given a choice what to spin. Right-clicking on the choices will allow you to make multiple spins and therefore save you time.',
        ),
        tutor("Now pottery, here's where you can use clay that you mine."),
        box(ICONS.mining, 'To find out more about mining look for this symbol south east of here in the Lumbridge swamp.'),
        tutor(
            "Once you have your clay, get yourself a jug or bucket of water and travel to a potter's wheel. You can find one in the Barbarian village west of Varrock.",
        ),
        box(
            'rs:soft_clay',
            "Use the clay on the bucket of water by first clicking on the clay, then on the bucket of water. This also works with a jug of water. You will get soft clay. Using the soft clay on the potter's wheel you will get a choice of what you wish to make. Right-click on the items to make multiples. Lastly, use the unfired item on a Pottery Oven to fire it hard.",
        ),
    );
const jewellery: Topic = talk =>
    talk.say(
        tutor(
            "Sparkly gems can be made into rings, necklaces and amulets. Collect them whenever you can as they are quite rare! You'll also need bars of gold, see the mining tutor in the swamps south of here to find out how to mine gold and the smithing apprentice near the furnace in Lumbridge to see how to smelt it into bars.",
        ),
        box('rs:chisel', 'Purchase a chisel and a mould from a crafting store, there is one in Al Kharid.'),
        box('rs:uncut_sapphire', 'Use a chisel on the uncut gem first to get a usable gem.'),
        box(
            'rs:gold_bar',
            'Use the gold on a furnace, you can find one here in Lumbridge. If you have a cut gem, a gold bar and a mould in your inventory, this will give you a choice of what to make.',
        ),
        tutor('To make just one, click once on the item you wish to make. To make more, right-click and choose the amount.'),
        tutor(
            "It is a bit complicated... but I'm always here to ask about each step. Remember, Chisel to cut Gem, Gem and Mould in inventory. Use Gold bar on Furnace.",
        ),
    );

const differentCrafts: Topic = async talk => {
    await talk.say(player('Tell me about different crafts.'));
    for (;;) {
        const topic = await talk.ask<Topic | null>([
            ['Armour', armour],
            ['Spinning and Pottery', spinningAndPottery],
            ['Jewellery', jewellery],
            ['Teach me crafting', null],
        ]);
        if (!topic) {
            return;
        }
        await topic(talk);
    }
};

/** TU-3: where "advanced" begins is noted for the others at 29 to 39, not for him. */
export const craftingTutor = async (talk: Talk): Promise<void> => {
    for (;;) {
        const topic = await talk.ask<Topic>([
            talk.byLevel<readonly [string, Topic]>('crafting', [
                [1, ['Can you teach me the basics of crafting please?', basics]],
                [36, ['Any advice for an advanced crafter?', advanced]],
            ]),
            ['Tell me about different crafts.', differentCrafts],
            ['Goodbye.', goodbye],
        ]);
        await topic(talk);
        if (topic === goodbye) {
            return;
        }
    }
};
