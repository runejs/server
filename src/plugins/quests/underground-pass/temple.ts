import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { npcInitActionHandler } from '@engine/action/pipe/npc-init.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import { canStandAt } from '@engine/world/map/standing';
import { Position } from '@engine/world/position';
import { isDying } from '@plugins/combat/core/combat-state';
import { fillsStaff } from '@plugins/combat/ibans-staff.plugin';
import { protectsFrom } from '@plugins/combat/prayer/prayers';
import { takeOne } from '@plugins/items/take-one';
import { showStage } from '@plugins/objects/staged-object';
import { evenIfTheyLeave } from '@plugins/player/even-if-they-leave';
import { npcNear } from '@plugins/quests/fight-arena/stages';
import { waitsThere } from '@plugins/quests/waits-there';
import { hurt, onObstacle, pDelay, walkOverTo } from '@plugins/skills/agility/obstacles';
import { comesTo } from './held';
import { Item, Stage, carries, dollIsWhole, gives, goesFrom, isDone, stageOf } from './stages';

/**
 * Iban's temple: quest_upass.rs2 and lord_iban.rs2. The end's order is on both films to the second; the rocks, and how the doors open, are on OSRS
 * recording 2968, where another player finishes the quest beside the recorder (t5351 to t5387).
 */
export const IBAN = 'rs:lord_iban';
const HE_IS_NEAR = 16;
/** The side of the square about him in which anybody is near. */
const ABOUT_HIM = 2 * HE_IS_NEAR + 1;
const LEAVES: Record<number, number> = { 3333: 3335, 3334: 3336 };
const LEAF_STANDS = 3;
const OUTSIDE_X = 2145;

const isDressedForIt = (player: Player): boolean =>
    player.isItemEquipped(Item.robeTop) &&
    player.isItemEquipped(Item.robeSkirt) &&
    player.equipment.items.filter(Boolean).length === [Item.robeTop, Item.robeSkirt].length;

export const opensTemple = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const isEntering = player.position.x > object.x;
    if (isEntering && !isDressedForIt(player)) {
        player.sendMessage('The door refuses to open...');
        if (await waitsThere(player, 1)) {
            player.sendMessage('Only followers of Zamorak may enter.');
        }
        return;
    }
    // Until the King has been told one may still go in
    if (isEntering && isDone(player)) {
        player.sendMessage('The temple is in ruins...');
        if (await waitsThere(player, 2)) {
            player.sendMessage('...You cannot enter.');
        }
        return;
    }
    await onObstacle(player, async () => {
        player.playSound('rs:sound/bigdoor_open');
        await pDelay(0);
        player.sendMessage('You pull open the large doors...');
        void showStage(player.instance, object, LEAVES[object.objectId], LEAF_STANDS);
        await walkOverTo(player, new Position(isEntering ? object.x - 1 : OUTSIDE_X, player.position.y, player.position.level));
        if (!isEntering) {
            player.sendMessage('...And walk out of the temple.');
        }
    });
    if (isEntering) {
        await isSensed(player);
    }
};

const isSensed = async (player: Player): Promise<void> => {
    if (!dollIsWhole(player) || !carries(player, Item.doll) || stageOf(player) >= Stage.ibanIsDead) {
        return;
    }
    goesFrom(player, Stage.hasDoll, Stage.facedIban);
    const iban = npcNear(player, IBAN, HE_IS_NEAR);
    if (!iban) {
        return;
    }
    const says = (line: string): void => {
        player.sendMessage(`Iban: ${line}`);
        iban.say(line);
    };
    player.sendMessage('Iban seems to sense danger.');
    player.sendMessage("Iban: Who dares bring the witch's magic into my temple?");
    player.sendMessage('His eyes fixate on you as he raises his arm...');
    says('An imposter dares desecrate this sacred place!');
    for (const line of ['...Home to the only true child of Zamorak.', 'Join the damned, mortal!']) {
        await activeWorld.ticks(2);
        if (!player.inWorld || !iban.exists) {
            return;
        }
        says(line);
    }
};

