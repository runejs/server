import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { showStage } from '@plugins/objects/staged-object';
import { waitsThere } from '@plugins/quests/waits-there';
import { climb, onObstacle, pDelay } from '@plugins/skills/agility/obstacles';
import { FLAT, GLOUGHS_JOURNAL, PLANS, Stage, THICK, TWIGS, goesFrom, owns, stageOf } from './stages';
import { springsTrap } from './trap';

/** Glough's house and the watchtower over it: quest_grandtree.rs2, and cupboards.rs2. UNVERIFIED (CQ-119). */
export const CUPBOARD = { shut: 2434, open: 2435 } as const;
export const CHEST = { shut: 2436, open: 3368 } as const;
export const TREE = { up: 2447, down: 2448 } as const;
/** T, U, Z and O, from the west. */
export const PILLARS = [2440, 2441, 2442, 2443];
export const TRAPDOOR = { shut: 2444, open: 2445 } as const;

const [OPENS, SHUTS] = [536, 535];
const STOOPS = 827;
const PUTS = 832;

const turnsDoor = async ({ player, object }: ObjectInteractionAction, way: 'open' | 'shut'): Promise<void> => {
    player.playAnimation(way === 'open' ? OPENS : SHUTS);
    player.playSound(way === 'open' ? 'rs:sound/cupboard_open' : 'rs:sound/cupboard_close');
    if (await waitsThere(player, 0)) {
        void showStage(player.instance, object, CUPBOARD[way], standsFor(300));
    }
};
export const opensCupboard = (action: ObjectInteractionAction): Promise<void> => turnsDoor(action, 'open');
export const shutsCupboard = (action: ObjectInteractionAction): Promise<void> => turnsDoor(action, 'shut');

/** What a hiding place has, in a box and then in the pack, if there is room: else it stays where it is. */
const finds = async (player: Player, key: string, look: { scale: number; y?: number }, found: string, noRoom: string): Promise<boolean> => {
    if (!(await dialogue([player], [item => [key, found, look]]))) {
        return false;
    }
    if (player.giveItem({ itemId: gameId(key), amount: 1 })) {
        return true;
    }
    await dialogue([player], [text => noRoom]);
    return false;
};

export const searchesCupboard = async ({ player }: ObjectInteractionAction): Promise<void> => {
    const stage = stageOf(player);
    if ((stage !== Stage.heardPrisoner && stage !== Stage.foundJournal) || owns(player, GLOUGHS_JOURNAL)) {
        player.sendMessage('You search the cupboard but you find nothing.');
        return;
    }
    const isFound = await finds(
        player,
        GLOUGHS_JOURNAL,
        THICK,
        `You've found Glough's Journal!`,
        `You don't have enough space to hold the journal.`,
    );
    if (isFound) {
        goesFrom(player, Stage.heardPrisoner, Stage.foundJournal);
    }
};

export const triesChest = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await dialogue([player], [text => `The chest is locked.`]);
};
export const unlocksChest = async ({ player, object }: ItemOnObjectAction): Promise<void> => {
    player.playAnimation(OPENS);
    player.playSound('rs:sound/chest_open');
    if (!(await waitsThere(player, 0))) {
        return;
    }
    void showStage(player.instance, object, CHEST.open, standsFor(5));
    const stage = stageOf(player);
    if ((stage !== Stage.heardOfKey && stage !== Stage.foundPlans) || owns(player, PLANS)) {
        player.sendMessage('You search the chest but find nothing.');
        return;
    }
    if (await finds(player, PLANS, FLAT, `You have found a scroll!`, `You don't have enough space to hold the scroll.`)) {
        goesFrom(player, Stage.heardOfKey, Stage.foundPlans);
    }
};

const AGILITY_NEEDED = 25;
export const climbsTree = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (player.skills.getLevel('agility') < AGILITY_NEEDED) {
        await dialogue([player], [text => `You need at least 25 Agility to climb the tree.`]);
        return;
    }
    await onObstacle(player, () => climb(player, 0, new Position(object.x + 2, object.y + 1, object.level + 1)));
};
export const climbsDownTree = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    onObstacle(player, () => climb(player, 0, new Position(object.x - 1, object.y - 1, object.level - 1)));

const LIES_FOR = 500;
const FIRST_PILLAR = new Position(2485, 3467, 2);

/** Whether the player's own twigs lie on the four as they spell it, though they have logged in again since. */
const spellsTuzo = (player: Player): boolean =>
    TWIGS.every((twig, place) => {
        const at = new Position(FIRST_PILLAR.x + place, FIRST_PILLAR.y, FIRST_PILLAR.level);
        const { worldItems } = player.instance.getTileModifications(at).mods;
        return worldItems.some(({ itemId, owner }) => itemId === gameId(twig) && owner?.isSamePerson(player));
    });

export const putsOnPillar = async ({ player, object, item }: ItemOnObjectAction): Promise<void> => {
    const isTwig = TWIGS.some(twig => gameId(twig) === item.itemId);
    if (!isTwig && !findItem(item.itemId)?.tradable) {
        player.sendMessage('You cannot put that on a pillar.');
        return;
    }
    const slot = player.inventory.findIndex(item.itemId);
    const put = player.inventory.items[slot];
    if (!put) {
        return;
    }
    player.playAnimation(PUTS);
    player.playSound('rs:sound/put_down');
    player.inventory.remove(slot);
    player.instance.spawnWorldItem(put, new Position(object.x, object.y, object.level), { owner: player, expires: LIES_FOR });
    if (stageOf(player) === Stage.gotTwigs && spellsTuzo(player)) {
        goesFrom(player, Stage.gotTwigs, Stage.openedTrapdoor);
        player.playSound('rs:sound/machinery');
        await dialogue([player], [text => `You hear the grinding of an ancient pulley system.`]);
    }
};

const FOOT_OF_LADDER = new Position(2491, 9864, 0);
export const opensTrapdoor = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const stage = stageOf(player);
    if (stage < Stage.openedTrapdoor) {
        await dialogue([player], [text => `The trapdoor won't open.`]);
        return;
    }
    const platform = player.position.copy();
    await onObstacle(player, async () => {
        player.playAnimation(STOOPS);
        player.playSound('rs:sound/door_open');
        void showStage(player.instance, object, TRAPDOOR.open, standsFor(5));
        await pDelay(1);
        player.teleport(FOOT_OF_LADDER.copy());
    });
    if (player.inWorld && stage === Stage.openedTrapdoor) {
        await springsTrap(player, platform);
    }
};
