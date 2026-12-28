import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { type DialogueTree, dialogue, execute, leadTo, titled } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { maxHitpointsOf } from '@plugins/combat/core/combat-state';
import { waitsThere } from '@plugins/quests/waits-there';
import { endsAt, isWithUs } from '@plugins/skills/agility/held';
import { hurt, keepsFooting, tick } from '@plugins/skills/agility/obstacles';
import { Item, Stage, carries, gives, goesFrom, hasOne, isDone, says, stageOf } from './stages';

/** What is to be found in the fallen temple of Ah Za Rhoon: quest_zombiequeen.rs2. The two ways out are in ways-out.ts. */
const REACHES_DOWN = 827;
const NOTHING_SIGNIFICANT = 'You notice nothing significant about this.';
const NOTHING_ABOUT_STONE = 'You notice nothing significant about this stone.';

export const leavesTemple = ({ player }: { player: Player }): void => goesFrom(player, Stage.inAhZaRhoon, Stage.leftAhZaRhoon);
/** By whatever way somebody comes in: the rope, or a login. */
export const isInTemple = ({ player }: { player: Player }): void => goesFrom(player, Stage.ropedMound, Stage.inAhZaRhoon);

// The stone

export const looksAtStone: objectInteractionActionHandler = async ({ player }) => {
    if (isDone(player)) {
        player.sendMessage(NOTHING_ABOUT_STONE);
        return;
    }
    await says(player, `This stone seems to have strange markings on it.`);
};
export const investigatesStone: objectInteractionActionHandler = async ({ player }) => {
    if (isDone(player)) {
        player.sendMessage(NOTHING_ABOUT_STONE);
        return;
    }
    await says(
        player,
        `This stone seems to have strange markings on it. Maybe Trufitus can decipher them? The stone is too heavy to carry but the letters stand proud on a plaque. Maybe you could seperate the plaque from the rock?`,
    );
};

const METALS = ['bronze', 'iron', 'steel', 'mithril', 'adamant', 'rune'];
/** What frees the plaque, and the Crafting it asks. */
const TOOLS: Record<string, number> = {
    [Item.chisel]: 9,
    [Item.spade]: 29,
    ...Object.fromEntries(METALS.map(metal => [`rs:${metal}_pickaxe`, 19])),
};
export const STONES_TOOLS = Object.keys(TOOLS);
export const cutsPlaque = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    if (isDone(player)) {
        player.sendMessage(NOTHING_SIGNIFICANT);
        return;
    }
    const [, needed] = Object.entries(TOOLS).find(([key]) => gameId(key) === item.itemId)!;
    if (player.skills.getLevel('crafting') < needed) {
        await says(player, `You need a crafting skill of at least ${needed} to complete this task with this tool.`);
        return;
    }
    if (hasOne(player, Item.plaque)) {
        await says(player, `It looks as if something has been cut from this stone.`);
        return;
    }
    player.playAnimation(REACHES_DOWN);
    if (!(await waitsThere(player, 0))) {
        return;
    }
    gives(player, Item.plaque);
    await dialogue(
        [player],
        [item => [Item.plaque, `You cleanly cut the plaque of letters away from the rock. You place it carefully into your inventory.`]],
    );
};

// The cave-in, and what is behind it

/** On either side of the rubble. */
const BEYOND = new Position(2888, 9283, 0);
const BEFORE = new Position(2887, 9374, 0);
const SOUTHERN_CAVE = 9344;
export const wrigglesThrough: objectInteractionActionHandler = async ({ player }) => {
    let goes: boolean | undefined;
    await dialogue(
        [player],
        [
            text =>
                `You see that there is a narrow gap through into the darkness. You could try to wriggle through and see where it takes you.`,
            options =>
                titled('Wriggle through the rubble?', [
                    `Yes, I'll wriggle through.`,
                    [execute(() => (goes = true))],
                    `No, I'll stay here.`,
                    [execute(() => (goes = false))],
                ]),
        ],
    );
    if (goes) {
        player.teleport((player.position.y > SOUTHERN_CAVE ? BEYOND : BEFORE).copy());
        player.sendMessage('You manage to wriggle through the rubble.');
    } else if (goes === false) {
        player.sendMessage('You decide to stay where you are.');
    }
};

