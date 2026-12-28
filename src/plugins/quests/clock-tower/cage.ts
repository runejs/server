import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { schedule } from '@engine/world/task';
import { doorOpenOffset, onDoorAxis } from '@plugins/objects/doors/walk-through-door';
import { showStage } from '@plugins/objects/staged-object';
import { waitsThere } from '@plugins/quests/waits-there';
import type { LandscapeObject } from '@runejs/filestore';

/**
 * The rats' cage and the two levers before it, which are everybody's: Lost City 377's quest_cog_gates_and_levers.rs2. The western lever works
 * the gate; the eastern does nothing.
 *
 * UNVERIFIED (MF-193): that levers and gate stand 500 ticks, which is Lost City's alone. A film that waits would settle it.
 */
export const Loc = { gate: 37, gateLeaf: 1541, cageLever: 33, cageLeverPulled: 35, idleLever: 34, idleLeverPulled: 36 } as const;
const GATE_AT = new Position(2595, 9657, 0);
const LEVER_AT = new Position(2591, 9661, 0);
const STANDS = standsFor(500);

export const GRATE = 'rs:sound/grate_open';
const LEVER_SOUND = 'rs:sound/lever';
/** human_leverdown. UNVERIFIED (MF-193): Lost City's; it notes that Old School and RuneScape 3 have 2141 here, which our cache has too. */
const PULLS = 834;

/** The gate as it stands open, wherever it does. */
const openGates = new WeakMap<WorldInstance, { gate: LandscapeObject; leaf: LandscapeObject }>();

const shutGate = (instance: WorldInstance): void => {
    const open = openGates.get(instance);
    if (open) {
        openGates.delete(instance);
        instance.despawnGameObject(open.leaf);
        instance.showGameObject(open.gate);
    }
};

const openGate = async (instance: WorldInstance, gate: LandscapeObject): Promise<void> => {
    if (openGates.has(instance)) {
        return;
    }
    const [dx, dy] = doorOpenOffset(gate);
    const { type, level, x, y, orientation } = gate;
    const leaf = { objectId: Loc.gateLeaf, type, level, x: x + dx, y: y + dy, orientation: (orientation + 1) & 3 } as LandscapeObject;
    const open = { gate, leaf };
    openGates.set(instance, open);
    instance.hideGameObject(gate);
    instance.spawnGameObject(leaf);
    await schedule(STANDS);
    if (openGates.get(instance) === open) {
        shutGate(instance);
    }
};

const objectAt = (player: Player, objectId: number, at: Position): LandscapeObject | null =>
    activeWorld.findObjectAtLocation(player, objectId, at).object;

const PULLED = new Map<number, number>([
    [Loc.cageLever, Loc.cageLeverPulled],
    [Loc.cageLeverPulled, Loc.cageLever],
    [Loc.idleLever, Loc.idleLeverPulled],
    [Loc.idleLeverPulled, Loc.idleLever],
]);
export const LEVERS = [...PULLED.keys()];

export const pullsLever = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (!(await waitsThere(player, 0))) {
        return;
    }
    const { instance } = player;
    player.face(new Position(object.x, object.y - 1, object.level));
    player.playAnimation(PULLS);
    player.playSound(LEVER_SOUND);
    void showStage(instance, object, PULLED.get(object.objectId)!, STANDS);
    if (object.objectId === Loc.cageLeverPulled) {
        shutGate(instance);
    } else if (object.objectId === Loc.cageLever) {
        const gate = objectAt(player, Loc.gate, GATE_AT);
        if (gate) {
            void openGate(instance, gate);
        }
    }
};

/** From inside the cage it opens to a push, and turns the lever with it. */
export const opensGate = ({ player, object }: ObjectInteractionAction): void => {
    if (!onDoorAxis(player, object)) {
        player.sendMessage("The door doesn't seem to open from here...");
        return;
    }
    const { instance } = player;
    void openGate(instance, object);
    player.playSound(GRATE);
    const lever = objectAt(player, Loc.cageLever, LEVER_AT);
    if (lever) {
        void showStage(instance, lever, Loc.cageLeverPulled, STANDS);
    }
};
