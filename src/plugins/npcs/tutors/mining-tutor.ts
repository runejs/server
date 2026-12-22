import { give, hasRoom, ownsTool } from './gifts';
import { ICONS, type Talk, box, goodbye, player, tutor } from './talk';

/** Monlum, at the mine south of Lumbridge. */

/** "A shiny new bronze pickaxe to anyone who does not already have one" (Jagex, October 2006). TU-2: the lines. */
const pickaxe = async (talk: Talk): Promise<void> => {
    if (ownsTool(talk.player, 'pickaxe')) {
        await talk.say(tutor('As you already have a pick, you can mine the rocks around me.'));
    } else if (hasRoom(talk.player)) {
        give(talk.player, 'rs:bronze_pickaxe');
        await talk.say(tutor("As you're already here, have a pick so that you can mine the rocks around me."));
    } else {
        await talk.say(tutor("I'd give you a pick to mine the rocks around me, but you don't have room in your inventory."));
    }
};

/** How to mine and where the bank is, TU-1; the boxes and prospecting, TU-2. */
const basics = async (talk: Talk): Promise<void> => {
    await talk.say(
        player('Can you teach me the basics of mining please?'),
        box(ICONS.mining, 'Look for this icon on your minimap to find mining rocks.'),
    );
    await pickaxe(talk);
    await talk.say(
        tutor(
            "If you want to know what ore's in a rock before you mine it, right-click the rock and select prospect from the menu, it will take a little time, but you'll find out what's in the rock before you mine.",
        ),
        tutor("You can also tell the ore you'll get from the colour of the rock."),
        tutor('To mine, simply click on the rock to mine it, but make sure you have your pick with you.'),
        tutor('When you have a full inventory, take it to the bank, you can find it on the roof of the castle in Lumbridge.'),
        box(ICONS.bank, 'Look for this symbol on your minimap after climbing the stairs of the Lumbridge Castle to the top.'),
    );
};

/** TU-2. He spoke of mining's random events here too, until OSRS removed them; those words are lost. */
const tips = async (talk: Talk): Promise<void> => {
    await talk.say(player('I already know about the basics of mining, got any tips?'));
    await pickaxe(talk);
    await talk.say(tutor('You can get different rocks in different places throughout the land, explore and find them.'));
};

/** TU-2. */
const advanced = async (talk: Talk): Promise<void> => {
    await talk.say(player('Any advice for an advanced miner?'));
    await pickaxe(talk);
    await talk.say(
        tutor(
            'Investigate the mining guild, the entrance to this is in the east of Falador down some steps. It could be most useful to you!',
        ),
        tutor("You might also like to check out the coal mine west of Seers' village. This will enable you to use the coal trucks."),
        player("Thank you, I'll remember that."),
    );
};

/** The first TU-1, the second TU-2. */
const quests = (talk: Talk): Promise<void> =>
    talk.say(
        tutor(
            "Oh yes, if you haven't already, speak to Doric who can be found around the anvils north of Falador. I'm sure he can help you out.",
        ),
        tutor("You could investigate the Dig Site east of Varrock, I'm sure you'll find something rewarding there."),
    );

/** Rocks and picks, TU-2. */
type Rocks = (talk: Talk) => Promise<void>;
const clay: Rocks = talk =>
    talk.say(
        box(
            'rs:clay',
            'Clay can be mined in many places. Try south west of Varrock or the crafting guild. See the crafting tutor upstairs in Lumbridge Castle for more information on what you can make with clay.',
        ),
        box(
            'rs:rune_essence',
            "Rune Essence can only be mined at secret places... I don't know where these are but you can speak to the Duke of Lumbridge to find out more.",
        ),
        tutor('You can make all sorts of things from clay, if you have the crafting skill. Rune Essence is used for magic to cast spells.'),
    );
const copper: Rocks = talk =>
    talk.say(
        box(
            'rs:copper_ore',
            "Rocks which yield copper ore can be found around here, and other places such as Al Kharid, Rimmington or Varrock mines. They're quite common.",
        ),
        box(
            'rs:tin_ore',
            'Tin ore is much the same as copper. It can be found around this area as well as Varrock, Al Kharid and the Barbarian Village.',
        ),
    );