const ROCKS_HOLD = [75, 250] as const;
export const movesRocks: objectInteractionActionHandler = async ({ player }) => {
    if (isDone(player)) {
        player.sendMessage(NOTHING_SIGNIFICANT);
        return;
    }
    if (hasOne(player, Item.tattered)) {
        await says(player, `You see nothing here but an empty bookcase behind some rocks.`);
        return;
    }
    let isBuried = false;
    const moved = (): DialogueTree => {
        if (!keepsFooting(player, ...ROCKS_HOLD)) {
            isBuried = true;
            return [];
        }
        gives(player, Item.tattered);
        player.skills.addExp('agility', 1.5);
        return [
            item => [
                Item.tattered,
                `You carefully manage to remove enough rocks to see a book shelf. You gingerly remove a delicate scroll from the shelf and place it in your inventory.`,
            ],
        ];
    };
    await dialogue(
        [player],
        [
            text =>
                `You can see that there is something hidden behind some rocks. Do you want to have a look? It looks a bit dangerous as the ceiling doesn't look at all safe.`,
            options => [
                `Yes, I'll carefully move the rocks to see what's behind them.`,
                [text => `You start to slowly move the rocks to one side.`, leadTo(moved)],
                `No, I'll leave them alone, I don't like the look of that ceiling.`,
                [text => `You decide to leave the rocks well alone. The ceiling does look a little unsafe.`],
            ],
        ],
    );
    if (isBuried && isWithUs(player)) {
        hurt(player, Math.floor(maxHitpointsOf(player) / 10) + 1);
        await says(player, `You accidentally knock some rocks and the ceiling starts to cave in.\nSome rocks fall on you.`);
    }
};

export const searchesSacks: objectInteractionActionHandler = async ({ player }) => {
    if (isDone(player)) {
        player.sendMessage(NOTHING_SIGNIFICANT);
        return;
    }
    if (hasOne(player, Item.crumpled)) {
        player.sendMessage('You find nothing in the sacks.');
        return;
    }
    gives(player, Item.crumpled);
    await dialogue(
        [player],
        [item => [Item.crumpled, `You find a tattered but very ornate scroll, which you place carefully in your inventory.`]],
    );
};

// Zadimus

export const looksAtGallows: objectInteractionActionHandler = async ({ player }) => {
    if (isDone(player)) {
        player.sendMessage(NOTHING_SIGNIFICANT);
        return;
    }
    await dialogue(
        [player],
        [
            text => `You take a look at the gallows. It's pretty eerie looking.`,
            text => `A grisly sight meets your eyes. A human corpse hangs from the noose. His hands have been tied behind his back.`,
        ],
    );
};
const OF_ZADIMUS = [Item.zadimus, Item.shard, Item.key];
export const searchesGallows: objectInteractionActionHandler = async ({ player }) => {
    if (isDone(player)) {
        player.sendMessage(NOTHING_SIGNIFICANT);
        return;
    }
    player.sendMessage('You search the gallows...');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    if (OF_ZADIMUS.some(item => hasOne(player, item))) {
        await says(player, `The gallows look pretty eerie. You search but find nothing.`);
        return;
    }
    let isAfraid = false;
    await dialogue(
        [player],
        [
            text =>
                `You find a human corpse hanging in the noose. It looks as if the corpse can be removed easily. Would you like to remove the corpse from the noose?`,
            options => [
                `I don't think so, it might animate and attack me!`,
                [
                    text => `You move away from the corpse quietly and slowly... ...you have an eerie feeling about this!`,
                    execute(() => (isAfraid = true)),
                ],
                `Yes, I may find something else on the corpse.`,
                [
                    execute(() => gives(player, Item.zadimus)),
                    item => [Item.zadimus, `You gently support the frame of the skeleton and lift the skull through the noose.`],
                    item => [
                        Item.zadimus,
                        `You find an old sack and place the skeleton in it. Maybe Trufitus can give you some tips on what to do with it.`,
                    ],
                    text => `You sense that there is a spirit that needs to be put to rest.`,
                ],
            ],
        ],
    );
    if (isAfraid) {
        player.forceChat('** Gulp! **');
    }
};
