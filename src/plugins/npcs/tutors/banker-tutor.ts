import { openBankInterface, openPinSettings } from '@plugins/objects/bank/bank.plugin';
import { Mood } from '@plugins/quests/mesanim';
import { type Talk, goodbye, player, tutor } from './talk';

/**
 * The banker tutor, behind the counter at the top of Lumbridge Castle: the same in OSRS and on the server of 2009 (TU-1),
 * but for the three questions about a PIN, OSRS's (TU-2). Left out: collecting items from the Grand Exchange and buying
 * bank space, both later. What she says of the PIN fits Jagex's Bank PIN FAQ of February 2006, but for one thing:
 * UNVERIFIED (TU-6) "you will need to wait for your recovery delay to expire" to remove it. The FAQ has that wait only
 * for a PIN one cannot enter; it is kept as both games' banker says it.
 */

type Topic = (talk: Talk) => Promise<void>;

const theBank: Topic = talk =>
    talk.say(
        player("Using the bank itself. I'm not sure how....?"),
        tutor(
            'Speak to any banker and ask to see your bank account. If you have set a PIN you will be asked for it, then all the belongings you have placed in the bank will appear in the window. To withdraw one item, left-click on it once.',
        ),
        tutor(
            'To withdraw many, right-click on the item and select from the menu. The same for depositing, left-click on the item in your inventory to deposit it in the bank. Right-click on it to deposit many of the same items.',
        ),
        tutor(
            'To move things around in your bank: firstly select Swap or Insert as your default moving mode, you can find these buttons on the bank window itself. Then click and drag an item to where you want it to appear.',
        ),
        tutor(
            "You may withdraw 'notes' or 'certificates' when the items you are trying to withdraw do not stack in your inventory. This will only work for items which are tradable.",
        ),
        tutor(
            "For instance, if you wanted to sell 100 logs to another player, they would not fit in one inventory and you would need to do multiple trades. Instead, click the Note button to do withdraw the logs as 'certs' or 'notes', then withdraw the items you need.",
        ),
    );

const depositBoxes: Topic = talk =>
    talk.say(
        player('Using Bank deposit boxes.... what are they?'),
        tutor(
            "They look like grey pillars, there's one just over there, near the desk. Bank deposit boxes save so much time. If you're simply wanting to deposit a single item, 'Use' it on the deposit box.",
        ),
        tutor(
            "Otherwise, simply click once on the box and it will give you a choice of what to deposit in an interface very similar to the bank itself. Very quick for when you're simply fishing or mining etc.",
        ),
    );

const setPin: Topic = talk =>
    talk.say(
        player('How do I set my PIN?'),
        tutor(
            'You can set your PIN by talking to any banker, they will allow you to access your bank pin settings. Here you can choose to set your pin and recovery delay. Remember not to set it to anything personal such as your real life bank PIN or birthday.',
        ),
        tutor(
            'The recovery delay is to protect your banked items from account thieves. If someone stole your account and asked to have the PIN deleted, they would have to wait a few days before accessing your bank account to steal your items. This will give you time to recover your account.',
        ),
        tutor(
            'There will also be a delay in actually setting the PIN to be used, this is so that if your account is stolen and a PIN set, you can cancel it before it comes into use!',
        ),
    );
const removePin: Topic = talk =>
    talk.say(
        player('How do I remove my PIN?'),
        tutor(
            'Talking to any banker will enable you to access your PIN settings. There you can cancel or change your PIN, but you will need to wait for your recovery delay to expire to be able to access your bank. This can be set in the settings page and will protect your items should your account be stolen.',
        ),
    );
const forgottenPin: Topic = talk =>
    talk.say(
        player('What happens if I forget my PIN?'),
        tutor(
            "If you find yourself faced with the PIN keypad and you don't know the PIN, just look on the right-hand side for a button marked 'I don't know it'. Click this button. Your PIN will be deleted (after a delay of a few days) and you'll be able to use your bank as before. You may still use the bank deposit box without your PIN.",
        ),
    );

const aboutThePin: Topic = async talk => {
    await talk.say(
        player("What's this PIN thing that people keep talking about?"),
        tutor(
            'The PIN - Personal Identification Number - can be set on your bank account to protect the items there in case someone finds out your account password. It consists of four numbers that you remember and tell no one.',
        ),
        tutor("So if someone did manage to get your password they couldn't steal your items if they were in the bank."),
    );
    for (;;) {
        const topic = await talk.ask<Topic>([
            ['How do I set my PIN?', setPin],
            ['How do I remove my PIN?', removePin],
            ['What happens if I forget my PIN?', forgottenPin],
            ['I know about the PIN, tell me about the bank.', howToUse],
            ['Goodbye.', goodbye],
        ]);
        await topic(talk);
        if (topic === howToUse || topic === goodbye) {
            return;
        }
    }
};

const howToUse: Topic = async talk => {
    for (;;) {
        const topic = await talk.ask<Topic>([
            ['Using the bank itself.', theBank],
            ['Using Bank deposit boxes.', depositBoxes],
            ["What's this PIN thing that people keep talking about?", aboutThePin],
            ['Goodbye.', goodbye],
        ]);
        await topic(talk);
        if (topic === aboutThePin || topic === goodbye) {
            return;
        }
    }
};

export const bankerTutor: Topic = async talk => {
    await talk.say(tutor('Good day, how may I help you?', Mood.quiz));
    const topic = await talk.ask<'use' | 'bank' | 'pin'>([
        ['How do I use the bank?', 'use'],
        ["I'd like to access my bank account please.", 'bank'],
        ["I'd like to check my PIN settings.", 'pin'],
    ]);
    if (topic === 'use') {
        await howToUse(talk);
    } else {
        const open = topic === 'bank' ? openBankInterface : openPinSettings;
        open({ player: talk.player } as Parameters<typeof open>[0]);
    }
};
