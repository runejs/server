import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import { type DialogueTree, dialogue, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { shopFor } from '@plugins/items/capes/skillcape-shops';
import { Mood } from '@plugins/quests/mesanim';
import { greets } from './cures';
import { LOAR_REMAINS, Stage, reach, setStage, stageOf, stateOf, update } from './stages';

/** Razmire Keelgan, who keeps both of Mort'ton's shops: razmire_keelgan.rs2, and OSRS 1846, t7189 to 7296, 7821 and 10384. */
const GENERAL_STORE = 'rs:shop/razmiregeneralstore';
const BUILDERS_STORE = 'rs:shop/razmirebuildingstore';
const WANTED = 5;
const TAKES = 2;

/** The shop each has asked to see: opened when the talk is over, whose end would shut it. */
const asked = new WeakMap<Player, string>();
const opens = (player: Player, shop: string): DialogueTree[number] => execute(() => asked.set(player, shop));

const thanks: DialogueTree = [player => [Mood.neutral, `Ok, thanks`]];

const killsShades = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Yes, I'll dispatch those dark and evil creatures.`],
    execute(() => reach(player, Stage.killsShades)),
    razmire => [
        Mood.neutral,
        `Great, that's what I wanted to hear. When you've done it, bring back all the remains, I want to inspect them.`,
    ],
];
const notNow: DialogueTree = [
    player => [Mood.neutral, `Sorry, not right now, I need to do something else first.`],
    razmire => [Mood.neutral, `Ok, fair enough...`],
];

const asksForFive = (title: string, mayAskOn = true): DialogueTree[number] => {
    const menu = titled(title, [
        `Yes, I'll dispatch those dark and evil creatures.`,
        [leadTo(killsShades)],
        `Sorry, not right now, I need to do something else first.`,
        notNow,
        ...(mayAskOn ? [`I have another question.`, [leadTo(questions)]] : []),
    ]);
    return options => menu;
};

const PACKED_AWAY: DialogueTree = [
    razmire => [
        Mood.neutral,
        `Well to be honest, all of my stock is packed away right now seeing as the town is all overrun with these Shades. I tell you what. You put an end to five Shades for me and I'll open the store for you!`,
    ],
    razmire => [
        Mood.neutral,
        `I have details on that dilapidated temple to the North. These shades have a purpose - they jealously guard their burial treasure! If you can do me some favours, I could help you to locate it!`,
    ],
];
const generalStoreShut = (): DialogueTree => [...PACKED_AWAY, asksForFive('Kill five Shades?')];
const buildersStoreShut = (): DialogueTree => [...PACKED_AWAY, asksForFive('Kill five Shades for Razmire?', false)];

function questions(): DialogueTree {
    return [
        options => [
            `Who are you?`,
            [
                player => [Mood.neutral, `Who are you?`],
                razmire => [
                    Mood.neutral,
                    `My name is Razmire Keelgan, I run a couple of shops in Mort'ton but don't get much custom these days.`,
                ],
                player => [Mood.neutral, `Which stores do you run?`],
                razmire => [
                    Mood.neutral,
                    `I run a general store with a few useful items, and I have a building supplies store, I'm hoping that when things get better down here, people will want to buy items to repair their buildings.`,
                ],
                options => [
                    `Can I see your general store please`,
                    [leadTo(generalStoreShut)],
                    `Can I see your build supplies store please`,
                    [leadTo(buildersStoreShut)],
                    `I have other questions for you.`,
                    [leadTo(questions)],
                ],
            ],
            `What is this place?`,
            [
                player => [Mood.neutral, `What is this place?`],
                razmire => [
                    Mood.neutral,
                    `This place is called Mort'ton, it used to be a quiet town with a specialism in death. That is to say that many burial tombs were created here in the naturally formed caves under this very village.`,
                ],
                leadTo(questions),
            ],
            `What's going on around here?`,
            [
                player => [Mood.neutral, `What's going on around here?`],
                razmire => [
                    Mood.neutral,
                    `Well, the people of the village, my usual customers... are all affected by the emanations from some place to the North East. Ulsquire can give you the name.`,
                ],
                razmire => [
                    Mood.neutral,
                    `Needless to say Herbi was working on a serum to help us and you stumbled across the recipe! I for one am grateful to you, but there's a lot left to do before Mort'ton is returned to it's former glory.`,
                ],
                leadTo(questions),
            ],
            `What are all these shadowy creatures?`,
            [
                player => [Mood.neutral, `What are all these shadowy creatures?`],
                razmire => [
                    Mood.angry,
                    `Those disgusting entities are the filth that have ruined my life. They're the restless spirits of the dead who jealously guard their burial treasure yet feed on the life force of the living.`,
                ],
                razmire => [
                    Mood.neutral,
                    `I've heard that they jealously guard their tomb treasure and that it's worth plundering. I need you to kill five shades and bring me their remains so that I can conduct some experiments. Will you do it?`,
                ],
                asksForFive('Kill five Shades?'),
            ],
            `Is there anything worth doing around here?`,
            [
                player => [Mood.neutral, `Is there anything worth doing around here?`],
                razmire => [
                    Mood.neutral,
                    `Life is a daily struggle with those Shades around here. They attack when you least expect it...it's terrifying! I tell you what, if you kill five of those Shades I'll see if I can help you out! Is it a deal?`,
                ],
                asksForFive('Kill five Shades?'),
            ],
        ],
    ];
}