/** Those whose doll is in the pit. */
const falling = new WeakSet<Npc>();

// --- What he rains on whoever comes in ---

const THREATS = [
    'Begone from my temple!',
    'Fool!',
    "I'll swallow your soul!",
    'You belong in the slave pits!',
    'You will die, frail mortal.',
    'You dare to defy me?!?',
    'Who dares desecrate my temple!',
    'I am the great Iban, I cannot die!',
];
const TEMPLE: Area = { x: 2132, y: 4636, w: 12, h: 20, level: 1 };
/**
 * UNVERIFIED (CB-123): all of the rain's numbers, which are Lost City's and name no source. Recording 2968 shows five bolts at once in some thirty
 * ticks, but after Old School had rebuilt the quest. That Protect from Magic keeps the hurt off is tip.it's of 28 September 2006: "(Protect from magic
 * extremely useful here! Put it on, and you want have any trouble)", which may mean the throw as well: that one is thrown back all the same is ours.
 * Each bolt is heard as firewave_hit, as recorded there; the bank also has "iban lightning" (1341), which no recording plays, and which 2006 may have had.
 * A film of 2006 or 2007 with its picture, and its sound, would settle it.
 */
const RAIN = { every: 10, rounds: 8, bolts: 25, hurts: [5, 10] as const, x: 2136, y: 4639, w: 6, h: 12, level: 1 };
const RAISES_ARM = 347;
const BOLT = 83;
const STUNNED = { animation: 848, stars: 80, height: 124 };
const BOLT_HEARD = 'rs:sound/firewave_hit';

const isStruck = (player: Player): void => {
    if (!protectsFrom(player, 'magic')) {
        hurt(player, randomBetween(...RAIN.hurts));
    }
    const { x, y, level } = player.position;
    // Back towards the door, as long as there is room behind too
    if (canStandAt(player.instance, new Position(x + 1, y, level)) && canStandAt(player.instance, new Position(x + 2, y, level))) {
        player.walkingQueue.clear();
        player.teleport(new Position(x + 1, y, level));
        player.playAnimation(STUNNED.animation);
        player.playGraphics({ id: STUNNED.stars, height: STUNNED.height, delay: 0 });
        player.playSound('rs:sound/stunned');
    }
};
const rains = (iban: Npc): void => {
    const { instance } = iban;
    for (let bolt = 0; bolt < RAIN.bolts; bolt++) {
        const at = new Position(RAIN.x + randomBetween(0, RAIN.w - 1), RAIN.y + randomBetween(0, RAIN.h - 1), RAIN.level);
        if (!canStandAt(instance, at)) {
            continue;
        }
        instance.playGraphic(at, BOLT);
        insideTemple(iban)
            .filter(player => player.position.equals(at) && !player.lock.has('cutscene') && !isDying(player))
            .forEach(isStruck);
    }
    // Heard as recorded, but once a tick for all of them
    insideTemple(iban).forEach(player => player.playSound(BOLT_HEARD));
};
const insideTemple = (iban: Npc): Player[] =>
    activeWorld
        .findNearbyPlayers(iban.position, ABOUT_HIM, iban.instance.instanceId)
        .filter(player => player.inWorld && areaContains(TEMPLE, player.position));

