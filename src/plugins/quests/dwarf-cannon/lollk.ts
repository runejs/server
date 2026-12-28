import { PASS } from '@engine/action/hook/action-hook';
import type { NpcInteractionAction } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { Mood } from '@plugins/quests/mesanim';
import { goesTo } from '@plugins/quests/the-grand-tree/people';
import { waitsThere } from '@plugins/quests/waits-there';
import { LOLLK, Stage, goesFrom, stageOf } from './stages';

/** Gilob's son, tied up in a crate at the end of the goblins' cave: dwarfchildtw1.rs2 and mcannon_crate.rs2, which the later games have alike. */
export const LOLLKS_CRATE = 1;
const COMES_OUT_AT = new Position(2571, 9851, 0);
const RUNS_OFF_TO = new Position(2567, 9848, 0);
const STAYS_AT_MOST = 120;

/** Each player frees one of their own, however many search the crate at once. */
const freed = new WeakMap<Player, Npc>();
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
    if (!(await dialogue([player, { npc: lollk, key: 'lollk' }], thanks(player)))) {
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

const comesOut = async (player: Player): Promise<Npc> => {
    const lollk = await activeWorld.spawnNpc(LOLLK, COMES_OUT_AT.copy(), 'SOUTH', 0, player.instance, { respawn: false });
    freed.set(player, lollk);
    const stopListening = player.onLogout(() => goes(lollk));
    void schedule(STAYS_AT_MOST).then(() => {
        stopListening();
        goes(lollk);
    });
    return lollk;
};

export const searchesLollksCrate = async ({ player }: ObjectInteractionAction): Promise<void> => {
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
    const lollk = await comesOut(player);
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
