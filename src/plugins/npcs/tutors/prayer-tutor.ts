import { type Talk, box, goodbye, player, tutor } from './talk';

/**
 * Yauchomi, in Lumbridge's church. All of it is the server of 2009's (TU-2): OSRS's text is from its rewrite of 2020.
 * UNVERIFIED (TU-4): she has one first question for every level here, where the others have three.
 */

type Topic = (talk: Talk) => Promise<void>;

const tips: Topic = talk =>
    talk.say(
        player('I already know about the basic prayers, got any tips?'),
        tutor(
            `For you ${talk.player.username}? Always. There are many advantages to using the protection prayers when fighting the more dangerous foes. You can protect yourself from magic, melee or ranged attacks with these useful prayers.`,
        ),
        tutor(
            'A good prayer to have when venturing into the wilderness is protect item. This will protect one of your items if you should die there.',
        ),
        tutor(
            "Remember though that venturing into the wilderness is a risky business, store your items in a bank before you go there so that you don't lose them.",
        ),
    );

const basic: Topic = talk =>
    talk.say(
        box(
            'rs:bones',
            "Basic bones are left by many creatures such as goblins, monkeys and that sort of thing. They won't get you much when you bury them, but if you do it every time you come across them, it all adds up!",
        ),
    );
const big: Topic = talk =>
    talk.say(
        box(
            'rs:bones_big',
            "Big bones you can get by killing things like ogres and giants, them being big things and all. They're quite a good boost for your prayer if you are up to fighting the big boys.",
        ),
        box('rs:bones_big', 'You can probably find them in caves and such dark dank places.'),
    );
const babydragon: Topic = talk =>
    talk.say(
        box(
            'rs:bones_babydragon',
            "If you're feeling adventurous and up to tackling baby dragons, you can get these Baby Dragon bones which are even better than big bones.",
        ),
    );

const differentBones: Topic = async talk => {
    await talk.say(player('Tell me about different bones.'));
    for (;;) {
        const topic = await talk.ask<Topic>([
            ['Basic Bones', basic],
            ['Big Bones', big],
            ['Babydragon Bones', babydragon],
            ['Goodbye.', goodbye],
        ]);
        await topic(talk);
        if (topic === goodbye) {
            return;
        }
    }
};

export const prayerTutor: Topic = async talk => {
    for (;;) {
        const topic = await talk.ask<Topic>([
            ['I already know about the basic prayers, got any tips?', tips],
            ['Tell me about different bones.', differentBones],
            ['Goodbye.', goodbye],
        ]);
        await topic(talk);
        if (topic !== tips) {
            return;
        }
    }
};
