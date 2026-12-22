import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { widgets } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { ContentPlugin } from '@engine/plugins/plugin.types';
import { activeWorld } from '@engine/world';
import { dialogue, execute, titled } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { openBankInterface } from '@plugins/objects/bank/bank.plugin';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { askForFine, progress, scoldEscapee, takeFromStack } from './shantay.plugin';

/**
 * The Shantay Pass itself: the gate into the desert (4031) and its guard (838), the cell's door (2692), Shantay's
 * chest (2693) and the disclaimer handed out at the gate. Lost City 377's shantay_pass.rs2, shantay_chest.rs2 and
 * thshantaydisc.rs2, every face theirs, neutral; where the OSRS wiki's transcripts (Shantay Guard, Shantay, Shantay
 * disclaimer) word a line differently, theirs. The poster keeps Lost City's words, which it took from a page of April
 * 2006. The 435 cache has no interface for the desert's warning, so it is the chatbox's.
 */

const PASS = 'rs:shantay_pass';
const DISCLAIMER = 'rs:shantay_disclaimer';
const GUARD = 'rs:shantay_guard:838';
/** How near the guard must be to the player for the gate to answer (npc_find's distance). */
const GUARD_DISTANCE = 5;
/** How near Shantay must be to come to the cell's door. */
const SHANTAY_DISTANCE = 12;
/** North of the gate's middle, where a player let through is stood first, and how far the gate then takes them. */
const BEFORE_GATE = new Position(3304, 3118, 0);
const THROUGH_GATE = 3;
/** The swung leaf of the cell's door and its sound (`~open_and_close_metal_gate(loc_1541, …)`). */
const CELL_DOOR_OPEN = 1541;
const CELL_DOOR_SOUND = 'rs:sound/grate_open';

// UNVERIFIED (MF-5): the poster's words here and below are Lost City 377's, which cites a 2006 video and a page of April
// 2006 that nobody here has read. Either would settle them.
const POSTER =
    'The Desert is a VERY Dangerous place. Do not enter if\nyou are scared of dying. Beware of high temperatures,\nsand storms, robbers, and slavers.';

const npcNear = (player: Player, key: string, distance: number): Npc | undefined =>
    activeWorld.findNpcsByKey(key, player.instance.instanceId).find(npc => {
        const { x, y, level } = npc.position;
        const at = player.position;
        return npc.exists && level === at.level && Math.max(Math.abs(x - at.x), Math.abs(y - at.y)) <= distance;
    });

/** The poster by the gate, for a player without a disclaimer: whether they still want to go. */
const bravesThePoster = async (player: Player): Promise<boolean> => {
    let brave = false;
    await dialogue(
        [player],
        [
            text => 'There is a large poster on the wall near the gateway. It reads:',
            text => POSTER,
            text => 'That seems pretty scary! Are you sure you want to go through?',
            options =>
                titled('Go into Desert?', [
                    "Yeah, that poster doesn't scare me!",
                    [execute(() => (brave = true))],
                    "No, I'm having serious second thoughts now.",
                    [],
                ]),
        ],
    );
    return brave;
};

/** Through the gate: onto the tile before it, turned to the desert, then past it (`[queue,shantay_pass_enter]`). */
const goThrough = async (player: Player): Promise<void> => {
    player.sendMessage('You go through the gate.');
    player.teleport(BEFORE_GATE);
    await player.delayManager.scriptDelay(0);
    const beyond = new Position(BEFORE_GATE.x, BEFORE_GATE.y - THROUGH_GATE, BEFORE_GATE.level);
    player.face(beyond);
    await player.delayManager.scriptDelay(0);
    player.teleport(beyond);
};

/** The guard asks for the pass, takes it, and lets the player into the desert with a disclaimer. */
const showPass = async (player: Player, guard: Npc): Promise<void> => {
    const participants = [player, { npc: guard, key: 'guard' }];
    const pass = gameId(PASS);
    if (!player.inventory.has(pass)) {
        // UNVERIFIED (MF-2): OSRS's words, from the wiki's transcript; Lost City 377 has others. A 2005-07 video would settle it
        await dialogue(participants, [
            guard => [
                Mood.neutral,
                "You'll need a Shantay pass to go through the gate into the desert. See Shantay, he'll sell you one for a very reasonable price.",
            ],
        ]);
        return;
    }
    const disclaimer = gameId(DISCLAIMER);
    if (!player.inventory.has(disclaimer) && !(await bravesThePoster(player))) {
        return;
    }
    const shown = await dialogue(participants, [
        guard => [Mood.neutral, 'Can I see your Shantay Desert Pass please.'],
        item => [pass, 'You hand over a Shantay Pass.'],
        player => [Mood.neutral, 'Sure, here you go!'],
    ]);
    // The pass may have gone while the guard asked for it
    if (!shown || !takeFromStack(player, PASS, 1)) {
        return;
    }
    if (!player.inventory.has(disclaimer)) {
        if (!player.giveItem(disclaimer)) {
            player.instance.spawnWorldItem({ itemId: disclaimer, amount: 1 }, player.position, { owner: player, expires: 300 });
        }
        await dialogue(participants, [
            guard => [Mood.neutral, "Here, have a disclaimer... It means that Shantay isn't responsible if you die in the desert."],
        ]);
    }
    await goThrough(player);
};

