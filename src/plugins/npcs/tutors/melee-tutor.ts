import { canAffordSkillcape, hasRoomForSkillcape, isMaster, sellSkillcape } from '@plugins/items/capes/skillcape-sale';
import { Mood } from '@plugins/quests/mesanim';
import { give, hasRoom, placeOf } from './gifts';
import { type Talk, box, player, tutor } from './talk';
import { CAPE_NEEDS_ROOM } from './woodsman-tutor';

/** Harlan, north of Lumbridge Castle. OSRS's text of December 2019 and the server of 2009's. */

type Topic = (talk: Talk) => Promise<void>;

const SWORD = 'rs:training_sword';
const SHIELD = 'rs:training_shield';

/**
 * "A training sword and a training shield. He will not, however, give them to anyone who already has them" (Jagex,
 * October 2006), and with no wait (the RuneScape wiki, January 2008). TU-2: the lines, 2009's.
 */
const trainingGear: Topic = async talk => {
    await talk.say(player("I'd like a training sword and shield."));
    const missing = [SWORD, SHIELD].filter(key => !placeOf(talk.player, key));
    if (missing.length === 0) {
        await talk.say(tutor("You already have them! If they're not in your inventory, perhaps you should check your bank."));
        return;
    }
    if (!hasRoom(talk.player, missing.length)) {
        // UNVERIFIED (TU-5): none of his own is known; the line of 2006 for a full pack
        talk.player.sendMessage("You don't have enough inventory space.");
        return;
    }
    // Given before a word is said, so walking off half way loses neither
    missing.forEach(key => give(talk.player, key));
    const given = missing.map(key => box(key, `Harlan gives you a training ${key === SWORD ? 'sword' : 'shield'}.`));
    if (missing.length === 1) {
        await talk.say(
            tutor(
                missing[0] === SWORD
                    ? 'You already have a shield but I can give you a sword.'
                    : 'You already have a sword but I can give you a shield.',
            ),
            ...given,
        );
        return;
    }
    await talk.say(...given);
};

/** TU-1. */
const weapons: Topic = async talk => {
    await talk.say(
        player('Can you tell me about different weapon types I can use?'),
        tutor(
            'Well let me see now...There are stabbing type weapons such as daggers, then you have swords which are slashing, maces that have great crushing abilities, battle axes which are powerful and spears which can be good for Defence and many forms of Attack.',
        ),
        tutor(
            'It depends a lot on how you want to fight. Experiment and find out what is best for you. Never be scared to try out a new weapon; you never know, you might like it! Why, I tried all of them for a while and settled on this rather good sword!',
        ),
    );
    const wantsGear = await talk.ask([
        ["I'd like a training sword and shield.", true],
        ['Bye', false],
    ]);
    await (wantsGear ? trainingGear(talk) : bye(talk));
};

/** TU-1, less OSRS's later perk of the Cape of Defence, "will act as ring of life". */
const skillcapes: Topic = talk =>
    talk.say(
        player('Please tell me about skillcapes.'),
        tutor(
            'Of course. Skillcapes are a symbol of achievement. Only people who have mastered a skill and reached level 99 can get their hands on them and gain the benefits they carry. Is there something else I can help you with, perhaps?',
        ),
    );

const bye: Topic = talk => talk.say(player('Bye.'));

/** The Skillcape of Defence, his to sell since 18 October 2006 (Capes of Achievement). TU-2, less the perk. */
const sellCape: Topic = async talk => {
    await talk.say(
        player('May I buy a Skillcape of Defence, please?'),
        tutor(
            "You wish to join the elite defenders of this world? I'm afraid such things do not come cheaply - in fact they cost 99000 coins, to be precise!",
        ),
    );
    const pays = await talk.ask([
        ["99000 coins? That's much too expensive.", false],
        ['I think I have the money right here, actually.', true],
    ]);
    if (!pays) {
        await talk.say(
            player("99000 coins? That's much too expensive."),
            tutor(
                'Not at all; there are many other adventurers who would love the opportunity to purchase such a prestigious item! You can find me here if you change your mind.',
            ),
        );
        return;
    }
    await talk.say(player('I think I have the money right here, actually.'));
    if (!canAffordSkillcape(talk.player)) {
        await talk.say(player('But, unfortunately, I was mistaken.'), tutor('Well, come back and see me when you do.'));
        return;
    }
    if (!hasRoomForSkillcape(talk.player)) {
        await talk.say(tutor(CAPE_NEEDS_ROOM));
        return;
    }
    sellSkillcape(talk.player, 'defence', 'rs:defence_hood');
    await talk.say(tutor('Excellent! Wear that cape with pride my friend.', Mood.happy));
};

export const meleeTutor: Topic = async talk => {
    const master = isMaster(talk.player, 'defence');
    if (master) {
        await talk.say(
            tutor(
                "Ah, but I can see you're already a master in the fine art of Defence. Perhaps you have come to me to purchase a Skillcape of Defence, and thus join the elite few who have mastered this exacting skill?",
            ),
        );
    }
    for (;;) {
        const topic = await talk.ask<Topic>([
            ...(master ? ([['Yes, please sell me a Skillcape of Defence.', sellCape]] as const) : []),
            ['Can you tell me about different weapon types I can use?', weapons],
            ...(master ? [] : ([['Please tell me about skillcapes.', skillcapes]] as const)),
            ['Bye.', bye],
        ]);
        await topic(talk);
        if (topic !== skillcapes) {
            return;
        }
    }
};
