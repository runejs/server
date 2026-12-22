import { gameId } from '@engine/config/item-keys';
import { ICONS, type Talk, box, player, tutor } from './talk';

/** Feoras, by the furnace in the north of Lumbridge: the player speaks first, by their Smithing level (TU-3). */

const ORES = ['copper', 'tin', 'iron', 'silver', 'gold', 'mithril', 'adamantite', 'runite', 'blurite'].map(metal => `rs:${metal}_ore`);

/** The first line and having no ore, TU-1; the rest TU-2. OSRS's rusted anvil outside is not on our map, nor here. */
const basics = async (talk: Talk): Promise<void> => {
    await talk.say(
        player('Can you teach me the basics of smelting please?'),
        box(ICONS.furnace, 'Look for this icon on your minimap to find a furnace to smelt ores into metal.'),
    );
    if (!ORES.some(ore => talk.player.inventory.has(gameId(ore)))) {
        await talk.say(
            tutor(
                "You'll need to have mined some ore to smelt first. Go see the mining tutor to the south if you're not sure how to do this.",
            ),
            box(ICONS.mining, 'Look for this icon to the south of here, in the swamp.'),
        );
        return;
    }
    await talk.say(
        tutor("I see you have some ore with you to smelt, so let's get started."),
        tutor('Click on the furnace to bring up a menu of metal bars you can try to make from your ore.'),
        tutor('When you have a full inventory, take it to the bank, you can find it on the roof of the castle in Lumbridge.'),
        box(
            ICONS.bank,
            'To find a bank, look for this symbol on your minimap after climbing the stairs of the Lumbridge Castle to the top. There are banks all over the world with this symbol.',
        ),
        tutor(
            'Alternatively you can run up to Varrock. Look for my Master, the Smithing Tutor, in the west of the city, he can help you smith better gear.',
        ),
    );
};

/** TU-2. */
const tips = (talk: Talk): Promise<void> =>
    talk.say(
        player('I already know about the basics of smelting, got any tips?'),
        tutor(
            'I find it useful to stockpile my ore before smelting it in one go, or even do it on the way to the bank in such places as Al Kharid or Falador. But you can do it anyway you want, one load at a time is fine too!',
        ),
        tutor('Not too much can go wrong with smelting.'),
        tutor('You will lose some iron when smelting that ore, but a Ring of Forging or the Superheat Item spell will soon solve that.'),
        tutor('You should also investigate Keldagrim, the dwarven city, you may find better places to smelt your ore with friends.'),
    );

/** TU-2. OSRS then shows its minimap's anvil, "Look for this icon in the west of Varrock.", an item our cache lacks. */
const advanced = (talk: Talk): Promise<void> =>
    talk.say(
        player('What do I do after smelting the ore?'),
        tutor(
            "Ahh you'll need to learn to smith. Go to Varrock, that's where my master, the Smithing Tutor, plies his trade. Ask him to teach you how to smith.",
        ),
        tutor('Smelt some ore and store it in the bank. Grab a hammer from the general store before you go too!'),
    );

export const smithingApprentice = (talk: Talk): Promise<void> =>
    talk.byLevel('smithing', [
        [1, basics],
        [16, tips],
        [29, advanced],
    ])(talk);