const talkToGuard: npcInteractionActionHandler = async ({ player, npc }) => {
    let wantsIn = false;
    await dialogue(
        [player, { npc, key: 'guard' }],
        [
            guard => [Mood.neutral, 'Hello there! What can I do for you?'],
            options => [
                "I'd like to go into the desert please.",
                [player => [Mood.neutral, "I'd like to go into the desert please."], execute(() => (wantsIn = true))],
                // UNVERIFIED (MF-2): his goodbye is OSRS's, from the wiki's transcript; Lost City 377 lacks it
                'Nothing thanks.',
                [player => [Mood.neutral, 'Nothing thanks.'], guard => [Mood.neutral, 'Okay then, have a nice day.']],
            ],
        ],
    );
    if (wantsIn) {
        await showPass(player, npc);
    }
};

/** Go-through: into the desert by the guard and a pass; out of it freely. */
const goThroughGate: objectInteractionActionHandler = async ({ player, object }) => {
    if (player.position.y <= object.y) {
        await player.delayManager.scriptDelay(0);
        const { x, y, level } = player.position;
        player.teleport(new Position(x, y + THROUGH_GATE, level));
        return;
    }
    const guard = npcNear(player, GUARD, GUARD_DISTANCE);
    if (guard) {
        await showPass(player, guard);
    }
};

const lookAtGate: objectInteractionActionHandler = async ({ player }) => {
    await dialogue(
        [player],
        [
            text => 'You look at the huge stone gate.\nNear the gate is a large billboard poster, it reads:',
            text => POSTER,
            text => 'Despite this warning lots of people seem to pass through the gate.',
        ],
    );
};

/** The cell's door: Shantay comes about the fine while the player owes it, and otherwise it opens. */
const openCellDoor: objectInteractionActionHandler = async ({ player, object }) => {
    const inside = onDoorAxis(player, object);
    const shantay = progress(player) === 'jailed' ? npcNear(player, 'rs:shantay', SHANTAY_DISTANCE) : undefined;
    if (shantay && !inside) {
        await scoldEscapee(player, shantay);
        return;
    }
    if (shantay) {
        // UNVERIFIED (MF-3): both messages are OSRS's, from the wiki's transcript; Lost City 377 has neither
        player.sendMessage('This door is locked.');
        player.sendMessage('Shantay saunters over to talk with you.');
        await askForFine(player, shantay, 'If you want to be let out, you have to pay a fine of five gold. Do you want to pay now?');
        return;
    }
    await walkThroughDoor(player, object, CELL_DOOR_OPEN, inside, { sound: CELL_DOOR_SOUND });
};

const openChest: objectInteractionActionHandler = async details => {
    const read = await dialogue(
        [details.player],
        [text => 'This chest is used by Shantay and his men. They can put things in and out of storage for you. You open the bank.'],
    );
    if (read) {
        openBankInterface(details);
    }
};

/** The disclaimer's first page, all in red. Its lines run on: the 435's item box is too narrow for Lost City's breaks. */
const DISCLAIMER_TEXT =
    "<col=ff0000>*** Shantay Disclaimer ***\nThe Desert is a VERY Dangerous place. Do not enter if you're afraid of dying. Beware of high temperatures, sand storms, and slavers.</col>";

const readDisclaimer: itemInteractionActionHandler = async ({ player }) => {
    await dialogue(
        [player],
        [
            item => [DISCLAIMER, DISCLAIMER_TEXT],
            item => [DISCLAIMER, 'No responsibility is taken by Shantay if anything bad happens to you under any circumstances.'],
        ],
    );
};

const plugin: ContentPlugin = {
    pluginId: 'rs:shantay_pass',
    hooks: [
        { type: 'npc_interaction', npcs: GUARD, options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talkToGuard },
        { type: 'object_interaction', objectIds: 'rs:object/4031', options: 'go-through', walkTo: true, handler: goThroughGate },
        { type: 'object_interaction', objectIds: 'rs:object/4031', options: 'look-at', walkTo: true, handler: lookAtGate },
        { type: 'object_interaction', objectIds: 'rs:object/2692', options: 'open', walkTo: true, handler: openCellDoor },
        { type: 'object_interaction', objectIds: 'rs:object/2693', options: 'open', walkTo: true, handler: openChest },
        { type: 'item_interaction', widgets: widgets.inventory, itemIds: DISCLAIMER, options: 'read', handler: readDisclaimer },
    ],
};

export default plugin;
