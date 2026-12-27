import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import * as poisonedWeapons from '../../../../data/config/poisoned-weapons.json';
import { seesHunt } from './hunt';
import {
    MONKEY_BONES,
    MONKEY_CORPSE,
    MONKEY_SKIN,
    SEAWEED,
    STUFFED_MONKEY,
    type Spear,
    Stage,
    Tamayu,
    sonWillReturn,
    stageOf,
    stateOf,
    update,
} from './stages';
import { boxShuts, saysMore, staysPut, talk } from './talk';

/** Tamayu, the eldest son, in the jungle south-east of the village: tbwt_tamayu.rs2 and OSRS 75, t4461 to 4699. */
const Seq = { drinks: 829, skins: 896 };
const DRINKS_TICKS = 3;
const SKINS_TICKS = 3;
const DOSES_NEEDED = 4;
/** By how much is in them. */
const AGILITY_POTIONS: Record<string, number> = {
    'rs:agility_potion_4': 4,
    'rs:agility_potion_3': 3,
    'rs:agility_potion_2': 2,
    'rs:agility_potion_1': 1,
};

const BEFORE = [`Die! Die!!`, `Move, lest I slay not the beast but you!`, `Get out of my way! Argh! I'm hunting!`];

const to = (player: Player, step: number): void => {
    if (stateOf(player).tamayu < step) {
        update(player, { tamayu: step });
    }
};

/** Every spear, clean or not, for what it does on the hunt: iron or better hurts the beast enough (tip.it, 5 May 2006: "iron or better"). */
const SPEARS = new Map<string, Spear>(
    Object.entries(poisonedWeapons.forms)
        .filter(([clean]) => clean.endsWith('_spear'))
        .flatMap(([clean, forms]) =>
            [clean, ...forms].map((form): [string, Spear] => [
                form,
                {
                    isGoodEnough: clean !== 'rs:bronze_spear',
                    poison: form === clean ? 'none' : form.endsWith('_kp') ? 'karambwan' : 'weapon',
                },
            ]),
        ),
);

/** Whether the next hunt is his last. */
const isArmed = (player: Player): boolean => {
    const { spear, agilityDoses } = stateOf(player);
    return spear.isGoodEnough && spear.poison === 'karambwan' && agilityDoses >= DOSES_NEEDED;
};

const bringsNews = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Tamayu, I bring good news. Trufitus has communed with the gods -  your village is once again safe.`],
    player => [Mood.neutral, `Your father requests that you return to the village.`],
    tamayu => [Mood.angry, `Then know this, stranger.`],
    execute(() => to(player, Tamayu.hunts)),
    tamayu => [
        Mood.angry,
        `I vow upon the blood of my fallen kin that I shall not set foot in that godforsaken village till I have slain the Shaikahan.`,
    ],
    player => [Mood.neutral, `You could slay it after we return to the village.`],
    tamayu => [Mood.angry, `No! Your pitiful whining tires me. Now let me prepare.`],
];

const OF_THE_BEAST = [
    `A source of indescribable evil. A beast more foul than your dreams could imagine. It hunts the jungle for anything foolish enough to cross its path.`,
    `It stands a full man's length in height. Its fore claws are sharp enough to rip through metal. In its eyes glow the embers of death.`,
];

const asks = (player: Player): DialogueTree => [
    options => [
        `Tell me more of the Shaikahan.`,
        [
            player => [Mood.neutral, `Tell me more of the Shaikahan.`],
            tamayu => [Mood.angry, OF_THE_BEAST[randomBetween(0, OF_THE_BEAST.length - 1)]],
        ],
        `How long have you been hunting the Shaikahan?`,
        [
            player => [Mood.neutral, `How long have you been hunting the Shaikahan?`],
            tamayu => [Mood.angry, `Since before I was born, stranger. It is my destiny.`],
        ],
        ...(stateOf(player).tamayu < Tamayu.wasWatched ? firstHunt : nextHunt),
        `I could slay the Shaikahan for you.`,
        [
            player => [Mood.neutral, `I could slay the Shaikahan for you.`],
            tamayu => [
                Mood.angry,
                `You offer to kill the beast for me? Stop this nonsense, lest I kill you first. It is I who must avenge the death of my kin.`,
            ],
        ],
    ],
];

const goesHunting = async (player: Player, npc: Npc): Promise<void> => {
    to(player, Tamayu.wasWatched);
    const isLast = isArmed(player);
    const isBack = await seesHunt(player, npc.position.copy(), isLast, () => to(player, Tamayu.done));
    if (isBack && !isLast) {
        // Turned to him once: nothing holds the player's look any more (75, t4548)
        player.face(npc.position.copy());
        await saysMore(player, howItWent(player));
    }
};

