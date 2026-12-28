import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import type { DialogueTree } from '@engine/world/actor/dialogue';
import { dialogue, execute, goto, leadTo } from '@engine/world/actor/dialogue';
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
/** Of four doses: the RuneScape wiki of 15 December 2007, and Lost City 377. */
const STRENGTH_POTION = 'rs:strength_potion_4';
/** "This is meant to be good for spots." */
const SPOT_CREAM = 'rs:potion';

const hasForStrength = (player: Player): boolean =>
    carries(player, RED_SPIDERS_EGGS) && carries(player, LIMPWURT_ROOT) && player.hasCoins(STRENGTH_POTION_FEE) !== -1;

/**
 * With all he asks for in the pack it is offered to him, on film from first to last: -tUhc9naLbo, 26 May 2007, 1:51 to 2:06. Without, his words are both
 * RuneScape's transcript's and 2009scape's.
 */
const strengthPotion = (player: Player): DialogueTree => {
    const asked: DialogueTree = [player => [Mood.neutral, `Can you make a strength potion?`]];
    if (!hasForStrength(player)) {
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
    return [
        ...asked,
        player => [Mood.happy, `I have the root and spiders eggs needed to make it.`],
        apothecary => [Mood.neutral, `Well give me them and 5 gold and I'll make you your potion.`],
        options => [
            `Yes ok.`,
            [
                player => [Mood.happy, `Yes ok.`],
                text => `You give a limpwurt root, some red spiders eggs and 5 coins to the Apothecary. The Apothecary brews up a potion.`,
                leadTo(() => (brewsStrength(player) ? [text => `The Apothecary gives you a strength potion.`] : [])),
            ],
            `No thanks.`,
            [player => [Mood.neutral, `No thanks.`]],
        ],
    ];
};

/** The things for the potion, if they are all there still. */
const brewsStrength = (player: Player): boolean => {
    if (!hasForStrength(player)) {
        return false;
    }
    const coins = player.hasCoins(STRENGTH_POTION_FEE);
    const held = player.inventory.items[coins]!;
    const left = held.amount > STRENGTH_POTION_FEE ? { ...held, amount: held.amount - STRENGTH_POTION_FEE } : null;
    player.inventory.set(coins, left);
    player.outgoingPackets.sendUpdateSingleWidgetItem(widgets.inventory, coins, left);
    player.removeFirstItem(RED_SPIDERS_EGGS);
    player.removeFirstItem(LIMPWURT_ROOT);
    player.giveItem(gameId(STRENGTH_POTION));
    return true;
};

/**
 * He gives his spot cream away at times, one at a time (the RuneScape wiki of 15 December 2007 has it, the words are Lost City 377's and RuneScape's transcript's).
 *
 * UNVERIFIED (FL-6): how often: every other time, as Lost City has it. A count of many who asked him would settle it.
 */
const givesAway = (player: Player): DialogueTree => {
    if (randomBetween(1, 2) === 1) {
        return [apothecary => [Mood.sad, `Sorry, charity is not my strong point.`]];
    }
    if (carries(player, SPOT_CREAM)) {
        return [apothecary => [Mood.happy, `Only that spot cream. Hope you enjoy it.`]];
    }
    giveOrDrop(player, { itemId: gameId(SPOT_CREAM), amount: 1 });
    return [apothecary => [Mood.neutral, `Ok then. Try this potion.`]];
};

const brewsPotions = (player: Player): DialogueTree => [
    // Two boxes, as Lost City 377 has them and aY_iTO5mqSo (26 February 2013), 11:11
    apothecary => [Mood.neutral, `I am the Apothecary.`],
    apothecary => [Mood.neutral, `I have potions to brew. Do you need anything specific?`],
    options => [
        `Can you make a strength potion?`,
        strengthPotion(player),
        `Do you know a potion to make hair fall out?`,
        [
            player => [Mood.neutral, `Do you know a potion to make hair fall out?`],
            apothecary => [Mood.neutral, `I do indeed. I gave it to my mother. That's why I now live alone.`],
        ],
        `Have you got any good potions to give away?`,
        [player => [Mood.neutral, `Have you got any good potions to give away?`], leadTo(() => givesAway(player))],
        `Can you make a potion that makes it seem like I'm dead?`,
        [
            // This question and his two answers are 2009scape's, and word for word on RuneScape's page of him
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

/**
 * What he is asked about the berries: the menu is on three films (LoKzbkkwbfM, 30 July 2007, 8:19; VjKTYp7oDaY, 12 November 2007, 0:56;
 * 2ITKaS_a2Qg, 26 November 2007, 2:01), his three answers and the menu that comes back after each on aY_iTO5mqSo (26 February 2013), 7:04 to
 * 7:26.
 */
const aboutTheBerries: DialogueTree = [
    (options, tag_BERRY_QUESTIONS) => [
        `What do these berries look like?`,
        [
            player => [Mood.quiz, `What do these berries look like?`],
            apothecary => [
                Mood.neutral,
                `They're a nice bright pink colour, with green leaves, stalks are a pale brown colour...you can't miss them. They look pretty tasty, but I wouldn't advise eating them.`,
            ],
            goto('tag_BERRY_QUESTIONS'),
        ],
        `Where can I get these berries?`,
        [
            player => [Mood.quiz, `Where can I get these berries?`],
            apothecary => [
                Mood.neutral,
                `I think I saw some recently in the local vicinity. Oh yes, that's right! There was a little bit of commotion when some kids visited the south eastern Varrock mining pit. The trip was disrupted because some kids`,
            ],
            apothecary => [
                Mood.neutral,
                `had found some cadavaberry bushes and they started picking them. They wrapped that trip up pretty quickly!`,
            ],
            goto('tag_BERRY_QUESTIONS'),
        ],
        `How are these berries dangerous?`,
        [
            player => [Mood.quiz, `How are these berries dangerous?`],
            apothecary => [
                Mood.neutral,
                `Hmm, they're generally Ok, but if handled improperly they can be a bit nasty. And I certainly wouldn't advise drinking the potion!`,
            ],
            goto('tag_BERRY_QUESTIONS'),
        ],
        `Ok, thanks.`,
        [player => [Mood.neutral, `Ok, thanks.`]],
    ],
];

/** Asked for the potion, he sends them for the berries; the quest goes on from there. */
const lawrenceSentMe = (player: Player): DialogueTree => [
    player => [Mood.neutral, `Apothecary. Father Lawrence sent me.`],
    player => [Mood.neutral, `I need a Cadava potion to help Romeo and Juliet.`],
    apothecary => [Mood.neutral, `Cadava potion. It's pretty nasty. And hard to make.`],
    apothecary => [Mood.neutral, `Wing of rat, tail of frog.\nEar of snake and horn of dog.`],
    apothecary => [Mood.neutral, `I have all that, but I need some Cadava berries.`],
    apothecary => [Mood.neutral, `You will have to find them while I get the rest ready.`],
    apothecary => [Mood.neutral, `Bring them here when you have them. But be careful. They are nasty.`],
    execute(() => player.setQuestProgress(QUEST_ID, Stage.spokenApothecary)),
];

/**
 * UNVERIFIED (ST-2): one who has the berries already gives them at once, as Old School's transcript has it; Lost City 377 ends the talk
 * at "Bring them here when you have them." A film of somebody who comes with berries would settle it.
 */
const hasThemAlready = (player: Player): DialogueTree => [
    ...lawrenceSentMe(player),
    player => [Mood.neutral, `Conveniently, I have some here.`],
];

const broughtTheBerries: DialogueTree = [apothecary => [Mood.happy, `Well done. You have the berries.`]];

/**
 * The Apothecary mixes the potion in a burst of smoke, on film (QSFUImmUpKs, 7 June 2007, 3:52): human_apothecary_create_potion, the 435
 * cache's sequence of this update, with a vial in his hand. The smoke and the ticks are a recording's (OSRS, revision 240), as the
 * TSPS project wrote them down (docs/f2p-varrock-parity.md).
 */
const CREATE_POTION_ANIMATION = 3283;
/** Without a sound: aY_iTO5mqSo (26 February 2013) 10:58.4, a film with the game's own; OSRS has smokepuff with it. */
const SMOKEPUFF_LARGE = { id: 188, height: 64, delay: 0 };
/** On film too: the box gone at 10:57.35, the smoke seen from 10:58.2, "Phew!" at 10:59.05 (the same). */
const MIXES_AFTER_TICKS = 1;
const MIXES_FOR_TICKS = 2;

const makesThePotion = async (player: Player, npc: Npc, before: DialogueTree): Promise<void> => {
    const apothecary = { npc, key: 'apothecary' };
    const handedOver = await dialogue(
        [player, apothecary],
        [...before, item => [CADAVA_BERRIES, `You hand over the berries, which the Apothecary shakes up in a vial of strange liquid.`]],
    );
    if (!handedOver) {
        return;
    }
    try {
        await player.delayManager.scriptDelay(MIXES_AFTER_TICKS - 1);
        npc.playAnimation(CREATE_POTION_ANIMATION);
        npc.playGraphics(SMOKEPUFF_LARGE);
        await player.delayManager.scriptDelay(MIXES_FOR_TICKS - 1);
    } catch {
        // They have left, with their berries
        return;
    }
    await dialogue(
        [player, apothecary],
        [
            apothecary => [Mood.neutral, `Phew! Here is what you need.`],
            // The one for the other in a single step, as Lost City 377's apothecary.rs2: a player who walks off keeps the berries
            execute(() => {
                if (player.removeFirstItem(CADAVA_BERRIES) !== -1) {
                    giveOrDrop(player, { itemId: gameId(CADAVA_POTION), amount: 1 });
                }
            }),
            item => [CADAVA_POTION, `The Apothecary gives you a Cadava potion.`],
        ],
    );
};

export const talkToApothecary: npcInteractionActionHandler = ({ player, npc }) => {
    const stage = stageOf(player);
    let tree: DialogueTree;
    if (stage === Stage.spokenFather) {
        if (carries(player, CADAVA_BERRIES)) {
            void makesThePotion(player, npc, hasThemAlready(player));
            return;
        }
        tree = [...lawrenceSentMe(player), ...aboutTheBerries];
    } else if (stage === Stage.spokenApothecary && !carriesOrBanks(player, CADAVA_POTION)) {
        if (carries(player, CADAVA_BERRIES)) {
            void makesThePotion(player, npc, broughtTheBerries);
            return;
        }
        tree = [apothecary => [Mood.neutral, `Keep searching for those Cadava berries. They're needed for the potion.`]];
    } else {
        // UNVERIFIED (ST-1): to one who has the potion, or has given it to Juliet, he says no more than this in Lost City 377. Old School's
        // transcript has "Thank you for the Cadava potion." and "I gave Juliet the Cadava potion.", under a menu of today's. A film would settle it.
        tree = brewsPotions(player);
    }
    dialogue([player, { npc, key: 'apothecary' }], tree);
};
