import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { CADAVA_BERRIES, CADAVA_POTION, QUEST_ID, Stage, carries, carriesOrBanks, stageOf } from './stages';

/**
 * The Apothecary in south-west Varrock: 2009scape's ApothecaryDialogue, which routes by stage, with 2004scape's
 * moods where it has the line. 2009scape's lines here have no chathead mood of their own.
 */
const RED_SPIDERS_EGGS = 'rs:red_spiders_eggs';
const LIMPWURT_ROOT = 'rs:limpwurt_root';
const STRENGTH_POTION_FEE = 5;
/** 2009scape hands over item 115, the three-dose strength potion. */
const STRENGTH_POTION = 'rs:strength_potion_3';

const strengthPotion = (player: Player): DialogueTree => {
    const asked: DialogueTree = [player => [Mood.neutral, `Can you make a strength potion?`]];
    if (!carries(player, RED_SPIDERS_EGGS) || !carries(player, LIMPWURT_ROOT)) {
        return [
            ...asked,
            apothecary => [
                Mood.neutral,
                `Yes, but the ingredients are a little hard to find. If you ever get them I will make it for you, for a fee.`,
            ],
            player => [Mood.neutral, `So what are the ingredients?`],
            apothecary => [Mood.neutral, `You'll need to find the eggs of the deadly red spider and a limpwurt root.`],
            apothecary => [Mood.neutral, `Oh and you'll have to pay me 5 coins.`],
            player => [Mood.neutral, `Ok, I'll look out for them.`],
        ];
    }
    if (player.hasCoins(STRENGTH_POTION_FEE) === -1) {
        // 2009scape ends the talk here with a game message
        return [
            ...asked,
            apothecary => [Mood.neutral, `Certainly, just hand over the ingredients and 5 coins.`],
            execute(() => player.sendMessage(`You need 5 gold coins to do that.`)),
        ];
    }
    return [
        ...asked,
        apothecary => [Mood.neutral, `Certainly, just hand over the ingredients and 5 coins.`],
        text => `You hand over the ingredients and money.`,
        execute(() => {
            const coins = player.hasCoins(STRENGTH_POTION_FEE);
            if (coins === -1 || !carries(player, RED_SPIDERS_EGGS) || !carries(player, LIMPWURT_ROOT)) {
                return;
            }
            const held = player.inventory.items[coins]!;
            const left = held.amount > STRENGTH_POTION_FEE ? { ...held, amount: held.amount - STRENGTH_POTION_FEE } : null;
            player.inventory.set(coins, left);
            player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, coins, left);
            player.removeFirstItem(RED_SPIDERS_EGGS);
            player.removeFirstItem(LIMPWURT_ROOT);
            player.giveItem(gameId(STRENGTH_POTION));
        }),
    ];
};

const brewsPotions = (player: Player): DialogueTree => [
    apothecary => [Mood.neutral, `I am the Apothecary. I brew potions. Do you need anything specific?`],
    options => [
        `Can you make a strength potion?`,
        strengthPotion(player),
        `Do you know a potion to make hair fall out?`,
        [
            player => [Mood.neutral, `Do you know a potion to make hair fall out?`],
            apothecary => [Mood.neutral, `I do indeed. I gave it to my mother. That's why I now live alone.`],
        ],
        `Have you got any good potions to give away?`,
        [
            player => [Mood.neutral, `Have you got any good potions to give away?`],
            apothecary => [Mood.neutral, `Sorry, charity is not my strong point.`],
        ],
        `Can you make a potion that makes it seem like I'm dead?`,
        [
            player => [Mood.neutral, `Can you make a potion that makes it seem like I'm dead?`],
            apothecary => [
                Mood.neutral,
                `What a strange and morbid request! I can as it happens. The berry of the cadava bush, prepared properly, will induce a coma so deep that you will seem to be dead. It's very dangerous.`,
            ],
            apothecary => [Mood.neutral, `I have the other ingredients, but I'll need you to bring me one bunch of cadava berries.`],
            player => [Mood.neutral, `I'll bear that in mind.`],
        ],
    ],
];

const lawrenceSentMe = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Apothecary. Father Lawrence sent me.`],
    player => [Mood.neutral, `I need a Cadava potion to help Romeo and Juliet.`],
    apothecary => [Mood.neutral, `Cadava potion. It's pretty nasty. And hard to make.`],
    apothecary => [Mood.neutral, `Wing of rat, tail of frog. Ear of snake and horn of dog.`],
    apothecary => [Mood.neutral, `I have all that, but I need some Cadava berries.`],
    apothecary => [Mood.neutral, `You will have to find them while I get the rest ready.`],
    apothecary => [Mood.neutral, `Bring them here when you have them. But be careful. They are nasty.`],
    execute(() => player.setQuestProgress(QUEST_ID, Stage.spokenApothecary)),
    player => [Mood.neutral, `Ok, thanks.`],
];

/**
 * The Apothecary mixes the potion (OSRS transcript: "The apothercary mixes the potion, creating a burst of smoke"):
 * human_apothecary_create_potion, the 435 cache's sequence of this update, with a vial in his hand. The smoke is not
 * played: no source names its spot animation, and the 435 cache has none made for it.
 */
const CREATE_POTION_ANIMATION = 3283;

const makesThePotion = (player: Player, npc: Npc): DialogueTree => {
    let handedOver = false;
    return [
        apothecary => [Mood.happy, `Well done. You have the berries.`],
        item => [CADAVA_BERRIES, `You hand over the berries, which the Apothecary shakes up in a vial of strange liquid.`],
        execute(() => {
            handedOver = player.removeFirstItem(CADAVA_BERRIES) !== -1;
            if (handedOver) {
                npc.playAnimation(CREATE_POTION_ANIMATION);
            }
        }),
        apothecary => [Mood.neutral, `Phew! Here is what you need.`],
        execute(() => {
            if (handedOver) {
                giveOrDrop(player, { itemId: gameId(CADAVA_POTION), amount: 1 });
            }
        }),
        item => [CADAVA_POTION, `The Apothecary gives you a Cadava potion.`],
    ];
};

export const talkToApothecary: npcInteractionActionHandler = ({ player, npc }) => {
    const stage = stageOf(player);
    let tree: DialogueTree;
    if (stage === Stage.spokenFather) {
        tree = lawrenceSentMe(player);
    } else if (stage === Stage.spokenApothecary && !carriesOrBanks(player, CADAVA_POTION)) {
        tree = carries(player, CADAVA_BERRIES)
            ? makesThePotion(player, npc)
            : [apothecary => [Mood.neutral, `Keep searching for those Cadava berries. They're needed for the potion.`]];
    } else {
        tree = brewsPotions(player);
    }
    dialogue([player, { npc, key: 'apothecary' }], tree);
};
