import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { ItemInteractionAction } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { takeExactly } from '@plugins/travel/fare';
import { Chemical } from './chemistry';
import { ASKS_OF_TOOLS, onTools } from './people';
import {
    CRACKED_SAMPLE,
    EMPTY_TRAY,
    INVITATION,
    MUD_TRAY,
    NUGGETS,
    QUEST_ID,
    Stage,
    TABLET,
    TALISMAN,
    carries,
    isDone,
    stageOf,
    stateOf,
    update,
} from './stages';

/** The archaeological expert of the Exam Centre: arcaeological_expert.rs2. */
const ABOUT_DIGSITE = `Can you tell me anything about the digsite?`;
const CHECK_THIS = `I have something I need checking out.`;
const LOST_LETTER = `I lost the letter you gave me.`;

const gives = (player: Player, key: string) => execute(() => giveOrDrop(player, { itemId: gameId(key), amount: 1 }));

const lostLetter = (player: Player): DialogueTree => {
    if (carries(player, INVITATION)) {
        return [expert => [Mood.angry, `No you haven't! You have one in your pack!`]];
    }
    if (player.bank.has(INVITATION)) {
        return [expert => [Mood.angry, `No you haven't! You have one in your bank!`]];
    }
    return [
        gives(player, INVITATION),
        expert => [
            Mood.neutral,
            `I can't believe it! I go to all the effort of writing you a letter of recommendation and you lose it! Here, I'll write another... Don't lose it again!`,
        ],
    ];
};

/** By UNVERIFIED (MF-200): the name he gives himself, which our cache has nowhere: he is its "Archaeological expert". Old School's, and both games' of today. */
const MEETS: DialogueTree = [
    player => [Mood.happy, `Hello. Who are you?`],
    expert => [Mood.happy, `Good day to you. My name is Terry Balando; I am an expert on digsite finds.`],
    expert => [
        Mood.happy,
        `I am employed by the museum in Varrock to oversee all finds at this digsite. Anything you find must be reported to me.`,
    ],
    player => [Mood.happy, `Oh, ok. If I find anything of interest I will bring it here.`],
];

const talk = (player: Player): DialogueTree => {
    if (isDone(player)) {
        return [
            expert => [Mood.happy, `Hello again. How goes the archaeology?`],
            player => [Mood.neutral, `Pretty good, thanks.`],
            expert => [Mood.happy, `Glad to hear it!`],
        ];
    }
    return [
        ...(stageOf(player) < Stage.mayGoDown
            ? MEETS
            : [expert => [Mood.happy, `Oh, hello. I hope you're getting on well in the dig shafts.`]]),
        expert => [Mood.happy, `Can I help you at all?`],
        options => [
            CHECK_THIS,
            [player => [Mood.neutral, CHECK_THIS], expert => [Mood.happy, `Okay, give it to me and I'll have a look for you.`]],
            `No thanks.`,
            [player => [Mood.happy, `No thanks.`], expert => [Mood.neutral, `Good, let me know if you find anything unusual.`]],
            ABOUT_DIGSITE,
            [
                player => [Mood.neutral, ABOUT_DIGSITE],
                expert => [
                    Mood.neutral,
                    `Yes, indeed; I am studying the lives of the settlers. During the end of the third age there used to be a great city at the site.`,
                ],
                expert => [
                    Mood.neutral,
                    `Its inhabitants were humans, supporters of the god Saradomin. It's not recorded what happened to the community here.`,
                ],
                expert => [Mood.neutral, `I suspect nobody has lived here for over a millennium!`],
                options => [ASKS_OF_TOOLS, onTools(), `Thank you!`, [player => [Mood.neutral, `Thank you!`]]],
            ],
            ...(stateOf(player).talismanWasSeen ? [LOST_LETTER, [player => [Mood.sad, LOST_LETTER], leadTo(lostLetter)]] : []),
            ASKS_OF_TOOLS,
            onTools(),
        ],
    ];
};
export const talkToExpert = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    await dialogue([player, { npc, key: 'expert' }, { npc, key: 'npc' }], talk(player));
};

// --- What he makes of things ---

