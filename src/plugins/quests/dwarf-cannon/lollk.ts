import { PASS } from '@engine/action/hook/action-hook';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import { standable } from '@engine/world/map/line-of-sight';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { makesRoomAt } from '@plugins/quests/makes-room';
import { Mood } from '@plugins/quests/mesanim';
import { goesTo } from '@plugins/quests/the-grand-tree/people';
import { isStillThere, waitsThere } from '@plugins/quests/waits-there';
import { LOLLK, Stage, goesFrom, stageOf } from './stages';

/** Gilob's son, tied up in a crate at the end of the goblins' cave: dwarfchildtw1.rs2 and mcannon_crate.rs2, which the later games have alike. */
export const LOLLKS_CRATE = 1;
const COMES_OUT_AT = new Position(2571, 9851, 0);
const RUNS_OFF_TO = new Position(2567, 9848, 0);
const STAYS_AT_MOST = 120;

/** Each player frees one of their own, however many search the crate at once. */
const freed = new WeakMap<Player, Npc>();
/** Who is untying him just now: nothing holds them while room is made for him. */
const unties = new WeakSet<Player>();
const speaks = new WeakSet<Npc>();
const goes = (lollk: Npc | undefined): void => {
    if (lollk?.exists) {
        lollk.despawn();
    }
};

const isLookedFor = (player: Player): boolean => {
    const stage = stageOf(player);
    return stage === Stage.seeksBase || stage === Stage.seeksLollk;
};

/** Into the cave: whoever looks for the goblins' base has found it. What the way in does is the cave mouths' own. */
export const findsBase = ({ player }: ObjectInteractionAction): typeof PASS => {
    goesFrom(player, Stage.seeksBase, Stage.seeksLollk);
    return PASS;
};

const isFree = (player: Player): void => {
    goesFrom(player, Stage.seeksBase, Stage.seeksLollk);
    goesFrom(player, Stage.seeksLollk, Stage.freedLollk);
};
const thanks = (player: Player): DialogueTree => [
    lollk => [Mood.happy, `Thank the heavens, you saved me! I thought I'd be goblin lunch for sure!`],
    player => [Mood.quiz, `Are you okay?`],
    lollk => [Mood.neutral, `I think so, I'd better run off home.`],
    player => [Mood.neutral, `That's right, you get going, I'll catch up.`],
    lollk => [Mood.happy, `Thanks again, brave adventurer.`],
    execute(() => isFree(player)),
];

const isThanked = async (player: Player, lollk: Npc): Promise<void> => {
    speaks.add(lollk);
    const isHeard = await dialogue([player, { npc: lollk, key: 'lollk' }], thanks(player));
    speaks.delete(lollk);
    if (!isHeard) {
        return;
    }
    player.sendMessage('The dwarf child runs off into the caverns.');
    await goesTo(lollk, RUNS_OFF_TO);
    goes(lollk);
};

export const talkToLollk = async ({ player, npc }: NpcInteractionAction): Promise<void> => {
    if (freed.get(player) === npc && isLookedFor(player)) {
        await isThanked(player, npc);
    }
};

/** Not gone in the middle of his own words, however long they are read. */
const staysAWhile = async (lollk: Npc): Promise<void> => {
    await schedule(STAYS_AT_MOST);
    while (speaks.has(lollk)) {
        await schedule(1);
    }
};

const comesOut = async (player: Player, at: Position): Promise<Npc> => {
    const lollk = await activeWorld.spawnNpc(LOLLK, at.copy(), 'SOUTH', 0, player.instance, { respawn: false });
    freed.set(player, lollk);
    const stopListening = player.onLogout(() => goes(lollk));
    void staysAWhile(lollk).then(() => {
        stopListening();
        goes(lollk);
    });
    return lollk;
};

/** One tile, and one comes out on it after another: two who untie him in the same tick would both find it free. */
const lastOut = new WeakMap<WorldInstance, Promise<unknown>>();
const inTurn = <T>(instance: WorldInstance, comes: () => Promise<T>): Promise<T> => {
    const turn = (lastOut.get(instance) ?? Promise.resolve()).then(comes, comes);
    lastOut.set(instance, turn);
    return turn;
};

/**
 * Where he stands when another's Lollk stands there already: one who is spoken to does not step aside. The nearest first, and all to the west:
 * north and east of him is the cave's wall. More than two, for goblins stroll about here and whoever has searched the crate stands beside it.
 */
const BESIDE = [
    [2570, 9851],
    [2570, 9852],
    [2570, 9850],
    [2569, 9851],
    [2569, 9852],
    [2569, 9850],
    [2570, 9849],
    [2569, 9849],
].map(([x, y]) => new Position(x, y, 0));
const freeTile = ({ instance }: Player): Position => {
    const taken = [
        ...activeWorld.findNearbyNpcs(COMES_OUT_AT, 5, instance.instanceId),
        ...activeWorld.findNearbyPlayers(COMES_OUT_AT, 5, instance.instanceId),
    ];
    const isFree = (tile: Position): boolean => standable(tile, instance) && !taken.some(({ position }) => position.equals(tile));
    return [COMES_OUT_AT, ...BESIDE].find(isFree) ?? COMES_OUT_AT;
};

/** One of the three tiles the crate is searched from is the one he comes out on: whoever stands there steps aside. */
const hasRoomToComeOut = async (player: Player, stood: Position): Promise<Npc | undefined> => {
    const isAnothers = activeWorld.findNpcsByKey(LOLLK).some(({ exists, position }) => exists && position.equals(COMES_OUT_AT));
    if (!isAnothers) {
        await makesRoomAt(COMES_OUT_AT, player);
    }
    const hasSteppedAside = stood.equals(COMES_OUT_AT) && player.position.withinInteractionDistance(COMES_OUT_AT);
    return isStillThere(player, hasSteppedAside ? player.position : stood) ? comesOut(player, freeTile(player)) : undefined;
};

export const searchesLollksCrate = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (unties.has(player)) {
        return;
    }
    player.sendMessage('You search the crate...');
    if (!isLookedFor(player) || freed.get(player)?.exists) {
        player.sendMessage('You search the crate but find nothing.');
        return;
    }
    for (const line of ['Inside you see a dwarf child, tied up!', 'You untie the child.']) {
        if (!(await waitsThere(player, 0))) {
            return;
        }
        player.sendMessage(line);
    }
    if (!(await waitsThere(player, 0))) {
        return;
    }
    // Before their turn comes: whoever goes meanwhile has not freed him
    const stood = player.position.copy();
    unties.add(player);
    let lollk: Npc | undefined;
    try {
        lollk = await inTurn(player.instance, () => hasRoomToComeOut(player, stood));
    } finally {
        unties.delete(player);
    }
    if (!lollk) {
        return;
    }
    lollk.face(player);
    lollk.say('Hooray!');
    await isThanked(player, lollk);
};

/** The hideout's other crates and boxes. UNVERIFIED (CQ-122): that there is never anything in them; Lost City's author guesses at a rat, a spider and a chicken. */
export const OTHER_CRATES = [15598, 15599, 15600];
export const searchesCrate = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('You search the crate...');
    player.sendMessage('You search the crate but find nothing.');
};
