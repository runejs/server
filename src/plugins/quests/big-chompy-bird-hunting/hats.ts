import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { HATS, type Hat, hatsFor } from '@plugins/minigames/chompy-hunt/ranks';
import { Mood } from '@plugins/quests/mesanim';
import { owns, stateOf } from './stages';
import { BOW, blue } from './words';

/** Rantz's hats, for notches on the bow: rantz.rs2 once the quest is done. Both ogre bows are shown him; Lost City knows but the one. */
const BOWS = [BOW, 'rs:comp_ogre_bow'];

const Q = {
    like: 'What are the hats like?',
    show: 'Can you show me the hats please?',
    many: 'How many chompies do I have to stick?',
    how: 'How do I get a hat?',
    give: 'Can I have a hat please?',
    thanks: 'Ok, thanks.',
} as const;

const likeWhat = (player: Player): DialogueTree => [
    player => [Mood.neutral, Q.like],
    rantz => [
        Mood.neutral,
        `Huh der is this many colours:\n${blue('Rantz holds up six fingers.')}\nAnd der is dis many different hatsies:\n${blue('Rantz holds up three fingers.')}`,
    ],
    options => [Q.many, howMany(player), Q.how, howOne(player), Q.give, gives(player), Q.show, shows(player), ...THANKS],
];
const howMany = (player: Player): DialogueTree => [
    player => [Mood.neutral, `How many Chompies do I have to stick?`],
    rantz => [
        Mood.neutral,
        `We'll dat's da fing wiv da hatsies, dey's many hatsies for da many chompies dat you stick. But you's godda get at least this many for a hat:\n${blue('Rantz flashes his fingers. You think he means 30.')}`,
    ],
    leadTo(asksOn),
];
const howOne = (player: Player): DialogueTree => [
    player => [Mood.neutral, Q.how],
    rantz => [
        Mood.neutral,
        `If you creature shows me da bow wiv da notches on it, I'll give ya a flapper hat... is dat simple enough for you's creature?`,
    ],
    leadTo(asksOn),
];
const shows = (player: Player): DialogueTree => [
    rantz => [Mood.neutral, `Ok you's creature, here's da hatsies!\n${blue('Rantz shows you the hats.')}`],
    leadTo(() => MENUS[0]()),
];
const THANKS = [Q.thanks, [player => [Mood.neutral, Q.thanks]] as DialogueTree];

function asksOn(player: Player): DialogueTree {
    return [
        options => [Q.like, [leadTo(likeWhat)], Q.show, [leadTo(shows)], Q.many, [leadTo(howMany)], Q.give, [leadTo(gives)], ...THANKS],
    ];
}

/** Five menus, one after another, and round again: how each hat looks, and for how many. */
const PAGES = [HATS.slice(0, 4), HATS.slice(4, 8), HATS.slice(8, 12), HATS.slice(12, 15), HATS.slice(15)];
const MENUS: (() => DialogueTree)[] = PAGES.map(
    (page, nth) => (): DialogueTree => [
        options =>
            titled(`<col=000080>*** Hat Menu ${nth + 1} ***</col>`, [
                ...page.flatMap(hat => [
                    `${hat.called} Hat.`,
                    [
                        item => [hat.key, `${hat.called} hat. ${hat.feathers}. Kills : ${hat.kills}`],
                        leadTo(() => MENUS[nth]()),
                    ] as DialogueTree,
                ]),
                ...(nth < PAGES.length - 1
                    ? [`-- Hat Menu ${nth + 2} --`, [leadTo(() => MENUS[nth + 1]())]]
                    : ['-- Back to Hat Menu 1 --', [leadTo(() => MENUS[0]())], '-- Close Hat Menu --', [leadTo(asksOn)]]),
            ]),
    ],
);

const gives = (player: Player): DialogueTree => [
    player => [Mood.neutral, Q.give],
    rantz => [Mood.neutral, `You's creature show me da bow den!`],
    leadTo(givesFor),
];
const givesFor = (player: Player): DialogueTree => {
    const bow = BOWS.find(key => player.hasItemOnPerson(key));
    if (!bow) {
        return [
            player => [Mood.neutral, `Sorry Rantz, I don't have the bow.`],
            rantz => [Mood.neutral, `Dat's da shame thing dat is! No flapper hat for you den!`],
        ];
    }
    return [item => [bow, `You show Rantz the marks on your bow.`], ...answerFor(player)];
};
const answerFor = (player: Player): DialogueTree => {
    const { kills = 0 } = stateOf(player);
    if (kills < HATS[0].kills) {
        const many = kills ? 'more chompies' : 'da chompie';
        return [rantz => [Mood.happy, `Hey, yous creature needs to hunt ${many} if you's wants der's flappy hat!`]];
    }
    const due = hatsFor(kills).filter(({ key }) => !owns(player, key));
    if (!due.length) {
        return [rantz => [Mood.happy, `Sorry, but der's no new hats for you this time! Go shoot some more chompies.`]];
    }
    return [rantz => [Mood.happy, `Hey, you did good wiv da stabbie chucker, der's a flappy hat for ya.`], ...handsOver(player, due)];
};
/** One hat after another, till they are all had or the pack is full. */
const handsOver = (player: Player, [hat, ...others]: Hat[]): DialogueTree => [
    item => [
        hat.key,
        `<col=0000ff>~ Rantz shows you a new hat that you can take ~\n<col=0000ff>~ as a reward for your chompy bird kill total. ~\n<col=000080>~ This is the hat for <col=800000>${hat.called}<col=000080> ~`,
    ],
    leadTo(() => {
        if (!player.inventory.hasSpace()) {
            return [
                rantz => [
                    Mood.happy,
                    `You's person has too much junk for da flappy hat...\nRantz keeps it insteads!  ${blue('Rantz chuckles to himself.')}`,
                ],
            ];
        }
        return [
            execute(() => {
                player.giveItem({ itemId: gameId(hat.key), amount: 1 });
                player.sendMessage('You take the hat.');
            }),
            ...(others.length ? handsOver(player, others) : []),
        ];
    }),
];

export const TALK_OF_HATS = (player: Player): DialogueTree => [
    rantz => [Mood.neutral, `Hey deyr, t'anks for da chompy, it was scrumbly!`],
    player => [Mood.neutral, `Hey, I hear you're giving away free hats!`],
    rantz => [
        Mood.neutral,
        `Huh, dat's a true thing but you's godda be da good shooter wiv da stabbie chucker and stick lotsa chompies for da hatsie.`,
    ],
    leadTo(asksOn),
];