/** On and on, as long as he sits there: somebody near sees it through the doors, so he waits for no one to be inside. */
export const ibanAwakes: npcInitActionHandler = ({ npc: iban }) => {
    void threatens(iban);
};
const threatens = async (iban: Npc): Promise<void> => {
    for (await activeWorld.ticks(RAIN.every); iban.exists; await activeWorld.ticks(RAIN.every - RAIN.rounds)) {
        if (activeWorld.findNearbyPlayers(iban.position, ABOUT_HIM, iban.instance.instanceId).length === 0) {
            await activeWorld.ticks(RAIN.rounds);
            continue;
        }
        // Whoever is dying threatens nobody: his own last words would come a tick late
        if (!falling.has(iban)) {
            const { x, y, level } = iban.position;
            iban.face(new Position(x + 8, y, level), false, false, false);
            iban.playAnimation(RAISES_ARM);
            iban.say(THREATS[randomBetween(0, THREATS.length - 1)]);
        }
        // What is on its way falls, whatever becomes of him
        for (let round = 0; round < RAIN.rounds; round++) {
            rains(iban);
            await activeWorld.ticks(1);
        }
    }
};

// --- His end ---

const ROCK = 60;
type Rock = [x: number, y: number, delay: number];
/** Lost City's four, three of them recorded in these very ticks, and a fifth it lacks. */
const ROCKS: Rock[][] = [
    [
        [2137, 4646, 10],
        [2139, 4651, 20],
    ],
    [
        [2135, 4652, 15],
        [2140, 4644, 20],
    ],
    [],
    [[2141, 4646, 20]],
];
const THROWN_TO = new Position(2482, 9607, 0);
const LOOT: [string, number][] = [
    [Item.staff, 1],
    ['rs:death_rune', 15],
    ['rs:fire_rune', 30],
];
export const throwsDollIn = async ({ player }: ItemOnObjectAction): Promise<void> => {
    const iban = npcNear(player, IBAN, HE_IS_NEAR);
    if (stageOf(player) >= Stage.ibanIsDead || !iban || falling.has(iban)) {
        player.sendMessage('Iban is already dead...');
        return;
    }
    if (!dollIsWhole(player)) {
        player.sendMessage('The doll is still incomplete.');
        return;
    }
    if (!takeOne(player, Item.doll)) {
        return;
    }
    // From here on he is lost, whoever does not stay to see it
    falling.add(iban);
    goesFrom(player, Stage.hasDoll, Stage.facedIban);
    goesFrom(player, Stage.facedIban, Stage.ibanIsDead);
    await comesTo(player, THROWN_TO, () => endsIban(player, iban));
};

const endsIban = async (player: Player, iban: Npc): Promise<void> => {
    const says = (line: string): void => {
        player.sendMessage(`Iban: ${line}`);
        iban.say(line);
    };
    const findsLoot = evenIfTheyLeave(player, () => {
        // "This staff has 120 charges" (tip.it, 28 September 2006), and so Lost City
        fillsStaff(player);
        LOOT.forEach(([item, amount]) => gives(player, item, amount));
    });
    player.sendMessage('You throw the doll of Iban into the pit...');
    await pDelay(1);
    says("What's happening? It's dark here...so dark!");
    await pDelay(1);
    says("I'm falling into the dark, what have you done?");
    player.sendMessage('Iban falls to his knees clutching his throat...');
    await pDelay(1);
    says('Noooooooo!');
    player.sendMessage('Iban slumps motionless to the floor...');
    iban.kill(true);
    await pDelay(1);
    player.sendMessage('A roar comes from the pit of the damned.');
    player.sendMessage('The infamous Iban has finally gone to rest.');
    await pDelay(1);
    findsLoot();
    player.sendMessage('Amongst Ibans remains you find his staff and some runes.');
    await pDelay(2);
    player.camera.shake('x', 8, 0, 0);
    player.sendMessage('Suddenly around you rocks crash to the floor');
    player.sendMessage('as the ground begins to shake...');
    for (const [tick, rocks] of ROCKS.entries()) {
        if (tick === ROCKS.length - 2) {
            player.sendMessage('...The temple walls begin to collapse in...');
        }
        rocks.forEach(([x, y, delay]) => iban.instance.playGraphic(new Position(x, y, 1), ROCK, 0, delay));
        await pDelay(0);
    }
    player.sendMessage("...And you're thrown from the temple platform.");
    player.camera.reset();
};
