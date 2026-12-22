import { claimed, give, hasRoom, mustWaitToClaim, placeOf } from './gifts';
import { type Talk, box, goodbye, player, tutor } from './talk';

/** Nemarti, north of Lumbridge Castle. The server of 2009's text (TU-2): OSRS's is from its rewrite of 2020. */

type Topic = (talk: Talk) => Promise<void>;

const BOW = 'rs:training_bow';
const ARROWS = 'rs:training_arrows';
const ARROWS_GIVEN = 25;

const basics: Topic = talk =>
    talk.say(
        player('Can you teach me the basics please?'),
        tutor("To start with you'll need a bow and arrows."),
        tutor(
            'Mikasi, the Magic Combat tutor and I both give you items every 30 minutes, however you must choose whether you want runes or ranged equipment. To claim ranged equipment, right-click on me and choose Claim, to claim runes right-click on the Magic Combat tutor and select Claim.',
        ),
        tutor('When you have both bow and arrows, wield them by right-clicking on them in your inventory and selecting wield.'),
        tutor(
            'To set the way you shoot, click on the crossed swords above your inventory. This will open the combat interface where you can pick how you shoot your bow. Accurate means that you will shoot less often but be more likely to hit, rapid means you shoot more often but might not hit so often and long range means just that, it increases your range. I prefer rapid personally, experiment and try it out!',
        ),
        tutor(
            'The Training bow and Training arrows can only be used together. Remember to pick up your arrows, re-use them and come back when you need more.',
        ),
    );

const fletching: Topic = talk =>
    talk.say(
        player('What about fletching?'),
        tutor(
            "Ahh the art of making your own bow and arrows. It's quite simple really. You'll need an axe to cut some logs from trees and a knife. Knives can be found in and around the Lumbridge castle and in the Varrock General store upstairs.",
        ),
        tutor(
            'Use your knife on the logs, this will bring up a list of items you can make. Right-click on the item of your choice and choose the amount to fletch.',
        ),
        tutor(
            'For arrows you will need to smith some arrow heads and kill some chickens for feathers. Add the feathers and heads to the shafts to make arrows you can use.',
        ),
        tutor(
            "You'll need to find a flax field, there's one south of Seers' Village. Gather flax, then spin it on a spinning wheel, there's one in Seers' Village too. This makes bow strings which you can then use on the unstrung bows to make a working bow!",
        ),
        player("Brilliant. If I forget anything I'll come talk to you again."),
    );

/** 2009's, "a training arrows" put right. */
const HAS_ALREADY = {
    [BOW]: {
        inventory: 'You have a training bow in your inventory.',
        bank: 'You have a training bow in your bank.',
        equipment: "You're wielding your training bow.",
    },
    [ARROWS]: {
        inventory: 'You have training arrows in your inventory.',
        bank: 'You have training arrows in your bank.',
        equipment: "You're wielding training arrows.",
    },
} as const;

/**
 * "A training bow and 25 training arrows ... only every half hour, and not to anyone who already has a training bow or
 * training arrows" (Jagex, October 2006): either one is enough to be refused, as on the server of 2009. The refusal for
 * the half hour and the boxes are TU-1; both sources say "Training shortbow" for the item our cache calls Training bow.
 */
export const claimFromRangedTutor: Topic = async talk => {
    if (mustWaitToClaim(talk.player)) {
        await talk.say(
            tutor(
                'I work with the Magic tutor to give out consumable items that you may need for combat such as arrows and runes. However we have had some cheeky people try to take both!',
            ),
            tutor(
                'So, every half an hour, you may come back and claim either arrows OR runes, but not both. Come back in a while for arrows, or simply make your own.',
            ),
        );
        return;
    }
    for (const key of [BOW, ARROWS] as const) {
        const place = placeOf(talk.player, key);
        if (place) {
            await talk.say(tutor(HAS_ALREADY[key][place]));
            return;
        }
    }
    if (!hasRoom(talk.player, 2)) {
        // UNVERIFIED (TU-5): none of her own is known; the line of 2006 for a full pack
        talk.player.sendMessage("You don't have enough inventory space.");
        return;
    }
    give(talk.player, BOW);
    give(talk.player, ARROWS, ARROWS_GIVEN);
    claimed(talk.player);
    await talk.say(
        box(BOW, 'Nemarti gives you a Training bow. It can only be used with Training arrows.'),
        box(ARROWS, 'Nemarti gives you 25 training arrows. They can only be used with the Training bow.'),
    );
};

export const rangedTutor: Topic = async talk => {
    const topic = await talk.ask<Topic>([
        ['Can you teach me the basics please?', basics],
        ['What about fletching?', fletching],
        ['Goodbye.', goodbye],
    ]);
    await topic(talk);
};
