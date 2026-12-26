import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import { shopFor } from '@plugins/items/capes/skillcape-shops';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The Ranging Guild's armour salesman (682). His talk is the OSRS wiki's Transcript:Armour salesman (rev 14672736),
 * which Lost City 377's armour_salesman.rs2 (289's) matches line for line, menus that come round again and all; the
 * moods are the script's. His "Can you tell me about your cape?" (skillcapes came on 18 Oct 2006) is the transcript's
 * less its perk sentence ("The Cape of Ranging has been modified by Ava...", OSRS's, after 3 Dec 2015); no source of the
 * time has it. He sells the cape in his shop (skillcape-shops.ts). Trade is the shops plugin's.
 */
type Menu = 'main' | 'topics' | 'armours' | 'accessories' | null;

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const participants = [player, { npc, key: 'salesman' }];
    let menu: Menu = null;
    let shop = false;
    const goTo = (next: Menu) => execute(() => (menu = next));
    const enough: DialogueTree = [
        player => [Mood.neutral, `I've seen enough, thanks.`],
        salesman => [Mood.neutral, `Very good, adventurer.`],
    ];

    await dialogue(participants, [
        player => [Mood.happy, `Good day to you.`],
        salesman => [Mood.happy, `And to you. Can I help you?`],
        goTo('main'),
    ]);

    while (menu) {
        const at: Menu = menu;
        menu = null;
        if (at === 'main') {
            await dialogue(participants, [
                options => [
                    `What do you do here?`,
                    [
                        player => [Mood.happy, `What do you do here?`],
                        salesman => [
                            Mood.neutral,
                            `I am a supplier of leather armours and accessories. Ask and I will tell you what I know.`,
                        ],
                        goTo('topics'),
                    ],
                    `I'd like to see what you sell.`,
                    [
                        player => [Mood.happy, `I'd like to see what you sell.`],
                        salesman => [Mood.happy, `Indeed, cast your eyes on my wares, adventurer.`],
                        execute(() => (shop = true)),
                    ],
                    // UNVERIFIED (NS-32): his cape talk is the OSRS wiki's, less its 2015 perk sentence. Its first two
                    // faces are recorded (OSRS 3131 t9872, Hickton). A 2006-07 screenshot or guide would settle it.
                    `Can you tell me about your cape?`,
                    [
                        player => [Mood.quiz, `Can you tell me about your cape?`],
                        salesman => [
                            Mood.happy,
                            `Certainly! Skillcapes are a symbol of achievement. Only people who have mastered a skill and reached level 99 can get their hands on them and gain the benefits they carry.`,
                        ],
                        salesman => [Mood.neutral, `Is there anything else I can help you with?`],
                        goTo('main'),
                    ],
                    `I've seen enough, thanks.`,
                    enough,
                ],
            ]);
        } else if (at === 'topics') {
            await dialogue(participants, [
                options => [
                    `Tell me about your armours.`,
                    [
                        player => [Mood.happy, `Tell me about your armours.`],
                        salesman => [Mood.happy, `I have normal, studded and hard types.`],
                        goTo('armours'),
                    ],
                    `Tell me about your accessories.`,
                    [
                        player => [Mood.happy, `Tell me about your accessories.`],
                        salesman => [
                            Mood.happy,
                            `Ah yes we have a new range of accessories in stock. Essential items for an archer like you.`,
                        ],
                        salesman => [Mood.happy, `We have vambraces, chaps, cowls and coifs.`],
                        goTo('accessories'),
                    ],
                    `I've seen enough, thanks.`,
                    enough,
                ],
            ]);
        } else if (at === 'armours') {
            await dialogue(participants, [
                options => [
                    `Tell me about normal leather.`,
                    [
                        player => [Mood.neutral, `Tell me about normal leather.`],
                        salesman => [Mood.happy, `Indeed, leather armour is excellent for archers. It's supple and not very heavy.`],
                        goTo('armours'),
                    ],
                    `What's studded leather?`,
                    [
                        player => [Mood.neutral, `What's studded leather?`],
                        salesman => [Mood.happy, `Ah, now that's leather covered with studs. It's more protective than ordinary leather.`],
                        goTo('armours'),
                    ],
                    `What's hard leather?`,
                    [
                        player => [Mood.neutral, `What's hard leather?`],
                        salesman => [
                            Mood.happy,
                            `Hard leather is specially treated using oils and drying methods to create a hard-wearing armour.`,
                        ],
                        goTo('armours'),
                    ],
                    `Enough about armour.`,
                    [
                        player => [Mood.neutral, `Enough about armour.`],
                        salesman => [Mood.neutral, `As you wish, traveller.`],
                        goTo('topics'),
                    ],
                ],
            ]);
        } else {
            await dialogue(participants, [
                options => [
                    `Tell me about vambraces.`,
                    [
                        player => [Mood.happy, `Tell me about vambraces.`],
                        salesman => [Mood.happy, `Ah yes, vambraces. These useful items are for your arms.`],
                        salesman => [Mood.happy, `A protective sheath that favours the bow and arrow. An essential purchase.`],
                        goTo('accessories'),
                    ],
                    `Tell me about chaps.`,
                    [
                        player => [Mood.happy, `Tell me about chaps.`],
                        salesman => [
                            Mood.neutral,
                            `Chaps have two functions: firstly to protect your legs, and secondly for ease of reloading arrows.`,
                        ],
                        salesman => [Mood.neutral, `I can highly recommend these to you for quick archery.`],
                        goTo('accessories'),
                    ],
                    `Tell me about cowls.`,
                    [
                        player => [Mood.happy, `Tell me about cowls.`],
                        salesman => [Mood.happy, `The cowl is a soft leather hat, ideal for protection with maneuverability.`],
                        salesman => [Mood.happy, `These are highly favoured with our guards.`],
                        goTo('accessories'),
                    ],
                    `Tell me about coifs.`,
                    [
                        player => [Mood.happy, `Tell me about coifs.`],
                        salesman => [
                            Mood.happy,
                            `The coif is a specialized cowl, that has extra chain protection to keep your neck and shoulders safe.`,
                        ],
                        salesman => [Mood.happy, `An excellent addition to our range, traveller.`],
                        goTo('accessories'),
                    ],
                    `Enough about accessories.`,
                    [player => [Mood.neutral, `Enough about accessories.`], salesman => [Mood.happy, `As you wish.`], goTo('topics')],
                ],
            ]);
        }
    }
    if (shop) {
        shopFor(player, 'rs:shop/ranging_guild_armourshop')?.open(player);
    }
};

export default {
    pluginId: 'rs:armour_salesman',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: 'rs:armour_salesman',
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talk,
        },
    ],
};
