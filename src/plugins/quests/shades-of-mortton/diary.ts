import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { itemOnItemActionHandler } from '@engine/action/pipe/item-on-item.action';
import type { itemOnNpcActionHandler } from '@engine/action/pipe/item-on-npc.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { openBook } from '@plugins/items/books/book-reader';
import { Mood } from '@plugins/quests/mesanim';
import * as diary from '../../../../data/config/diary-of-herbi-flax.json';
import { DIARY, SERUM, Stage, reach, stageOf, stateOf, update } from './stages';

/** Herbi Flax's house in Mort'ton, his diary, and the serum it tells of: quest_mortton.rs2, serum_book.rs2; OSRS 1846, t7134 to 7171. */
const HERB = 'rs:grimy_tarromin';
const STRANGE_HERB = 'rs:herb:1533';
const HERBS = [HERB, STRANGE_HERB, HERB];

const owns = (player: Player, itemKey: string): boolean => player.inventory.has(itemKey) || player.bank.has(itemKey);

export const searchesShelf: objectInteractionActionHandler = async ({ player }) => {
    if (owns(player, DIARY)) {
        player.sendMessage('You find nothing useful here.');
    } else if (player.giveItem(gameId(DIARY))) {
        await dialogue([player], [item => [DIARY, `You find an interesting looking book on the shelf.`]]);
    } else {
        await dialogue([player], [item => [DIARY, `There's a book on the shelf but you don't have room to take it.`]]);
    }
};

export const searchesTable: objectInteractionActionHandler = async ({ player }) => {
    if (stateOf(player).hasSearchedTable) {
        player.sendMessage('You search the table but find nothing.');
        return;
    }
    if (player.inventory.getOpenSlotCount() < HERBS.length) {
        await dialogue([player], [item => [HERB, `You see three herbs inside, but you don't have enough inventory space to take them.`]]);
        return;
    }
    update(player, { hasSearchedTable: true });
    for (const herb of HERBS) {
        player.giveItem(gameId(herb));
    }
    await dialogue([player], [items => [HERB, STRANGE_HERB, `You find a selection of herbs.`]]);
};

/**
 * The quest begins with its last page (Lost City, by films; tip.it, 22 August 2006: "read the diary of Herbi Flax found there. You should now
 * have started the quest"). OSRS asks first, and begins it with the first.
 */
export const readsDiary: itemInteractionActionHandler = async ({ player }) => {
    const wantsToRead = await dialogue(
        [player],
        [item => [DIARY, `<col=000080>~ Diary of Herbi Flax ~</col>\nYou prepare to read the book.`]],
    );
    if (wantsToRead) {
        openBook(player, diary.title, diary.pages, { readToEnd: () => reach(player, Stage.readDiary), byOpening: true });
    }
};

const LEVEL = 15;
const EXPERIENCE = 50;
export const ASHES = 'rs:ashes';
export const TARROMIN = 'rs:tarromin';
export const TARROMIN_VIAL = 'rs:unfinished_potion:95';
export const ASHES_VIAL = 'rs:unfinished_potion:3406';
export const WATER = 'rs:vial:water';
const [, THREE_DOSES] = SERUM;

/** Ashes and a herb in a vial of water, whichever goes in first. */
const brews =
    (ingredient: string, solvent: string, product: string, message: string, experience: number): itemOnItemActionHandler =>
    async ({ player }) => {
        if (stageOf(player) < Stage.readDiary) {
            player.sendMessage("You're not sure what effect this might have.");
            return;
        }
        if (player.skills.getLevel('herblore') < LEVEL) {
            await dialogue([player], [text => `You need a Herblore level of at least ${LEVEL} to make this potion.`]);
            return;
        }
        if (player.removeFirstItem(ingredient) === -1 || player.removeFirstItem(solvent) === -1) {
            return;
        }
        player.giveItem(gameId(product));
        player.sendMessage(message);
        player.playAnimation(363);
        player.playSound('rs:sound/grind');
        if (experience > 0) {
            player.skills.addExp('herblore', experience);
        }
        if (product === THREE_DOSES && stageOf(player) === Stage.readDiary) {
            reach(player, Stage.madeSerum);
        }
    };
const MADE = 'You make serum 207.';
export const mixesAshes = brews(ASHES, WATER, ASHES_VIAL, 'You mix the ashes into the water.', 0);
export const addsAshes = brews(ASHES, TARROMIN_VIAL, THREE_DOSES, MADE, EXPERIENCE);
export const addsHerb = brews(TARROMIN, ASHES_VIAL, THREE_DOSES, MADE, EXPERIENCE);

const APOTHECARYS_XP = 335;

const wouldTrade = (player: Player): DialogueTree => [
    apothecary => [
        Mood.neutral,
        `Do you want to trade the diary yet? I'd like to pass the information on to the scientific community in Varrock.`,
    ],
    options => [
        `Yes, I'll trade it for Herblore training.`,
        [
            player => [Mood.neutral, `Yes, I'll trade it for Herblore training.`],
            apothecary => [Mood.neutral, `Great...`],
            execute(() => {
                if (player.removeFirstItem(DIARY) !== -1) {
                    update(player, { hasSoldDiary: true });
                    player.skills.addExp('herblore', APOTHECARYS_XP);
                }
            }),
            item => [DIARY, `The apothecary trains you in Herblore.`],
            apothecary => [Mood.neutral, `Ok, that's all I can teach you. Many thanks for the diary.`],
        ],
        // "hold if it": so on the screenshots Lost City has
        `No thanks, I want to keep hold if it a bit longer.`,
        [
            player => [Mood.neutral, `No thanks, I want to keep hold if it a bit longer.`],
            apothecary => [Mood.neutral, `Oh, that's a shame... Come back if you change your mind.`],
        ],
    ],
];

const readsItToThem: DialogueTree = [
    apothecary => [
        Mood.neutral,
        `Hmm, this is an interesting tome... Herbi Flax, yes, I'm familiar with his work... I wondered where he'd gotten to.`,
    ],
    player => [Mood.neutral, `Do you know what the book means? It just looks like random thoughts to me.`],
    apothecary => [
        Mood.neutral,
        `Hmm, it looks like he's made some sort of serum to counteract the effects of an existing disease. Hmm, it looks like he uses the academic name for ashes, Fyrneght.`,
    ],
    apothecary => [
        Mood.neutral,
        `The writing is a little involved, but it looks like the serum is just a simple combination of tarromin and ashes, in a vial of water of course.`,
    ],
    player => [Mood.neutral, `Oh, ok, thanks!`],
    apothecary => [
        Mood.neutral,
        `When you've finished with that diary, I'd be happy to take it off your hands and give you some training in herblore in return.`,
    ],
];

export const showsDiary: itemOnNpcActionHandler = async ({ player, npc }) => {
    const hasSold = stateOf(player).hasSoldDiary;
    const told: DialogueTree =
        stageOf(player) < Stage.madeSerum
            ? readsItToThem
            : hasSold
              ? [apothecary => [Mood.neutral, `Hmm, this is an interesting tome... But you've already sold me one, thanks!`]]
              : wouldTrade(player);
    await dialogue([player, { npc, key: 'apothecary' }], [item => [DIARY, `You show the Serum book to the Apothecary.`], ...told]);
};
