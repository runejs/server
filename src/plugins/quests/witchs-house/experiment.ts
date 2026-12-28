import type { npcDeathActionHandler } from '@engine/action/pipe/npc-death.action';
import type { npcDefeatActionHandler } from '@engine/action/pipe/npc-defeat.action';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { isPlayer } from '@engine/world/actor/util';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { endFightsWith } from '@plugins/combat/core/call-off';
import { combatStateOf, hitpointsOf, topDamageDealer } from '@plugins/combat/core/combat-state';
import { drainStat } from '@plugins/combat/core/effects';
import { dealDamage } from '@plugins/combat/core/hits';
import { turnOn } from '@plugins/combat/core/turn-on';
import { QUEST_ID, Stage, stageOf } from './stages';

/**
 * The experiment in the shed, which is one thing after another: witches_experiement.rs2, read by rune-js-combat
 * (plans/server/review/quest-witchs-house-fights.md).
 *
 * UNVERIFIED (CB-93): that each form stands where the first did, and is there a tick after the last hit without the old one's falling: Lost City's.
 * A film of the shed would settle it.
 */
export const FORMS = [
    'rs:witches_experiment',
    'rs:witches_experiment_second_form',
    'rs:witches_experiment_third_form',
    'rs:witches_experiment_fourth_form',
];
export const LAST_FORM = FORMS[3];
const TURNS = [
    ["The shapeshifters' body begins to deform!", 'The shapeshifter turns into a spider!'],
    ["The shapeshifters' body begins to twist!", 'The shapeshifter turns into a bear!'],
    ["The shapeshifters' body pulses!", 'The shapeshifter turns into a wolf!'],
];
const STANDS_AT = new Position(2935, 3462, 0);
const STAYS_FOR = 500;
/** Of the full level, or of the hitpoints left: a point and so many in a hundred. */
const WEAKENS = { points: 1, percent: 5 };

/** Whatever of it is in the shed. */
export const experiment = (): Npc | undefined => FORMS.flatMap(form => activeWorld.findNpcsByKey(form)).find(npc => npc.exists);

export const clearsShed = (): void => {
    for (const npc of FORMS.flatMap(form => activeWorld.findNpcsByKey(form))) {
        if (npc.exists) {
            endFightsWith(npc);
            npc.despawn();
        }
    }
};

/**
 * What the next is heard with as it comes, by all about (OSRS 362 t7063, t7087, t7130 and 3131 t12576, both by a looker-on); the first has none.
 *
 * UNVERIFIED (CQ-114): that 2006 had them, as Lost City has no sound here. A film of the shed with its sound would settle it.
 */
const HEARD_AS = ['rs:sound/insect_attack', 'rs:sound/bear_attack', 'rs:sound/wolfcry_1'];
const HEARD_WITHIN = 10;

const comes = async (form: string): Promise<Npc> => {
    const npc = await activeWorld.spawnNpc(form, STANDS_AT.copy(), 'SOUTH', 0, null, { respawn: false });
    void schedule(STAYS_FOR).then(() => {
        if (npc.exists) {
            endFightsWith(npc);
            npc.despawn();
        }
    });
    return npc;
};

/** Somebody's hand is on the ball: the first time it is there, and after that it looks at them. */
export const guardsBall = async (player: Player): Promise<void> => {
    const there = experiment();
    if (!there) {
        player.sendMessage('A shapeshifter appears, and knocks you back from the ball!');
        await comes(FORMS[0]);
        return;
    }
    player.sendMessage('The shapeshifter glares at you. You feel slightly weakened.');
    drainStat(player, 'attack', WEAKENS.points, WEAKENS.percent);
    drainStat(player, 'defence', WEAKENS.points, WEAKENS.percent);
    if (combatStateOf(there).target === null) {
        turnOn(there, player);
    }
    dealDamage(player, { damage: WEAKENS.points + Math.floor((hitpointsOf(player) * WEAKENS.percent) / 100), unowned: true });
};

const changing = new WeakSet<Npc>();
/** One of the first three is brought to nothing: it is gone, and the next sets upon whoever did the most to it. */
export const changesForm: npcDefeatActionHandler = async ({ npc, spare }) => {
    spare();
    if (changing.has(npc)) {
        return;
    }
    changing.add(npc);
    const nth = FORMS.indexOf(npc.key);
    const hero = topDamageDealer(combatStateOf(npc));
    endFightsWith(npc);
    await schedule(1);
    if (!npc.exists) {
        return;
    }
    npc.despawn();
    if (!hero || !isPlayer(hero) || !hero.inWorld) {
        return;
    }
    const next = await comes(FORMS[nth + 1]);
    activeWorld.playLocationSound(STANDS_AT, next.instance.instanceId, HEARD_AS[nth], 1, HEARD_WITHIN, HEARD_WITHIN);
    TURNS[nth].forEach(line => hero.sendMessage(line));
    // UNVERIFIED (CQ-114): that it begins to fight a tick after it has come. In the same tick its first blow would be heard over its coming, with the
    // same sound; no recording shows the first blow
    await schedule(1);
    if (next.exists && hero.inWorld) {
        turnOn(next, hero);
    }
};

/** The wolf dies as monsters do, and it is over when it is gone. */
export const isKilled: npcDeathActionHandler = ({ killer }) => {
    if (!killer || !isPlayer(killer)) {
        return;
    }
    if (stageOf(killer) < Stage.beatExperiment) {
        killer.setQuestProgress(QUEST_ID, Stage.beatExperiment);
    }
    killer.sendMessage('You finally kill the shapeshifter once and for all.');
};
