import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { schedule } from '@engine/world/task';
import { freeTileAround } from '@plugins/combat/core/squares';
import { waitsThere } from '@plugins/quests/waits-there';
import { TOAD } from './words';

/** The bellows filled at the bubbles, and a toad blown up with them: quest_chompybird.rs2 and swamp_toad.rs2. Three toads to a filling, and three to a pack. */
export const SWAMP_TOAD = 'rs:swamp_toad';
/** Empty, and with one, two and three charges of gas. */
export const BELLOWS = ['rs:ogre_bellows', 'rs:ogre_bellows_1', 'rs:ogre_bellows_2', 'rs:ogre_bellows_3'];
const chargesOf = (itemId: number): number => BELLOWS.findIndex(key => gameId(key) === itemId);
const MOST_TOADS = 3;

const Seq = { WORKS_BELLOWS: 1026, SWELLS: 1019 };
const PUFF = { id: 241, height: 64, delay: 30 };
/** Half a tick: from the words to the bellows. */
const AFTER = 30;

/** One pair of bellows for another, in the first slot that has it. */
const becomes = (player: Player, from: number, to: number): boolean => {
    const slot = player.inventory.findIndex(BELLOWS[from]);
    if (slot === -1) {
        return false;
    }
    player.inventory.set(slot, { itemId: gameId(BELLOWS[to]), amount: 1 });
    return true;
};

export const fillsBellows = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    const charges = chargesOf(item.itemId);
    if (charges === MOST_TOADS) {
        player.sendMessage('These bellows are already full of swamp gas!');
        return;
    }
    player.playAnimation(Seq.WORKS_BELLOWS);
    player.playSound('rs:sound/ogre_bellows_suck');
    if ((await waitsThere(player, 1)) && becomes(player, charges, MOST_TOADS)) {
        player.sendMessage('You collect some gas from the swamp.');
    }
};

/** The toads somebody has hold of. */
const inHand = new WeakSet<Npc>();
const callsAndBlows = (player: Player, toad: Npc): void => {
    player.forceChat('Come here toady!');
    toad.haltRandomMovement();
    toad.walkingQueue.clear();
    toad.face(player, false);
    player.playAnimation({ id: Seq.WORKS_BELLOWS, delay: AFTER });
    player.playSound('rs:sound/ogre_bellows', 1, AFTER);
    player.playGraphics(PUFF);
    toad.playAnimation({ id: Seq.SWELLS, delay: AFTER });
};

const blowsAir = async (player: Player, toad: Npc): Promise<void> => {
    callsAndBlows(player, toad);
    if (!(await waitsThere(player, 1))) {
        return;
    }
    // UNVERIFIED (MT-90): that it is not heard. toad_hiss is in the bank, and neither Lost City nor any recording has it anywhere
    toad.say('Hissss....');
    if (await waitsThere(player, 1)) {
        player.sendMessage('The air seems too thin to stay in the toad.');
        player.sendMessage('Perhaps you need something thicker than air.');
    }
};

/** Of three carried one gets away before a fourth is caught. */
const oneEscapes = async (player: Player): Promise<boolean> => {
    player.sendMessage('One of your bloated toads manages to escape.');
    player.removeFirstItem(gameId(TOAD));
    const at = freeTileAround(player, player.position, 1, 1);
    if (at) {
        const loose = await activeWorld.spawnNpc(SWAMP_TOAD, at, 'SOUTH', 0, player.instance, { respawn: false });
        loose.say('Ribbitt!');
        void schedule(LOOSE_FOR).then(() => loose.exists && loose.despawn());
    }
    return waitsThere(player, 1);
};
const LOOSE_FOR = 100;

export const blowsUpToad = async ({ player, npc: toad, item }: ItemOnNpcAction): Promise<void> => {
    const charges = chargesOf(item.itemId);
    if (inHand.has(toad)) {
        return;
    }
    inHand.add(toad);
    try {
        if (charges === 0) {
            await blowsAir(player, toad);
            return;
        }
        if (!player.inventory.hasSpace()) {
            player.sendMessage(`You don't have space to carry that.`);
            return;
        }
        if (player.inventory.amount(gameId(TOAD)) >= MOST_TOADS && !(await oneEscapes(player))) {
            return;
        }
        player.sendMessage('You manage to catch the toad and inflate it with the swamp gas.');
        callsAndBlows(player, toad);
        if (!(await waitsThere(player, 3)) || !toad.exists || !player.inventory.hasSpace() || !becomes(player, charges, charges - 1)) {
            return;
        }
        player.sendMessage('You add the bloated toad to your inventory.');
        player.giveItem({ itemId: gameId(TOAD), amount: 1 });
        toad.kill();
    } finally {
        inHand.delete(toad);
        if (toad.exists) {
            toad.stopAnimation();
            toad.face(null);
            toad.resumeWandering();
        }
    }
};
