import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import type { Player } from '@engine/world/actor/player/player';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import { turnOn } from '@plugins/combat/core/turn-on';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { addRandomEvent, eventOver, mayBeVisited } from './core/events';
import { type Visit, appears, tileBeside, untilItLosesThem, visitOf, visitorTicks, whileThere } from './core/visitors';

/**
 * The strange plant: it grows out of the ground beside the player and bears a fruit, which is theirs to pick; left alone it comes alive
 * and attacks them, with poison in its bite ("if you don't pick it, it will become alive and can poison you", RuneHQ, 28 May 2006).
 *
 * The script is Lost City 377's (macro_event_triffid.rs2), from films it names: 45 ticks till the fruit is ripe and 45 more till it
 * turns, the words, and how long it takes to shrivel.
 */
const KEY = 'strange plant';
const PLANT = 'rs:strange_plant';
const ANGRY = 'rs:strange_plant:408';
const FRUIT = 'rs:strange_fruit';

const Seq = { GROWS: 348, IS_PICKED: 350, TURNS: { id: 351, delay: 60 }, DIES: 355 };
const RIPENS_TICKS = 45;
const TURNS_TICKS = 45;
const ROUSES_TICKS = 5;
const SHRIVELS_TICKS = 23;
const LEASH = 3;
const LOOKS_UP_EVERY = 20;

const ripe = new WeakSet<Visit>();

const grows = async (visit: Visit): Promise<void> => {
    const { npc, player } = visit;
    npc.playAnimation(Seq.GROWS);
    player.playSound('rs:sound/triffid_appear');
    npc.onLeave(() => {
        if (!visit.over) {
            visit.over = true;
            eventOver(player);
        }
    });
    for (const [ticks, then] of [
        [RIPENS_TICKS, () => ripe.add(visit)],
        [TURNS_TICKS, () => undefined],
    ] as const) {
        await visitorTicks(npc, ticks);
        if (visit.over) {
            return;
        }
        then();
    }
    visit.over = true;
    eventOver(player);
    if (!mayBeVisited(player)) {
        npc.despawn();
        return;
    }
    npc.playAnimation(Seq.TURNS);
    await visitorTicks(npc, ROUSES_TICKS);
    npc.changeType(ANGRY);
    await visitorTicks(npc, 1);
    turnOn(npc, player, { leash: LEASH });
    await untilItLosesThem(visit, LOOKS_UP_EVERY);
    if (npc.exists && !combatStateOf(npc).dying) {
        npc.playAnimation(Seq.DIES);
        await visitorTicks(npc, 2);
        npc.despawn();
    }
};

addRandomEvent({
    key: KEY,
    general: true,
    begin: player => {
        const beside = tileBeside(player);
        if (!beside) {
            return false;
        }
        whileThere(appears(player, beside, PLANT, false).then(grows));
        return true;
    },
});

const picks = (player: Player, visit: Visit | undefined): void => {
    if (visit?.player !== player) {
        player.sendMessage("It's not here for you.");
        return;
    }
    if (visit.over) {
        return;
    }
    if (!ripe.has(visit)) {
        player.sendMessage("The fruit isn't ready to be picked yet...");
        return;
    }
    const { npc } = visit;
    visit.over = true;
    visit.done = true;
    eventOver(player);
    giveOrDrop(player, { itemId: gameId(FRUIT), amount: 1 });
    player.playSound('rs:sound/pick');
    player.sendMessage('You pick the fruit from the plant.');
    npc.playAnimation(Seq.IS_PICKED);
    whileThere(visitorTicks(npc, SHRIVELS_TICKS).then(() => npc.despawn()));
};

export default {
    pluginId: 'rs:random_event_strange_plant',
    hooks: [
        { type: 'npc_interaction', npcs: PLANT, options: 'pick', walkTo: true, handler: ({ player, npc }) => picks(player, visitOf(npc)) },
    ],
} satisfies ContentPlugin;