const firstHunt: [string, DialogueTree] = [
    `When will you succeed?`,
    [
        player => [Mood.quiz, `When will you succeed?`],
        tamayu => [Mood.neutral, `When the gods bless me with success. You may join me on my next hunt, but you may not take part.`],
        options =>
            titled('Follow Tamayu on the next hunt?', [
                `Yes`,
                [player => [Mood.neutral, `Lead the way.`], boxShuts(goesHunting)],
                `No`,
                [player => [Mood.neutral, `Perhaps later, Tamayu, first son of Timfraku.`]],
            ]),
    ],
];

const nextHunt: [string, DialogueTree] = [
    `Take me on your next hunt for the Shaikahan.`,
    [
        player => [Mood.neutral, `Take me on your next hunt for the Shaikahan.`],
        tamayu => [Mood.neutral, `Very well, but you must not interfere.`],
        boxShuts(goesHunting),
    ],
];

/**
 * Three things in turn: how nimble he was, how hard he struck, and how the beast bore it. The spaces, and his Shaikhan, are as recorded; without
 * any potion Lost City has "I simply cannot match the Shaikahan's agility!" instead.
 */
const howItWent = (player: Player): DialogueTree => {
    const { agilityDoses, spear } = stateOf(player);
    const nimble =
        agilityDoses === 0
            ? `Shaikhan is at present far too agile for me!`
            : agilityDoses < DOSES_NEEDED
              ? `I am beginning to match Shaikahan's agility!`
              : `I have matched the Shaikahan in agility! He can no longer avoid my strikes!`;
    const [well, ill] = spear.isGoodEnough ? ['and', 'but'] : ['but', 'and'];
    const bore = {
        karambwan: `... ${well} it does seem extremely sick!`,
        weapon: `... ${well}  it does seem quite sick! Perhaps another poison would be more effective?`,
        none: ` ... ${ill}  it seems to be healing too quickly!`,
    }[spear.poison];
    return [
        tamayu => [Mood.angry, nimble],
        tamayu => [Mood.angry, spear.isGoodEnough ? `I can do enough damage...` : `I cannot do enough damage with this spear... `],
        tamayu => [Mood.angry, bore],
    ];
};

const didIt = (player: Player): DialogueTree => [
    tamayu => [Mood.neutral, `I did it! I, Tamayu, first son of Timfraku, did slay the Shaikahan!`],
    tamayu => [Mood.neutral, `The deaths of my kin have been avenged. You are my witness.`],
    player => [Mood.quiz, `Worry not - I am your witness. Shall we return to the village now?`],
    tamayu => [Mood.neutral, `Yes. Go on ahead without me. I have further matters to attend to here.`],
    tamayu => [Mood.neutral, `I will meet you in the village once you have helped my brothers and spoken to my father.`],
    execute(() => sonWillReturn(player)),
];

const talkOf = (player: Player): DialogueTree => {
    if (stageOf(player) < Stage.started) {
        const line = BEFORE[randomBetween(0, BEFORE.length - 1)];
        return [tamayu => [Mood.angry, line]];
    }
    switch (stateOf(player).tamayu) {
        case Tamayu.unknown:
            to(player, Tamayu.met);
            return [
                player => [Mood.angry, `Tamayu, first son of Timfraku!`],
                tamayu => [Mood.angry, `What do you want, stranger?`],
                leadTo(bringsNews),
            ];
        case Tamayu.met:
            return bringsNews(player);
        case Tamayu.done:
        case Tamayu.rewarded:
            return didIt(player);
        default:
            return asks(player);
    }
};

export const talkToTamayu: npcInteractionActionHandler = async ({ player, npc }) => {
    await talk(player, npc, 'tamayu', talkOf(player));
};