const iron: Rocks = talk =>
    talk.say(
        box(
            'rs:iron_ore',
            "Iron can be mined around Rimmington, Al Kharid and Varrock. It's tricky to smelt though - see the boy at the furnace in Lumbridge for tips.",
        ),
        box(ICONS.furnace, 'Look for this icon on your minimap to find the furnace.'),
        box(
            'rs:coal',
            "You'll need to be a fairly good miner before you can start mining coal. You can find it in the Dwarf mine, Al Kharid and quite a few other places.",
        ),
    );
const silver: Rocks = talk =>
    talk.say(
        box(
            'rs:silver_ore',
            'Silver can be mined to help you with your crafting. You can find it in the Crafting guild, Al Kharid and many other mines.',
        ),
        box(
            'rs:gold_ore',
            'Gold requires quite a lot of experience in mining before you can successfully extract it from the rocks. It can be found in Al Kharid, the Crafting guild, Rimmington and other places.',
        ),
    );
const mithril: Rocks = talk =>
    talk.say(
        box(
            'rs:mithril_ore',
            'Mithril and Adamantite rocks are fairly rare and require great skill to mine. You can find them in Al Kharid, the Dwarven mines, Lumbridge Swamps and other places.',
        ),
        box('rs:runite_ore', "Runite is the most prized of ores and is very rare. I'll leave you to find where to mine it."),
    );

const toMining = 'Teach me about mining.';

const rocks = async (talk: Talk): Promise<void> => {
    let page: 'first' | 'more' = 'first';
    for (;;) {
        const choice: Rocks | 'first' | 'more' | null = await talk.ask<Rocks | 'first' | 'more' | null>(
            page === 'first'
                ? [
                      ['Clay and Rune Essence.', clay],
                      ['Copper and Tin.', copper],
                      ['Iron and Coal.', iron],
                      [toMining, null],
                      ['More...', 'more'],
                  ]
                : [
                      ['Silver and Gold.', silver],
                      ['Mithril, Adamantite and Runite.', mithril],
                      [toMining, null],
                      ['Back...', 'first'],
                  ],
        );
        if (!choice) {
            return;
        }
        if (typeof choice === 'string') {
            page = choice;
            continue;
        }
        await choice(talk);
        const again = await talk.ask([
            [toMining, false],
            ['Teach me about different rocks.', true],
        ]);
        if (!again) {
            return;
        }
        page = 'first';
    }
};

const picks = async (talk: Talk): Promise<void> => {
    for (;;) {
        const metals = await talk.ask<'low' | 'high' | null>([
            ['Bronze, Iron and Steel.', 'low'],
            ['Mithril, Adamantite and Runite.', 'high'],
            [toMining, null],
        ]);
        if (!metals) {
            return;
        }
        if (metals === 'low') {
            await talk.say(
                box(
                    'rs:bronze_pickaxe',
                    "The Bronze Pick is your basic tool of the trade. You can buy one from Bob's Axe shop very cheaply, that's north of here in Lumbridge, I also heard that exploring the castle walls may yield a surprise or two.",
                ),
                box(
                    'rs:iron_pickaxe',
                    'The Iron and Steel Picks are faster than the bronze pickaxe, but you will need to progress with your mining a little before you can use them. You can buy them from Nurmof in the Dwarven mines.',
                ),
            );
        } else {
            await talk.say(
                box(
                    'rs:mithril_pickaxe',
                    'Mithril, Adamantite, and Rune Picks may be used as you progress with your skill of mining. They can be obtained from Nurmof in the Dwarven mines.',
                ),
            );
        }
    }
};

const rocksAndPicks = async (talk: Talk): Promise<void> => {
    await talk.say(player('Tell me about different rocks and picks.'), tutor('Ok then.. here goes....'));
    const topic = await talk.ask([
        ['Rocks and Ores.', rocks],
        ['Pickaxes.', picks],
        [toMining, null],
    ]);
    await topic?.(talk);
};

export const miningTutor = async (talk: Talk): Promise<void> => {
    for (;;) {
        const topic = await talk.ask([
            talk.byLevel('mining', [
                [1, ['Can you teach me the basics of mining please?', basics]],
                [25, ['I already know about the basics of mining, got any tips?', tips]],
                [39, ['Any advice for an advanced miner?', advanced]],
            ]),
            ['Are there any mining related quests?', quests],
            ['Tell me about different rocks and picks.', rocksAndPicks],
            ['Goodbye.', goodbye],
        ]);
        await topic(talk);
        if (topic === goodbye) {
            return;
        }
    }
};
