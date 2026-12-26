import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { random } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { Emote, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { stepThrough, swingDoor } from '@plugins/objects/doors/walk-through-door';
import { isFriendOfAlKharid } from '@plugins/quests/f2p-quest-states';
import { coinsHeld, payCoins } from './fare';

/**
 * The toll gate between Lumbridge and Al-Kharid, as 2004Scape's border_gate.rs2 has it. A border guard asks 10 coins
 * of anyone who wants through, and lets a friend of Al-Kharid (Prince Ali saved) through for free. Opening the gate
 * talks to the guard on the player's side, if one stands next to the player; paying the toll at the gate skips the
 * talk. Through the gate, both leaves swing open for two ticks and the player steps to the other side.
 */

const TOLL = 10;

const LEFT_GATE = 'rs:object/2882';
const RIGHT_GATE = 'rs:object/2883';
/** The leaves swung open, and how far each turns from the shut gate: 2004Scape's loc_1562 and loc_1563. */
const LEAVES = [
    { gate: 2882, leaf: 1562, turn: 3 },
    { gate: 2883, leaf: 1563, turn: 1 },
];

/** The gate: two leaves on the west edges of these tiles, Lumbridge to the west and Al-Kharid to the east. */
const GATE_X = 3268;
const GATE_ROWS = [3227, 3228];
/** Where a player the guard lets through is walked to before the gate: 0_51_50_4_27, or the tile west of it. */
const THROUGH_ROW = 3227;

/** The guards on the Lumbridge side and on the Al-Kharid side. */
const WEST_GUARD = 'rs:border_guard';
const EAST_GUARD = 'rs:border_guard:926';

/** grate_open, as 2004Scape plays it for the gate. */
const GATE_SOUND = 69;

/** 2004Scape's chat faces, by the animation each plays. */
const QUIZ = Emote.POMPOUS;

const westOfGate = (player: Player): boolean => player.position.x < GATE_X;

/** RuneScript's distance: the most tiles apart on either axis. */
const distance = (a: Position, b: Position): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

const pDelay = (player: Player, n: number): Promise<void> => player.delayManager.scriptDelay(n);

/** ~forcemove: the player walked a tile a tick, diagonally first, to `to`. Whether they got there: not one moved elsewhere on the way. */
const forceMove = async (player: Player, to: Position): Promise<boolean> => {
    while (!player.position.equals(to)) {
        const { x, y } = player.position;
        const next = new Position(x + Math.sign(to.x - x), y + Math.sign(to.y - y), to.level);
        stepThrough(player, next);
        await pDelay(player, 0);
        if (!player.position.equals(next)) {
            return false;
        }
    }
    return true;
};

/** Both leaves swung open for two ticks. A leaf already open for someone else is left to them. */
const openGate = (player: Player): void => {
    for (const [i, { gate, leaf, turn }] of LEAVES.entries()) {
        const at = new Position(GATE_X, GATE_ROWS[i], 0);
        const { object } = activeWorld.findObjectAtLocation(player, gate, at);
        if (object) {
            void swingDoor(player.instance, object, leaf, (object.orientation + turn) & 3);
        }
    }
};

/**
 * `@enter_through_border_gate_toll`: the gate swings open and the player is put through, onto the gate's own tile
 * going east or the tile west of it going west.
 */
const enterThrough = async (player: Player, goingEast: boolean, gateRow: number | null): Promise<void> => {
    const { x, y } = player.position;
    const destination = goingEast ? new Position(x + 1, y, 0) : new Position(GATE_X - 1, gateRow ?? y, 0);
    openGate(player);
    player.playSound(GATE_SOUND);
    stepThrough(player, destination);
    await pDelay(player, 0);
};

/**
 * `@pass_toll_gate`: a player at the gate, having clicked it, goes straight through; one let through by the guard is
 * walked to the gate first.
 */
const passTollGate = async (player: Player, gate: Position | null): Promise<void> => {
    const goingEast = westOfGate(player);
    if (gate && distance(player.position, gate) <= 1) {
        const onGate = player.position.x === GATE_X && GATE_ROWS.includes(player.position.y);
        if (!goingEast && !onGate) {
            stepThrough(player, gate);
            await pDelay(player, 2);
        } else {
            await pDelay(player, 1);
        }
        await enterThrough(player, goingEast, gate.y);
        return;
    }
    await pDelay(player, 0);
    if (!(await forceMove(player, new Position(goingEast ? GATE_X - 1 : GATE_X, THROUGH_ROW, 0)))) {
        return;
    }
    await pDelay(player, 0);
    await enterThrough(player, goingEast, null);
};

/** The guard's toll, and the player through the gate if paid or a friend. */
const talkToGuard = async (player: Player, guard: Npc, gate: Position | null): Promise<void> => {
    const friend = isFriendOfAlKharid(player);
    let paying = false;
    const finished = await dialogue(
        [player, { npc: guard, key: 'guard' }],
        friend
            ? [player => [QUIZ, 'Can I come through this gate?'], guard => [QUIZ, 'You may pass for free, you are a friend of Al-Kharid.']]
            : [
                  player => [QUIZ, 'Can I come through this gate?'],
                  guard => [QUIZ, 'You must pay a toll of 10 gold coins to pass.'],
                  options => [
                      "No thank you, I'll walk around.",
                      [player => [QUIZ, "No, thank you. I'll walk around."], guard => [QUIZ, 'Ok suit yourself.']],
                      'Who does my money go to?',
                      [player => [QUIZ, 'Who does my money go to?'], guard => [QUIZ, 'The money goes to the city of Al-Kharid.']],
                      'Yes, ok.',
                      [player => [QUIZ, 'Yes, ok.'], execute(() => (paying = true))],
                  ],
              ],
    );
    if (!finished) {
        return;
    }
    if (!friend) {
        if (!paying) {
            return;
        }
        if (coinsHeld(player) < TOLL) {
            await dialogue([player], [player => [QUIZ, "Oh dear, I don't actually seem to have enough money."]]);
            return;
        }
        player.sendMessage('You pay the guard.');
        payCoins(player, TOLL);
    }
    await passTollGate(player, gate);
};

const talkTo: npcInteractionActionHandler = ({ player, npc }) => talkToGuard(player, npc, null);

/** Opening the gate talks to the guard on the player's side, if one stands within a tile of the player. */
const open: objectInteractionActionHandler = async ({ player, position }) => {
    const key = westOfGate(player) ? WEST_GUARD : EAST_GUARD;
    const guard = activeWorld
        .findNpcsByKey(key, player.instance.instanceId)
        .find(npc => npc.position.level === player.position.level && distance(npc.position, player.position) <= 1);
    if (guard) {
        await talkToGuard(player, guard, new Position(position.x, position.y, position.level));
    }
};

/**
 * Pay-toll(10gp), the 435's fourth option on the gate (OSRS's; 2004Scape has only Open): no talk, the toll paid and
 * the player through as if they had clicked Open and said yes. A friend of Al-Kharid goes through free. No recording
 * has this option; what it says to one who pays (NS-1) and to a friend is on film, and the short of coins line is 2004Scape's.
 */
const payToll: objectInteractionActionHandler = async ({ player, position }) => {
    if (isFriendOfAlKharid(player)) {
        // On film, the option clicked and no talk: video AeMRG94A5KY, 12 December 2006, at 3:25
        player.sendMessage('The guards let you through for free.');
    } else {
        if (coinsHeld(player) < TOLL) {
            await dialogue([player], [player => [QUIZ, "Oh dear, I don't actually seem to have enough money."]]);
            return;
        }
        // On film: video 67aR5-_INcU, 28 November 2006, at 0:01
        player.sendMessage('You quickly pay the 10 gold toll and go through the gates.');
        payCoins(player, TOLL);
    }
    await passTollGate(player, new Position(position.x, position.y, position.level));
};

/** Every four ticks a guard not talking to anyone has a one-in-four chance to look at a tile beside it. */
const SCOUT_TICKS = 4;
const scout: npcInitActionHandler = ({ npc }) => {
    void (async () => {
        while (npc.exists) {
            try {
                await npc.tickQueue.requestTicks({ ticks: SCOUT_TICKS });
            } catch {
                return;
            }
            if (random() >= 0.25 || npc.mindsSomebody || npc.metadata.faceActor) {
                continue;
            }
            const { x, y, level } = npc.position;
            let dx = 0;
            let dy = 0;
            for (let tries = 0; dx === 0 && dy === 0 && tries < 10; tries++) {
                dx = Math.floor(random() * 3) - 1;
                dy = Math.floor(random() * 3) - 1;
            }
            npc.face(new Position(x + dx, y + dy, level), false);
        }
    })();
};

export default {
    pluginId: 'rs:al_kharid_toll_gate',
    hooks: [
        {
            type: 'npc_interaction',
            npcs: [WEST_GUARD, EAST_GUARD],
            options: 'talk-to',
            priority: -20,
            mayPass: true,
            walkTo: true,
            handler: talkTo,
        },
        { type: 'object_interaction', objectIds: [LEFT_GATE, RIGHT_GATE], options: 'open', walkTo: true, handler: open },
        { type: 'object_interaction', objectIds: [LEFT_GATE, RIGHT_GATE], options: 'pay-toll(10gp)', walkTo: true, handler: payToll },
        { type: 'npc_init', npcs: [WEST_GUARD, EAST_GUARD], handler: scout },
    ],
};
