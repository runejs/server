import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, goto } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { canAffordSkillcape, hasRoomForSkillcape, isMaster, sellSkillcape } from '@plugins/items/capes/skillcape-sale';
import { Mood } from '@plugins/quests/mesanim';

/**
 * Brother Jered, upstairs in the Edgeville monastery: he blesses a strung silver star, which makes it a holy symbol, and
 * since 18 Oct 2006 sells the Skillcape of Prayer. The words are the OSRS wiki's Transcript:Brother Jered (rev 15230884)
 * and, where that has the cape's later perk or leaves 99 Prayer with a star open, the RS3 wiki's (rev 36767123). The
 * blessing's box (after a picture of 2006), the word on a star without a string and the moods, but for the cape's sale
 * as recorded (OSRS 3131 t14245 to t14673), are Lost City 377's
 * brother_jered.rs2; it has no cape, so the cape's lines are neutral.
 */
const UNSTRUNG = 'rs:unstrung_symbol';
const UNBLESSED = 'rs:unblessed_symbol';
const HOLY = 'rs:holy_symbol';
const HOOD = 'rs:prayer_hood';

const holds = (player: Player, key: string): boolean => player.inventory.has(gameId(key));

const bless = (player: Player): boolean => {
    const slot = player.inventory.findIndex(gameId(UNBLESSED));
    if (slot === -1) {
        return false;
    }
    player.inventory.set(slot, { itemId: gameId(HOLY), amount: 1 });
    return true;
};

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'jered' }];
    let wants: 'blessing' | 'cape' | null = null;

    const noThankYou: DialogueTree = [player => [Mood.quiz, `No thank you.`]];
    const aboutCape = [
        `Tell me about the Skillcape of Prayer.`,
        [
            player => [Mood.neutral, `Tell me about the Skillcape of Prayer.`],
            jered => [
                Mood.neutral,
                `The Skillcape of Prayer is the hardest of all the skillcapes to get; it requires much devotion to acquire but also imbues the wearer with the ability to briefly fly! Is there something else I can do for you?`,
            ],
            options => [
                `Yes, what else can you do for a bold adventurer like myself?`,
                [goto('tag_JERED_HELP')],
                `No, thank you.`,
                noThankYou,
            ],
        ],
    ];

    const withStar = (master: boolean): DialogueTree => [
        jered => [
            Mood.neutral,
            master
                ? `Well I can bless that star of Saradomin you have.`
                : `Well I can bless that star of Saradomin you have, or I could tell you about the Skillcape of Prayer!`,
        ],
        options => [
            `Bless star, please.`,
            [player => [Mood.quiz, `Yes please.`], execute(() => (wants = 'blessing'))],
            ...(master ? [] : aboutCape),
            `None of those, thanks.`,
            noThankYou,
        ],
    ];
    const sellsCape: DialogueTree = [
        jered => [Mood.neutral, `Well, seeing as you are so devout in praising the gods, I could sell you a Skillcape of Prayer.`],
        options => {
            const cantAfford = [
                player => [Mood.sad, `No thanks, I can't afford one of those.`],
                jered => [Mood.neutral, `I am sorry to hear that. If you should find yourself in wealthier times come back and see me.`],
            ];
            return [
                `Yes, please. So few people have Skillcapes of Prayer!`,
                [
                    player => [Mood.happy, `Yes, please. So few people have Skillcapes of Prayer!`],
                    jered => [
                        Mood.neutral,
                        `One as pious as you has certainly earned the right to wear one, but the monastery requires a donation of 99000 coins for the privilege.`,
                    ],
                    options => [
                        `I'm afraid I can't afford that.`,
                        cantAfford,
                        `I am always happy to contribute towards the monastery's upkeep.`,
                        [
                            player => [Mood.happy, `I am always happy to contribute towards the monastery's upkeep.`],
                            execute(() => (wants = 'cape')),
                        ],
                    ],
                ],
                `No thanks, I can't afford one of those.`,
                cantAfford,
            ];
        },
    ];
    const tellsOf: DialogueTree = [
        jered => [Mood.neutral, `I can tell you about holy symbols or the Skillcape of Prayer.`],
        options => [
            `Tell me about holy symbols.`,
            [
                player => [Mood.quiz, `Tell me about holy symbols.`],
                jered => [
                    Mood.neutral,
                    `If you have a silver star, which is the holy symbol of Saradomin, then I can bless it. Then if you are wearing it, it will help you when you are praying.`,
                ],
            ],
            ...aboutCape,
        ],
    ];
    const help = (): DialogueTree => {
        const master = isMaster(player, 'prayer');
        if (holds(player, UNBLESSED)) {
            return withStar(master);
        }
        if (master) {
            return sellsCape;
        }
        return holds(player, UNSTRUNG)
            ? [jered => [Mood.neutral, `Well if you put a string on that holy symbol I can bless it for you.`]]
            : tellsOf;
    };

    await dialogue(participants, [
        options => [
            `What can you do to help a bold adventurer like myself?`,
            [(player, tag_JERED_HELP) => [Mood.happy, `What can you do to help a bold adventurer like myself?`], ...help()],
            `Praise be to Saradomin!`,
            [player => [Mood.short, `Praise be to Saradomin!`], jered => [Mood.short, `Yes! Praise he who brings life to this world.`]],
        ],
    ]);

    if (wants === 'blessing' && bless(player)) {
        await dialogue(participants, [
            item => [
                HOLY,
                `You give Jered the symbol.\nJered closes his eyes and places his hand on the symbol.\nHe softly chants.\nJered passes you the holy symbol.`,
            ],
        ]);
    } else if (wants === 'cape') {
        if (!canAffordSkillcape(player)) {
            await dialogue(participants, [
                player => [Mood.sad, `But, unfortunately, I don't have enough money with me.`],
                jered => [Mood.neutral, `Well, come back and see me when you do.`],
            ]);
            return;
        }
        if (!hasRoomForSkillcape(player)) {
            await dialogue(participants, [
                jered => [
                    Mood.neutral,
                    `Unfortunately all Skillcapes are only available with a free hood, it's part of a skill promotion deal; buy one get one free, you know. So you'll need to free up some inventory space before I can sell you one.`,
                ],
            ]);
            return;
        }
        sellSkillcape(player, 'prayer', HOOD);
        await dialogue(participants, [jered => [Mood.happy, `Excellent! Wear that cape with pride my friend.`]]);
    }
};

export default {
    pluginId: 'rs:brother_jered',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:brother_jered',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