const stores = (player: Player, mayAskOn: boolean): DialogueTree => [
    options => [
        `Can I see the general store please?`,
        [opens(player, GENERAL_STORE)],
        `Can I see the building store please?`,
        [opens(player, BUILDERS_STORE)],
        ...(mayAskOn ? [`I have another question.`, [leadTo(moreQuestions)]] : []),
        `Ok, thanks.`,
        thanks,
    ],
];

const asksForStore = (mayAskOn: boolean): DialogueTree => [
    player => [Mood.neutral, `Can you open a store for me?`],
    razmire => [Mood.happy, `Sure, which store do you wanna see?`],
    leadTo(player => stores(player, mayAskOn)),
];

/** With the remains handed over, and the temple not begun. */
function moreQuestions(): DialogueTree {
    return [
        options => [
            `What do you know out about the shades?`,
            [
                player => [Mood.neutral, `What do you know about the shades?`],
                razmire => [
                    Mood.neutral,
                    `Ulsqire says they're the incarnation of the dead who were interred in the tombs under Mort'ton. If you can find a way to put these spirits to rest, I'll show you a way into their lair!`,
                ],
                razmire => [
                    Mood.happy,
                    `Mind you...there must be thousands of them buried under there! Just imagine all the treasure they must have buried under there!`,
                ],
                leadTo(moreQuestions),
            ],
            `What can you tell me about that temple?`,
            [
                // UNVERIFIED (CQ-121): both games, so of August 2007, as Ulsquire is asked (OSRS 1846, t7468); Lost City 289 has "the temple"
                player => [Mood.neutral, `What can you tell me about that temple?`],
                razmire => [
                    Mood.neutral,
                    `It's ancient and has been desecrated since before I was born. I've always felt that it was quite a nice place to sit and have a picnic, quite a nice view out of the swamps of Mort Myre.`,
                ],
                razmire => [
                    Mood.neutral,
                    `I told Ulsquire that if he can afford to go half's with me on the building materials, I'd help him to try and fix it up one day. I've always wondered what it looked like back in pagan times.`,
                ],
                leadTo(moreQuestions),
            ],
            `Do you know how I could make this serum permanent?`,
            [
                player => [Mood.neutral, `Do you know how I could make this serum permanent?`],
                razmire => [
                    Mood.neutral,
                    `I'd say not my friend. That clever Flax chap was always experimentatin', I guess he was a scholarly type. He always dismissed Ulsquires learned speculations about the temple, I'd say that was a bit short sighted myself.`,
                ],
                player => [Mood.neutral, `What's that supposed to mean?`],
                razmire => [
                    Mood.neutral,
                    `Well, you made the serum yourself so I guess you'll experimentate with it. I'd say that the temple might be able to change the serum in some way. Well, yes, I guess it sounds superstitious, but what's to be lost?`,
                ],
                leadTo(moreQuestions),
            ],
            `Can you open a store for me?`,
            asksForStore(true),
            `Ok, thanks.`,
            thanks,
        ],
    ];
}

/** With the temple begun. */
function builders(): DialogueTree {
    return [
        options => [
            `What should I do when the temple is built?`,
            [
                player => [Mood.neutral, `What should I do when the temple is built?`],
                razmire => [
                    Mood.neutral,
                    `Well, you could always have a nice picnic... oh.. but then there's the problem with the Shades... hmmm, not nice... not nice at all! Well, I'll be honest, I don't really know! But I bet Ulsquire will know.`,
                ],
                leadTo(builders),
            ],
            `The Shades keep knocking the temple down!`,
            [
                player => [Mood.neutral, `The Shades keep knocking the temple down!`],
                razmire => [
                    Mood.neutral,
                    `Interesting...perhaps they have something against the temple? Perhaps it represents something bad to them? Hmm, interesting stuff, but you'd best speak to Ulsquire about that sort of thing... do you need any supplies?`,
                ],
                leadTo(builders),
            ],
            `I keep running out of building materials!`,
            [
                player => [Mood.neutral, `I keep running out of building materials!`],
                razmire => [Mood.neutral, `Oh really... that's interesting... I have just the thing for you!`],
                leadTo(player => [opens(player, BUILDERS_STORE)]),
            ],
            `Can you open a store for me?`,
            asksForStore(false),
            `Ok, thanks.`,
            thanks,
        ],
    ];
}