/** The corpse goes into his hands, and what he makes of it comes out of them, even if the player has gone meanwhile. */
const skins = (corpse: string): DialogueTree => {
    const isStuffed = corpse === STUFFED_MONKEY;
    return [
        tamayu => [Mood.neutral, `Let me guess - you want me to skin that monkey. Very well: I shall, since you have assisted me.`],
        leadTo(player => {
            if (player.removeFirstItem(corpse) === -1) {
                return [];
            }
            // Of a stuffed one only plain bones are left, in Old School as well (Lost City)
            const gives = evenIfTheyLeave(player, () => {
                for (const key of isStuffed ? [MONKEY_SKIN, SEAWEED, 'rs:bones'] : [MONKEY_SKIN, MONKEY_BONES]) {
                    giveOrDrop(player, { itemId: gameId(key), amount: 1 });
                }
            });
            inHisHands.set(player, gives);
            return [
                item => [corpse, `You hand over the ${isStuffed ? 'stuffed ' : ''}monkey corpse to Tamayu.`],
                boxShuts(async (player, npc) => {
                    staysPut(npc, SKINS_TICKS);
                    npc.playAnimation(Seq.skins);
                    if (await waitsThere(player, SKINS_TICKS)) {
                        gives();
                        await saysMore(player, [
                            item => [MONKEY_SKIN, `Tamayu hands you some monkey skin${isStuffed ? ', seaweed' : ''} and bones.`],
                        ]);
                    }
                }),
            ];
        }),
    ];
};

const inHisHands = new WeakMap<Player, () => void>();

const takesPotion = (potion: string): DialogueTree => [
    leadTo(player => {
        const { agilityDoses } = stateOf(player);
        return [
            player => [
                Mood.neutral,
                agilityDoses === 0
                    ? `I've noticed you commenting on the Shaikahan's agility. Try drinking this potion.`
                    : `Tamayu, I have brought you more agility potion.`,
            ],
            leadTo(player => {
                if (player.removeFirstItem(potion) === -1) {
                    return [];
                }
                update(player, { agilityDoses: Math.min(DOSES_NEEDED, stateOf(player).agilityDoses + AGILITY_POTIONS[potion]) });
                return [item => [potion, `You hand over the agility potion to Tamayu.`], prepares, boxShuts(drinks)];
            }),
        ];
    }),
];

const prepares: DialogueTree[number] = tamayu => [Mood.neutral, `Thank you Bwana. Now I must prepare for my next hunt.`];

const drinks = async (player: Player, npc: Npc): Promise<void> => {
    staysPut(npc, DRINKS_TICKS);
    npc.playAnimation(Seq.drinks);
    if (await waitsThere(player, DRINKS_TICKS)) {
        await saysMore(player, [
            tamayu => [
                Mood.neutral,
                stateOf(player).agilityDoses < DOSES_NEEDED
                    ? `I feel much more agile, but I am not sure whether I can match the Shaikahan...`
                    : `I feel agile enough to finally match the Shaikahan!`,
            ],
        ]);
    }
};

const takesSpear = (itemKey: string, spear: Spear): DialogueTree => [
    player => [Mood.neutral, `Tamayu, try using this weapon.`],
    leadTo(player => {
        if (player.removeFirstItem(itemKey) === -1) {
            return [];
        }
        update(player, { spear });
        return [item => [itemKey, `You hand the spear to Tamayu.`], prepares];
    }),
];

const forTheOffered = (player: Player, itemKey: string): DialogueTree | undefined => {
    if (stageOf(player) < Stage.started) {
        return undefined;
    }
    const { tamayu, agilityDoses } = stateOf(player);
    const isHunting = tamayu === Tamayu.wasWatched;
    if (itemKey === MONKEY_CORPSE || itemKey === STUFFED_MONKEY) {
        return tamayu < Tamayu.done
            ? [tamayu => [Mood.angry, `I'm not going to skin that! In the jungle, we help only those who help us.`]]
            : skins(itemKey);
    }
    if (itemKey in AGILITY_POTIONS) {
        if (!isHunting) {
            return [tamayu => [Mood.neutral, `I have no interest in your potions right now. Only slaying the Shaikahan.`]];
        }
        return agilityDoses >= DOSES_NEEDED
            ? [tamayu => [Mood.neutral, `Bwana, I feel more than agile enough to slay the Shaikahan.`]]
            : takesPotion(itemKey);
    }
    const spear = SPEARS.get(itemKey);
    if (spear) {
        return isHunting
            ? takesSpear(itemKey, spear)
            : [tamayu => [Mood.neutral, `I have no interest in your weapons right now. Only slaying the Shaikahan.`]];
    }
    return tamayu === Tamayu.done ? [tamayu => [Mood.neutral, `I have no need for that now.`]] : undefined;
};

export const useOnTamayu: itemOnNpcActionHandler = async ({ player, npc, item }) => {
    const tree = forTheOffered(player, findItem(item.itemId)?.key ?? '');
    if (!tree) {
        player.sendMessage(NOTHING_INTERESTING);
        return;
    }
    try {
        await talk(player, npc, 'tamayu', tree);
    } finally {
        inHisHands.get(player)?.();
        inHisHands.delete(player);
    }
};