const seesTalisman = (player: Player): DialogueTree =>
    stateOf(player).talismanWasSeen
        ? [text => `The expert has already seen the talisman.`]
        : [
              player => [Mood.neutral, `Take a look at this talisman.`],
              expert => [Mood.confused, `Unusual... This object doesn't appear right...`],
              expert => [Mood.confused, `Hmmm...`],
              expert => [Mood.neutral, `I wonder... Let me check my guide... Could it be? Surely not!`],
              expert => [Mood.neutral, `From the markings on it, it seems to be a ceremonial ornament to a god named...`],
              expert => [
                  Mood.happy,
                  `...Zaros? I haven't heard much about him before. This is a great discovery; we know very little of the pagan gods that people worshipped.`,
              ],
              expert => [
                  Mood.neutral,
                  `There is some strange writing embossed upon it - it says, 'Zaros will return and wreak his vengeance upon Zamorak the pretender.'`,
              ],
              expert => [Mood.neutral, `I wonder what it means by that? Some silly superstition, probably.`],
              expert => [
                  Mood.happy,
                  `Still, I wonder what this is doing around here. I'll tell you what; as you have found this, I will allow you to use the private dig shafts.`,
              ],
              expert => [
                  Mood.happy,
                  `You obviously have a keen eye. Take this letter and give it to one of the workmen, and they will allow you to use them.`,
              ],
              execute(() => {
                  takeExactly(player, [TALISMAN, 1]);
                  update(player, { talismanWasSeen: true });
                  giveOrDrop(player, { itemId: gameId(INVITATION), amount: 1 });
                  player.sendMessage('The expert hands you a letter.');
              }),
          ];

const seesTablet = (player: Player): DialogueTree => {
    if (isDone(player)) {
        return [expert => [Mood.confused, `I don't need another tablet! One is enough, thank you.`]];
    }
    return [
        player => [Mood.happy, `I found this in a hidden cavern beneath the digsite.`],
        expert => [Mood.neutral, `Incredible!`],
        player => [Mood.neutral, `There is an altar down there. The place is crawling with skeletons!`],
        expert => [Mood.neutral, `Yuck!`],
        expert => [Mood.happy, `This is an amazing discovery! All this while we were convinced that no other race had lived here.`],
        expert => [
            Mood.happy,
            `It seems the followers of Saradomin have tried to cover up the evidence of the Zaros altar. This whole city must have been built over it!`,
        ],
        expert => [
            Mood.happy,
            `Thanks for your help; your sharp eyes have spotted what many have missed. Here, take this gold as your reward.`,
        ],
        item => ['rs:gold_bar', `The expert gives you 2 gold bars as payment.`],
        execute(() => {
            takeExactly(player, [TABLET, 1]);
            player.setQuestProgress(QUEST_ID, 'complete');
        }),
    ];
};

/** Names what it is, and hands it back as that. */
const names = (player: Player, from: string, to: string) =>
    execute(() => {
        takeExactly(player, [from, 1]);
        giveOrDrop(player, { itemId: gameId(to), amount: 1 });
    });

const NUGGETS_WANTED = 3;
const seesNuggets = (player: Player): DialogueTree => [
    player => [Mood.neutral, `I have these gold nuggets...`],
    ...(player.inventory.amount(gameId(NUGGETS)) < NUGGETS_WANTED
        ? [expert => [Mood.neutral, `I can't do much with these nuggets yet. Come back when you have 3 and I will exchange them for you.`]]
        : [
              execute(() => {
                  takeExactly(player, [NUGGETS, NUGGETS_WANTED]);
                  giveOrDrop(player, { itemId: gameId('rs:gold_ore'), amount: 1 });
              }),
              expert => [
                  Mood.neutral,
                  `Good - that's three; I can exchange them for normal gold now. You can get this refined and make a profit!`,
              ],
              player => [Mood.happy, `Excellent!`],
          ]),
];

const find = (says: string, answer: string, ...more: string[]): (() => DialogueTree) => {
    return () => [player => [Mood.happy, says], ...[answer, ...more].map(line => expert => [Mood.neutral, line])];
};