const takesRemains = (player: Player): DialogueTree => {
    const asked: DialogueTree = [
        razmire => [Mood.happy, `Hey, have you killed the five shades yet?`],
        player => [Mood.neutral, `Yes I have actually!`],
    ];
    if (player.inventory.amount(LOAR_REMAINS) < WANTED) {
        return [
            ...asked,
            razmire => [Mood.happy, `Hmm, yes, but you don't have the five shade remains I asked of you! Come back when you have them.`],
        ];
    }
    return [
        ...asked,
        execute(() => {
            for (let taken = 0; taken < TAKES; taken++) {
                player.removeFirstItem(LOAR_REMAINS);
            }
            setStage(player, Stage.remainsToRazmire);
        }),
        item => [LOAR_REMAINS, `Razmire takes two Shade remains.`],
        razmire => [
            Mood.happy,
            `Great, I'll experiment on these! I think that Ulsquire might be keen to see some shade remains, if you take some over to him, he can possibly give you some extra information about them.`,
        ],
        razmire => [
            Mood.happy,
            `Now that you've slayed some of those nasty shades, I feel motivated to help you out, I can trade with you now if you like.`,
        ],
        leadTo(player => stores(player, true)),
    ];
};

const tellsOfLair = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Hey, I've laid a Shade to rest, can you tell me where the Shade lair is now?`],
    execute(() => update(player, { knowsLair: true })),
    razmire => [
        Mood.neutral,
        `Yeah, great job on putting that Shade to rest. The entrance to the Shade Lair is due North of my shop. Good hunting in the lair my friend!`,
    ],
];

const saysByStage = (player: Player): DialogueTree => {
    const stage = stageOf(player);
    if (stage < Stage.killsShades) {
        return questions();
    }
    if (stage < Stage.killedFive) {
        return [
            razmire => [Mood.happy, `Hey, have you killed the five shades yet?`],
            player => [Mood.neutral, `No, not yet!`],
            razmire => [
                Mood.neutral,
                `Come back then when you have. And remember to bring me the remains, Ulsquire seems to think we might be able to send these poor souls to a better place.`,
            ],
        ];
    }
    if (stage === Stage.killedFive) {
        return takesRemains(player);
    }
    if (stage <= Stage.knowsOfTemple) {
        return [razmire => [Mood.happy, `Hello again...what can I do for you now?`], ...stores(player, true)];
    }
    if (stage === Stage.rebuildsTemple) {
        return [
            player => [Mood.neutral, `Hello there, I've started repairing the temple.`],
            razmire => [Mood.happy, `That's great, carry on the good work.`],
            ...builders(),
        ];
    }
    return [...(stage >= Stage.litPyre && !stateOf(player).knowsLair ? tellsOfLair(player) : []), ...asksForStore(false)];
};

type Talk = Pick<NpcInteractionAction, 'player' | 'npc'>;

const talk = async ({ player, npc }: Talk, tree: DialogueTree): Promise<void> => {
    asked.delete(player);
    const isHeardOut = await dialogue([player, { npc, key: 'razmire' }, { npc, key: 'npc' }], tree);
    const shop = asked.get(player);
    if (isHeardOut && shop) {
        shopFor(player, shop)?.open(player);
    }
};

export const talkToRazmire = (action: Talk): Promise<void> =>
    talk(action, [...greets(action.player, 'razmire'), leadTo(player => saysByStage(player))]);

/** His shops by the two options of his menu. */
export const tradeWithRazmire =
    (shop: 'general' | 'builders') =>
    async (action: Talk): Promise<void> => {
        const { player } = action;
        const stage = stageOf(player);
        if (stage >= Stage.remainsToRazmire) {
            shopFor(player, shop === 'general' ? GENERAL_STORE : BUILDERS_STORE)?.open(player);
        } else if (stage >= Stage.killsShades) {
            await talk(action, [
                razmire => [Mood.neutral, `Have you killed those Shades yet?`],
                player => [Mood.neutral, `No, sorry, not yet.`],
                razmire => [Mood.neutral, `Well, come back when you have.`],
            ]);
        } else {
            await talk(action, shop === 'general' ? generalStoreShut() : buildersStoreShut());
        }
    };
