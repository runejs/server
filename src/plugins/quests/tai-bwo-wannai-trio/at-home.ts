import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { findShop } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { Bones, RAW_KARAMBWAN, RUNE_SPEAR_KP, Tamayu, Tiadeche, Tinsay, stateOf, update } from './stages';
import { boxShuts, talk } from './talk';

/**
 * The three sons in their houses, once their father has paid: what each owes the player, once, and his trade after. tbwt_*_final.rs2, with
 * Tamayu's and Tinsay's words in the order of the recording (OSRS 75, t5099 to 5138).
 */
const SPEAR_STALL = 'rs:shop/tbwt_tamayu_final_inventory';
const KARAMBWAN_STALL = 'rs:shop/tbwt_tiadeche_final_inventory';
const XP = { fishing: 5000, cooking: 5000, attack: 2500, strength: 2500 } as const;

const opens =
    (shop: string) =>
    (player: Player): void =>
        findShop(shop)?.open(player);

/** Whether he knows from Tiadeche how a karambwan is cooked through. */
export const cooksKarambwanWell = (player: Player): boolean => stateOf(player).tiadeche === Tiadeche.rewarded;
/** Whether Tinsay has mended the statue for them. */
export const mayPrayAtStatue = (player: Player): boolean => stateOf(player).tinsay === Tinsay.rewarded;

const tiadecheOwes = (player: Player): DialogueTree => [
    tiadeche => [Mood.neutral, `Hello, Bwana! We three have finally returned to the village!`],
    player => [Mood.neutral, `So I see.`],
    tiadeche => [Mood.neutral, `I wish to reward you in return for helping me.`],
    tiadeche => [Mood.neutral, `I have been attempting to cook the Karambwan. As we all know, they are poisonous if not cooked properly.`],
    player => [Mood.neutral, `Yes. It's how I, or rather Tamayu, killed the Shaikahan.`],
    tiadeche => [Mood.neutral, `Indeed. I have determined precisely how long to cook them for so that they are edible.`],
    execute(() => {
        if (stateOf(player).tiadeche === Tiadeche.done) {
            update(player, { tiadeche: Tiadeche.rewarded });
            player.skills.addExp('fishing', XP.fishing);
        }
    }),
    item => [RAW_KARAMBWAN, `Tiadeche trains you in fishing technique.`],
    text => `You gain knowledge of how to properly cook Karambwan.`,
    tiadeche => [
        Mood.neutral,
        `Thanks to you, Lubufu's Karambwan monopoly is over. If you ever need some, then come to me and not the store in Brimhaven.`,
    ],
    player => [Mood.neutral, `Thanks.`],
];

const tiadecheSells: DialogueTree = [
    player => [Mood.neutral, `Hello, Tiadeche.`],
    tiadeche => [Mood.neutral, `Hello, Bwana! Would you like to buy some Karambwan?`],
    options => [
        `Yes.`,
        [player => [Mood.neutral, `Yes.`], boxShuts(opens(KARAMBWAN_STALL))],
        `No.`,
        [player => [Mood.neutral, `No.`], tiadeche => [Mood.neutral, `Very well. Let me know if you change your mind.`]],
    ],
];

export const talkToTiadecheAtHome: npcInteractionActionHandler = async ({ player, npc }) => {
    await talk(player, npc, 'tiadeche', stateOf(player).tiadeche === Tiadeche.done ? tiadecheOwes(player) : tiadecheSells);
};

/** At once, whatever he still owes: so recorded (75 t5158), where Lost City has him speak first. */
export const tradeWithTiadeche: npcInteractionActionHandler = ({ player }) => opens(KARAMBWAN_STALL)(player);

const tinsayOwes = (player: Player): DialogueTree => [
    tinsay => [Mood.neutral, `Braaar! Your meals are truly excellent, Bwana ...`],
    player => [Mood.neutral, `I'm glad to hear it.`],
    tinsay => [Mood.neutral, `... but there are some areas which could use some ... improvement.`],
    player => [Mood.quiz, `Such as?`],
    tinsay => [Mood.neutral, `Let me show you.`],
    item => [Bones.burntMarinated, `Tinsay trains you in cooking technique.`],
    execute(() => {
        if (stateOf(player).tinsay === Tinsay.done) {
            update(player, { tinsay: Tinsay.rewarded });
            player.skills.addExp('cooking', XP.cooking);
        }
    }),
    player => [Mood.neutral, `Thanks.`],
    tinsay => [
        Mood.neutral,
        `Oh, and before you go: I finally got around to repairing that statue. You might want to take a look. ... Jogre bones!`,
    ],
    player => [Mood.neutral, `Ok...`],
];

const tinsayGreets: DialogueTree = [
    player => [Mood.neutral, `Hello, Tinsay.`],
    tinsay => [Mood.neutral, `Why hello there! What are you doing back here?`],
    player => [Mood.neutral, `Just passing through.`],
];

export const talkToTinsayAtHome: npcInteractionActionHandler = async ({ player, npc }) => {
    await talk(player, npc, 'tinsay', stateOf(player).tinsay === Tinsay.done ? tinsayOwes(player) : tinsayGreets);
};

const tamayuOwes = (player: Player): DialogueTree => [
    tamayu => [Mood.neutral, `Welcome back to Tai Bwo Wannai, stranger.`],
    player => [Mood.neutral, `I no longer feel a stranger here.`],
    tamayu => [Mood.neutral, `And neither do we, thanks to you. My father has requested I give you something of value.`],
    tamayu => [Mood.neutral, `I have not much of worth to give, apart from my fighting technique.`],
    text => `Tamayu trains you in fighting technique.`,
    execute(() => {
        if (stateOf(player).tamayu === Tamayu.done) {
            update(player, { tamayu: Tamayu.rewarded });
            player.skills.addExp('attack', XP.attack);
            player.skills.addExp('strength', XP.strength);
            giveOrDrop(player, { itemId: gameId(RUNE_SPEAR_KP), amount: 1 });
        }
    }),
    item => [RUNE_SPEAR_KP, `Tamayu hands you some kind of spear.`],
    tamayu => [
        Mood.neutral,
        `This is the one thing I can give. My family have honoured me with this spear. But the honour is truly yours.`,
    ],
    player => [Mood.neutral, `Thanks.`],
    tamayu => [Mood.neutral, `Take care, Bwana.`],
];

const tamayuSells: DialogueTree = [
    player => [Mood.neutral, `Hello, Tamayu, first son of Timfraku.`],
    tamayu => [Mood.quiz, `Stranger, why you have returned?`],
    player => [Mood.neutral, `I'm just passing through.`],
    tamayu => [Mood.quiz, `Using your new found poison I have been creating spears. Would you like to buy some?`],
    options => [
        `Yes.`,
        [player => [Mood.neutral, `Yes.`], boxShuts(opens(SPEAR_STALL))],
        `No.`,
        [player => [Mood.neutral, `No.`], tamayu => [Mood.neutral, `As you wish, stranger.`]],
    ],
];

/** Our cache gives him no "Trade": his stall is opened by a word. */
export const talkToTamayuAtHome: npcInteractionActionHandler = async ({ player, npc }) => {
    await talk(player, npc, 'tamayu', stateOf(player).tamayu === Tamayu.done ? tamayuOwes(player) : tamayuSells);
};
