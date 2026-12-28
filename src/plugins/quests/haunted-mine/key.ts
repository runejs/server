import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { daythRises, isHauntedBy } from './dayth';
import { CRYSTAL_KEY, Stage, stageOf } from './stages';

/**
 * The innocent looking key on its crate in Treus Dayth's room: taken, it slips away and he comes; once he is beaten it stays in the hand.
 * hauntedmine_boss_ghost.rs2, with the ticks of recording 1768 (t5910 to 5917, t6020 to 6022); the lines are on the film of 12 October 2006
 * (7Y4lFp9fcSk, 0:43, 0:46 and 7:22).
 */
const PICKS_UP = { id: 832, delay: 10 };
const SLIPS_SOUND = 'rs:sound/ghast_appear';
const LIES_AT = new Position(2788, 4455, 0);
const SLIPS_TO = new Position(2788, 4456, 0);
/** Where nobody sees it, for the tick it is gone from its crate. */
const OUT_OF_SIGHT = new Position(2788, 4455, 3);

const slipsAway: npcInteractionActionHandler = async ({ player, npc }) => {
    const hold = player.lock.hold('cutscene');
    player.playAnimation(PICKS_UP);
    player.playSound(SLIPS_SOUND);
    player.outgoingPackets.snapCameraTo(new Position(2792, 4456, 0), 400, 0, 100);
    player.outgoingPackets.turnCameraTowards(LIES_AT, 80, 0, 100);
    npc.teleport(SLIPS_TO.copy());
    await activeWorld.ticks(1);
    npc.teleport(LIES_AT.copy());
    await activeWorld.ticks(3);
    hold.release();
    if (!activeWorld.playerOnline(player)) {
        return;
    }
    player.outgoingPackets.resetCamera();
    const isHeardOut = await dialogue(
        [player],
        [
            player => [Mood.confused, `What the... ?`],
            text =>
                "You hear a disembodied voice laughing at you....<col=800000>Poor puny mortal.</col>\n<col=800000>I'm going to have fun with you.</col>",
        ],
    );
    // Whoever walks off from it has heard nothing yet, and may try again
    if (isHeardOut) {
        await daythRises(player);
    }
};

const isTaken = async (player: Player, npc: Parameters<npcInteractionActionHandler>[0]['npc']): Promise<void> => {
    player.playAnimation(PICKS_UP);
    giveOrDrop(player, { itemId: gameId(CRYSTAL_KEY), amount: 1 });
    await activeWorld.ticks(1);
    npc.teleport(OUT_OF_SIGHT.copy());
    void activeWorld.ticks(1).then(() => npc.teleport(LIES_AT.copy()));
    if (activeWorld.playerOnline(player)) {
        await dialogue([player], [item => [CRYSTAL_KEY, `You take the key. It doesn't resist anymore.`]]);
    }
};

export const takeKey: npcInteractionActionHandler = async action => {
    const { player, npc } = action;
    if (player.inventory.has(CRYSTAL_KEY)) {
        player.sendMessage('You already have a key like that.');
    } else if (isHauntedBy(player)) {
        // UNVERIFIED (CQ-121): both games, so of August 2007; Lost City 289 has "You should"
        player.sendMessage('I should deal with that ghost before trying to take the key again.');
    } else if (stageOf(player) >= Stage.beatDayth) {
        await isTaken(player, npc);
    } else {
        await slipsAway(action);
    }
};
