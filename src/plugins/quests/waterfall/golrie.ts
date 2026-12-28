import type { itemOnObjectActionHandler } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import type { LandscapeObject } from '@runejs/filestore';
import { GOLRIES_KEY, PEBBLE, Stage, carries, stageOf, stateOf, update } from './stages';

/**
 * Golrie, who has locked himself in under the Tree Gnome Village, his gate and the crate with its key: golrie.rs2 and quest_waterfall.rs2, with
 * the lines of the film of 18 March 2007 (D80JSlBEC6I, 4:07 to 5:06).
 */
const GOLRIE = 'rs:golrie';
const GATE_OPEN = 1541;
// UNVERIFIED (MT-76): it sounds as any door does, door_open 62: this very gate is in no recording. 62 is Lost City's, whose same routine and leaf
// are recorded with it at the Wilderness course's south door. A recording or a film with sound would prove it

/** How far off he hears who is at his gate: from two tiles beyond them, which is in his room (Lost City 377, quest_waterfall.rs2). */
const HEARS_WITHIN = 5;
const BEYOND_GATE = 2;
const golrieBy = ({ position: { x, y, level } }: Player): Npc | undefined => {
    const inHisRoom = new Position(x, y + BEYOND_GATE, level);
    return (
        activeWorld.npcList.find(
            npc => npc?.exists && npc.key === GOLRIE && npc.position.withinInteractionDistance(inHisRoom, HEARS_WITHIN),
        ) ?? undefined
    );
};

export const searchKeyCrate: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You search the crate');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    if (stageOf(player) < Stage.readBook) {
        player.sendMessage('You find nothing of interest.');
    } else if (carries(player, GOLRIES_KEY)) {
        player.sendMessage('but find nothing');
    } else {
        player.sendMessage('and find a large key');
        giveOrDrop(player, { itemId: gameId(GOLRIES_KEY), amount: 1 });
    }
};

const throughGate = async (player: Player, gate: LandscapeObject): Promise<void> => {
    const entering = onDoorAxis(player, gate);
    if (entering) {
        player.sendMessage('The key fits the gate');
        if (!(await waitsThere(player, 2))) {
            return;
        }
    }
    await walkThroughDoor(player, gate, GATE_OPEN, entering);
    if (entering) {
        player.sendMessage('You open the gate and walk through');
    }
};

/** Whoever is in with him goes out; from outside it wants the key used on it, and is not opened by a click (a film Lost City names). */
export const openGate: objectInteractionActionHandler = async ({ player, object }) => {
    if (!onDoorAxis(player, object)) {
        await throughGate(player, object);
        return;
    }
    if (stateOf(player).golrieHasKey) {
        player.sendMessage('Golrie has locked himself in.');
        return;
    }
    const golrie = golrieBy(player);
    if (stageOf(player) <= Stage.readBook && !carries(player, GOLRIES_KEY) && golrie) {
        await dialogue(
            [player, { npc: golrie, key: 'golrie' }],
            stageOf(player) < Stage.readBook
                ? [golrie => [Mood.neutral, `What are you doing down here?\nLeave before you get yourself into trouble.`]]
                : [
                      player => [Mood.neutral, `Hello, are you okay?`],
                      golrie => [
                          Mood.neutral,
                          `Oh, don't worry, I'm totally fine. I locked myself in here for protection, but I've left the key somewhere.`,
                      ],
                      player => [Mood.confused, `Okay... I'll have a look for a key.`],
                  ],
        );
    }
    player.sendMessage('The gate is locked.');
};

export const keyOnGate: itemOnObjectActionHandler = ({ player, object }) => throughGate(player, object);

/** He has his key again from whoever carries it, whatever else is found. */
const givesKeyBack = async (player: Player): Promise<boolean> => {
    if (player.removeFirstItem(GOLRIES_KEY) === -1) {
        return true;
    }
    player.sendMessage('You give Golrie the key.');
    return waitsThere(player, 2);
};

export const talkToGolrie: npcInteractionActionHandler = async ({ player, npc }) => {
    const both = [player, { npc, key: 'golrie' }];
    const isHeardOut = await dialogue(both, [
        player => [Mood.neutral, `Hello, is your name Golrie?`],
        golrie => [
            Mood.neutral,
            `That's me. I've been stuck in here for weeks, those goblins are trying to steal my family's heirlooms. My Grandad gave me all sorts of old junk.`,
        ],
        player => [Mood.neutral, `Do you mind if I have a look?`],
        golrie => [Mood.neutral, `No, of course not.`],
    ]);
    if (!isHeardOut) {
        return;
    }
    player.sendMessage('You look amongst the junk on the floor.');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    if (carries(player, PEBBLE)) {
        player.sendMessage('You find nothing of interest.');
        if (!(await waitsThere(player, 2))) {
            return;
        }
    } else {
        // The film, 4:52: "Mixed", where Lost City has a small letter
        player.sendMessage("Mixed with the junk on the floor you find Glarial's pebble.");
        if (!(await waitsThere(player, 2))) {
            return;
        }
        const isGiven = await dialogue(both, [
            player => [Mood.neutral, `Could I take this old pebble?`],
            golrie => [Mood.neutral, `Oh that, yes have it, it's just some old elven junk I believe.`],
        ]);
        if (!isGiven) {
            return;
        }
        giveOrDrop(player, { itemId: gameId(PEBBLE), amount: 1 });
        update(player, { golrieHasKey: true });
    }
    if (!(await givesKeyBack(player))) {
        return;
    }
    await dialogue(both, [
        golrie => [Mood.neutral, `Thanks a lot for the key traveller. I think I'll wait in here until those goblins get bored and leave.`],
        player => [Mood.neutral, `OK... Take care Golrie.`],
    ]);
};