const VERDICTS: Record<string, (player: Player) => DialogueTree> = {
    [TALISMAN]: seesTalisman,
    [TABLET]: seesTablet,
    [NUGGETS]: seesNuggets,
    [Chemical.liquid]: player => [
        player => [Mood.happy, `Do you know what this is?`],
        expert => [Mood.shock, `Where did you get this?`],
        player => [Mood.happy, `From one of the barrels at the digsite.`],
        names(player, Chemical.liquid, Chemical.nitroglycerin),
        expert => [
            Mood.shock,
            `This is a VERY dangerous liquid called nitroglycerin. Be careful how you handle it. Don't drop it or it will explode!`,
        ],
    ],
    [Chemical.powder]: player => [
        player => [Mood.confused, `Do you know what this powder is?`],
        names(player, Chemical.powder, Chemical.nitrate),
        expert => [
            Mood.neutral,
            `Really, you do find the most unusual items. I know what this is, it's a strong chemical called ammonium nitrate. Why you want this I'll never know...`,
        ],
    ],
    [Chemical.nitroglycerin]: () => [
        player => [Mood.neutral, `Can you tell me any more about this?`],
        expert => [
            Mood.neutral,
            `Nitroglycerin! This is a dangerous substance. This is normally mixed with other chemicals to produce a potent compound.`,
        ],
        expert => [Mood.neutral, `Be sure not to drop it! That stuff is highly volatile...`],
    ],
    [Chemical.foul]: () => [
        player => [Mood.happy, `Hey, look at this.`],
        expert => [Mood.neutral, `Hmm, that looks dangerous. Handle it carefully and don't drop it!`],
    ],
    [Chemical.fouler]: () => [
        player => [Mood.happy, `See what I have done with the compound now.`],
        expert => [Mood.bored, `Seriously, I think you have a death wish! What on earth are you going to do with that stuff?`],
        player => [Mood.happy, `I'll find a use for it!`],
    ],
    [Chemical.compound]: () => [
        player => [Mood.neutral, `What do you think about this?`],
        expert => [Mood.confused, `What have you concocted now? Just be careful when playing with chemicals!`],
    ],
    [EMPTY_TRAY]: () => [expert => [Mood.confused, `I have no need for panning trays!`]],
    [MUD_TRAY]: player => [
        expert => [Mood.confused, `Have you searched this tray yet?`],
        player => [Mood.confused, `Not that I remember...`],
        expert => [Mood.neutral, `It may contain something; I don't want to get my hands dirty.`],
        execute(() => player.sendMessage('The expert hands the tray back to you.')),
    ],
    [INVITATION]: () => [expert => [Mood.confused, `There's no point in giving me this back!`]],
    'rs:rusty_sword': find(
        `I found an old sword.`,
        `Oh, it's very rusty isn't it? I'm not sure this sword belongs here, it looks very out of place.`,
    ),
    'rs:broken_staff': find(
        `Have a look at this staff.`,
        `Look at this... Interesting... This appears to belong to a cleric of some kind; certainly not a follower of Saradomin, however.`,
        `I wonder if there was another civilization here before the Saradominists?`,
    ),
    'rs:broken_armour': find(`I found some armour.`, `It looks like the wearer of this fought a mighty battle.`),
    'rs:damaged_armour': find(
        `I found some old armour.`,
        `How unusual. This armour doesn't seem to match with the other finds. Keep looking.`,
    ),
    'rs:needle': find(
        `I found a needle.`,
        `Hmm, yes; I wondered why this race were so well dressed! It looks like they had mastery of needlework.`,
    ),
    'rs:broken_glass': find(`Have a look at this glass.`, `Hey you should be careful of that. It might cut your fingers, throw it away!`),
    'rs:broken_arrow': find(
        `Have a look at this arrow.`,
        `No doubt this arrow was shot by a strong warrior - it's split in half! It is not a valuable object though.`,
    ),
    'rs:bones': find(
        `Have a look at these bones.`,
        `Ah, yes - a fine bone example... no noticeable fractures... and in good condition. These are common cow bones, however; they have no archaeological value.`,
    ),
    'rs:buttons': find(`I found these buttons.`, `Let's have a look. Ah, I think these are from the nobility, perhaps a royal servant?`),
    [CRACKED_SAMPLE]: find(`I found this rock...`, `What a shame it's cracked; this looks like it would have been a good sample.`),
    'rs:old_tooth': find(
        `Hey look at this.`,
        `Oh, an old tooth. It looks like it has come from a mighty being. Pity there are no tooth fairies around here!`,
    ),
    /** Recorded, OSRS 90 (t7650). */
    'rs:belt_buckle': find(
        `Have a look at this unusual item...`,
        `Let me see... This is a belt buckle. Not so unusual - I should imagine it came from a guard.`,
    ),
};
export const ON_EXPERT = Object.keys(VERDICTS);

export const usesOnExpert = async ({ player, npc, item }: ItemOnNpcAction): Promise<void> => {
    const { key } = findItem(item.itemId)!;
    if (key === TABLET && stageOf(player) < Stage.wayIsOpen) {
        // Nobody has it so early but by another's hand
        player.sendMessage(NOTHING_INTERESTING);
        return;
    }
    await dialogue([player, { npc, key: 'expert' }], VERDICTS[key](player));
};

export const readsInvitation = async ({ player }: ItemInteractionAction): Promise<void> => {
    await dialogue(
        [player],
        [
            player => [
                Mood.neutral,
                `It says, 'I give permission for the bearer... to use the mine shafts on site. - signed Terrance Balando, Archaeological Expert, City of Varrock.'`,
            ],
        ],
    );
};
