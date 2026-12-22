import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { type DialogueTree, dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';
import { HIDES, LEATHERS, SBOTT_PRICES, TANNING_SCREEN, TAN_BUTTONS, USUAL_PRICES, hidesHeld, openTanning, tan } from './tanning';

/**
 * The four tanners: Ellis of Al Kharid (2824), the Crafting Guild's Tanner (804), Sbott of Canifis (1041) and the Ranging
 * Guild's Leatherworker (680). Their words are the OSRS wiki's transcripts, which know the snakeskin of August 2005;
 * the faces are Lost City 377's (tanner.rs2, sbott.rs2, leatherworker.rs2).
 */

const TANNERS = ['rs:tanner', 'rs:ellis'];
const SBOTT = 'rs:sbott';
const LEATHERWORKER = 'rs:leatherworker';
const SAY = 'What would you like to say?';

const isOneOf = (keys: readonly string[], itemId: number): boolean => keys.some(key => gameId(key) === itemId);

/** Says a tree through, and whether the player heard it out. */
const talkWith = (player: Player, npc: Npc, tree: DialogueTree): Promise<boolean> => dialogue([player, { npc, key: 'tanner' }], tree);

const talkToTanner: npcInteractionActionHandler = async ({ player, npc }) => {
    const hides = hidesHeld(player);
    const greeting = (tanner: Npc) => [Mood.happy, 'Greetings friend. I am a manufacturer of leather.'];
    if (hides > 0) {
        let tans = false;
        await talkWith(player, npc, [
            greeting,
            tanner => [
                Mood.happy,
                hides === 1
                    ? 'I see you have brought me a hide. Would you like me to tan it for you?'
                    : 'I see you have brought me some hides. Would you like me to tan them for you?',
            ],
            options =>
                titled(SAY, [
                    'Yes please.',
                    [player => [Mood.happy, 'Yes please.'], execute(() => (tans = true))],
                    'No thanks.',
                    [
                        player => [Mood.bored, 'No thanks.'],
                        tanner => [Mood.neutral, `Very well, ${player.appearance.gender === 0 ? 'sir' : 'madam'}, as you wish.`],
                    ],
                ]),
        ]);
        if (tans) {
            openTanning(player, USUAL_PRICES);
        }
        return;
    }
    await talkWith(player, npc, [
        greeting,
        options =>
            titled(SAY, [
                'Can I buy some leather then?',
                [
                    player => [Mood.quiz, 'Can I buy some leather then?'],
                    tanner => [
                        Mood.neutral,
                        "I make leather from animal hides. Bring me some cowhides and one gold coin per hide, and I'll tan them into soft leather for you.",
                    ],
                ],
                'Leather is rather weak stuff.',
                [
                    player => [Mood.neutral, 'Leather is rather weak stuff.'],
                    tanner => [
                        Mood.happy,
                        "Normal leather may be quite weak, but it's very cheap - I make it from cowhides for only 1 gp per hide - and it's so easy to craft that anyone can work with it.",
                    ],
                    tanner => [
                        Mood.happy,
                        "Alternatively you could try hard leather. It's not so easy to craft, but I only charge 3 gp per cowhide to prepare it, and it makes much sturdier armour.",
                    ],
                    tanner => [
                        Mood.happy,
                        'I can also tan snake hides and dragonhides, suitable for crafting into the highest quality armour for rangers.',
                    ],
                    player => [Mood.bored, "Thanks, I'll bear it in mind."],
                ],
            ]),
    ]);
};

/** A hide used on a tanner is one to tan; leather, or anything else, he has no use for. */
const useOnTanner: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    if (isOneOf(HIDES, item.itemId)) {
        openTanning(player, USUAL_PRICES);
        return;
    }
    const line = isOneOf(LEATHERS, item.itemId) ? 'Er... I have no use for that, I make the stuff!' : 'Er... Thanks, but no thanks!';
    await talkWith(player, npc, [tanner => [Mood.confused, line]]);
};

const talkToSbott: npcInteractionActionHandler = async ({ player, npc }) => {
    const hides = hidesHeld(player) > 0;
    let choice = '';
    const pick = (chosen: string) => [execute(() => (choice = chosen))];
    await talkWith(player, npc, [
        tanner => [Mood.neutral, 'Hello stranger. Would you like me to tan any hides for you?'],
        tanner => [
            Mood.neutral,
            'Soft leather - 2 gp per hide\nHard leather - 5 gp per hide\nSnakeskins - 25 gp per hide\nDragon leather - 45 gp per hide.',
        ],
        options =>
            titled(SAY, [
                ...(hides ? ['Yes please.', pick('tan')] : []),
                'Why are you so expensive?',
                pick('expensive'),
                hides ? "No thanks, I'm not interested." : "No thanks, I haven't any hides.",
                pick('no'),
            ]),
    ]);
    if (choice === 'expensive') {
        choice = hides ? '' : 'no';
        const heard = await talkWith(player, npc, [
            player => [Mood.quiz, 'Why are you so expensive? The tanner in Al-Kharid is almost half the price!'],
            tanner => [
                Mood.neutral,
                "Hey, I charge more because I'm worth it! I deal in bulk, and I work extremely quickly. You'll see for yourself!",
            ],
            tanner => [Mood.neutral, "You got a lot of hides you want tanning quickly? I'm your guy!"],
            tanner => [Mood.neutral, 'So you got hides for me to tan, or are you just gonna bust my chops about prices all day?'],
            ...(hides
                ? [(options: unknown) => titled(SAY, ['Yes please.', pick('tan'), "No thanks, I'm not interested.", pick('no')])]
                : []),
        ]);
        if (!heard) {
            return;
        }
    }
    if (choice === 'tan') {
        openTanning(player, SBOTT_PRICES);
    } else if (choice === 'no') {
        await talkWith(
            player,
            npc,
            hides
                ? [
                      player => [Mood.bored, "No thanks, I'm not interested."],
                      tanner => [Mood.neutral, "Okay; you change your mind, you come see me. I'm your guy!"],
                  ]
                : [
                      player => [Mood.neutral, "No thanks, I haven't any hides."],
                      tanner => [Mood.neutral, "Fair enough. I can't tan what you don't bring me."],
                  ],
        );
    }
};

/** What the Leatherworker knows, by the option that asks. */
const LEATHERS_EXPLAINED: Record<string, { asks: string; answers: string[] }> = {
    'Ordinary leather.': {
        asks: 'Ordinary leather.',
        answers: ['I can work one piece of cow hide into ordinary leather. It only costs one piece of gold.'],
    },
    'Hard leather.': {
        asks: 'Hard leather.',
        answers: [
            'Hard leather is made by specially treating normal leather by wetting and drying several times.',
            "It's then treated with pine oils. It's harder wearing than ordinary leather.",
        ],
    },
    'Snakeskin.': {
        asks: 'Snake skins.',
        answers: [
            'I can work one piece of snake hide into a snakeskin. It only costs 15 pieces of gold. Snakeskin armour is great for intermediate level rangers and provides more defence than hard and studded leather.',
        ],
    },
    'Dragonhide leather.': {
        asks: 'Dragonhide leather.',
        answers: [
            'Dragon leather is made from dragonhides. One piece of hide can be worked into one piece of dragon leather. It costs 20 coins each piece.',
            'Dragon leather is hard-wearing and has excellent flexibility. You can make strong and supple armour with this.',
        ],
    },
};

const talkToLeatherworker: npcInteractionActionHandler = async ({ player, npc }) => {
    let tans = false;
    let again = true;
    let opening: DialogueTree = [player => [Mood.happy, 'Hello.'], tanner => [Mood.happy, 'Can I help you?']];
    while (again) {
        again = false;
        const explained: { asks: string; answers: string[] }[] = [];
        const heard = await talkWith(player, npc, [
            ...opening,
            options => [
                ...(hidesHeld(player) > 0 ? ["I'd like you to tan something for me.", [execute(() => (tans = true))]] : []),
                'What do you do here?',
                [
                    player => [Mood.happy, 'What do you do here?'],
                    tanner => [Mood.happy, 'Well, I can cure plain cowhides into pieces of leather ready for crafting.'],
                    tanner => [
                        Mood.happy,
                        'I work with ordinary, hard or dragonhide leather and also snakeskin. What would you like to know about?',
                    ],
                    options => [
                        ...Object.entries(LEATHERS_EXPLAINED).flatMap(([option, leather]) => [
                            option,
                            [execute(() => explained.push(leather))],
                        ]),
                        "I'm bored of leather already.",
                        [
                            player => [Mood.bored, "I'm bored of leather already."],
                            tanner => [Mood.neutral, 'You may be bored now, but an arrow in the backside will soon fix that!'],
                        ],
                    ],
                ],
                'No thanks.',
                [player => [Mood.neutral, 'No thanks.'], tanner => [Mood.neutral, 'Suit yourself.']],
            ],
        ]);
        const [leather] = explained;
        if (heard && leather) {
            again = true;
            opening = [
                player => [Mood.neutral, leather.asks],
                ...leather.answers.map(answer => (tanner: Npc) => [Mood.happy, answer]),
                tanner => [Mood.happy, 'Is there anything else I can help you with?'],
            ];
        }
    }
    if (tans) {
        openTanning(player, USUAL_PRICES);
    }
};

const plugin: ContentPlugin = {
    pluginId: 'rs:tanners',
    hooks: [
        { type: 'npc_interaction', npcs: TANNERS, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkToTanner },
        {
            type: 'npc_interaction',
            npcs: TANNERS,
            options: 'trade',
            walkTo: true,
            handler: ({ player }) => openTanning(player, USUAL_PRICES),
        },
        { type: 'npc_interaction', npcs: SBOTT, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkToSbott },
        {
            type: 'npc_interaction',
            npcs: SBOTT,
            options: 'trade',
            walkTo: true,
            handler: ({ player }) => openTanning(player, SBOTT_PRICES),
        },
        {
            type: 'npc_interaction',
            npcs: LEATHERWORKER,
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkToLeatherworker,
        },
        { type: 'item_on_npc', npcs: TANNERS, walkTo: true, handler: useOnTanner },
        { type: 'button', widgetId: TANNING_SCREEN, buttonIds: TAN_BUTTONS, handler: ({ player, buttonId }) => tan(player, buttonId) },
    ],
};

export default plugin;
