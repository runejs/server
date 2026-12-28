import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { CacheRef } from '@engine/config/cache-refs';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { type DialogueTree, dialogue, execute } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { type DoubleDoorLeaves, onDoorAxis, walkThroughDoor, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { onObstacle } from '@plugins/skills/agility/obstacles';
import { takeExactly } from '@plugins/travel/fare';
import { GUARDS, anaIsTaken, isHere, isSeenThrough, locksUp, looksLikeSlave, looksOver, nearest, shouts } from './guards';
import { CELL_KEY, IRON_KEY, METAL_KEY, Stage, carries, holdsAna, isDone, reaches, stageOf } from './stages';
import { talks } from './talk';

/**
 * The ways into the Desert Mining Camp and deeper: quest_desertrescue.rs2, less what the remake threw out of it ("You push the door.", the key's two lines).
 * The gate as recording 3792 has it (t14950 to t14953): the tick after the click through it, its leaves turned for two ticks, and a guard's shout after.
 */
export const GATE: DoubleDoorLeaves = { left: 2673, right: 2674, leftOpen: 1573, rightOpen: 1574 };
/** Nobody sees these open: one is through them at once, into the mine or out. */
export const MINE_DOORS = [2675, 2676];
export const WAY_UP = [2690, 2691];
/** UNVERIFIED (MF-201 v): the open leaves of the mine's two iron gates, of which the cache has none: the plain gate's. A film of either would settle it. */
const IRON_GATE = { leftOpen: 1562, rightOpen: 1563 };
export const PRISON_GATE: DoubleDoorLeaves = { left: 2685, right: 2686, ...IRON_GATE };
export const GOOD_MINE: DoubleDoorLeaves = { left: 2687, right: 2688, ...IRON_GATE };
export const bothOf = ({ left, right }: DoubleDoorLeaves): number[] => [left, right];
const IRON: CacheRef = 'rs:sound/iron_door_open';
const SEARCHED = 'The guards search you thoroughly as you go through the gates.';
const NEAR = 15;

const box = async (player: Player, ...lines: string[]): Promise<void> => {
    await dialogue(
        [player],
        lines.map(line => (text: unknown) => line),
    );
};

/** Out through the gate with her: they look inside. */
const jailBreak = async (player: Player): Promise<void> => {
    const guard = nearest(player, GUARDS, NEAR);
    if (!guard) {
        return;
    }
    const men = [player, { npc: guard, key: 'guard' }, { npc: 'rs:ana', key: 'ana' }];
    await dialogue(men, [
        guard => [Mood.angry, `Hey! Where d'ya think you're going with that barrel?`],
        guard => [Mood.angry, `You should know that they go out on the cart!`],
        guard => [Mood.angry, `I'd better check this out.`],
        text => `The guards prise the lid off the barrel...`,
        execute(() => holdsAna(player) && anaIsTaken(player)),
        guard => [Mood.angry, `Blimey - it's a jail break! Guards! Guards! Apprehend them!`],
        guard => [Mood.angry, `They're making a break for it!`],
        ana => [Mood.angry, `I could have told you that we wouldn't get away with it! Now look at the mess you've caused.`],
        text => `The guards grab Ana and drag her away.`,
        ana => [Mood.angry, `Hey, watch it with the hands buster.`],
        ana => [Mood.angry, `These are the up market slaves clothes doncha know!`],
    ]);
    if (isHere(player)) {
        if (holdsAna(player)) {
            anaIsTaken(player);
        }
        await locksUp(player, guard);
    }
};

const SHOUTS_AFTER = 2;
type AtGate = Pick<ObjectInteractionAction, 'player' | 'object'>;
export const opensGate = async ({ player, object }: AtGate): Promise<void> => {
    // The gate hangs on the west edge of the camp, its tiles outside
    const goesIn = player.position.x <= object.x;
    if (!goesIn && holdsAna(player) && !isDone(player)) {
        await jailBreak(player);
        return;
    }
    if (!carries(player, METAL_KEY)) {
        player.sendMessage('This gate needs a key in order to be opened.');
        return;
    }
    player.sendMessage(SEARCHED);
    await walkThroughDoubleDoor(player, object, GATE, onDoorAxis(player, object), IRON);
    if (goesIn) {
        reaches(player, Stage.inCamp);
        await activeWorld.ticks(SHOUTS_AFTER);
        await looksOver(player);
    }
};
export const searchesGate = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    player.position.x <= object.x
        ? box(
              player,
              `You see what looks like a mining compound. There seems to be people mining rocks. They look as if they're chained to the rocks and they're being watched over by the guards. It's not a very happy place.`,
              `You notice that people are thoroughly searched as they enter and leave the compound and people wielding weapons or wearing armour are treated quite severly.`,
          )
        : box(player, `You see a group of mercenaries hanging around outside the compound. They're probably up to no good.`);

// --- The cell ---

export const CELL_DOOR = 2689;
const CELL_DOOR_OPEN = 1541;
export const triesCellDoor = ({ player }: Pick<ObjectInteractionAction, 'player'>): void => {
    player.playSound('rs:sound/locked');
    player.sendMessage('The door seems to be pretty locked.');
};
export const unlocksCell = async ({ player, object }: AtGate): Promise<void> => {
    await walkThroughDoor(player, object, CELL_DOOR_OPEN, onDoorAxis(player, object));
};
export const CELL_KEYS = [CELL_KEY];

// --- The mine ---

/** Through the doors already: the mine lies north of them. */
const DOWN = new Position(3278, 9427, 0);
const UP = new Position(3301, 3036, 0);
/** Of slaves alone. */
const letsThrough = async (player: Player): Promise<boolean> => {
    if (looksLikeSlave(player) || isDone(player)) {
        return true;
    }
    await isSeenThrough(player);
    return false;
};
/** UNVERIFIED (MF-201 w): the footfalls, which grow fainter on the way down and louder on the way up, and that the doors are heard with them. */
export const opensMine = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!(await letsThrough(player))) {
        return;
    }
    player.sendMessage('The doors open with some effort!');
    player.sendMessage(SEARCHED);
    player.playSound('rs:sound/bigdoor_open');
    player.playSound('rs:sound/tt_down_stairs');
    if (!(await waitsThere(player, 1))) {
        return;
    }
    const isFirstTime = stageOf(player) >= Stage.started && stageOf(player) < Stage.inMine;
    player.teleport(DOWN.copy());
    reaches(player, Stage.inMine);
    if (isFirstTime) {
        await box(
            player,
            `The huge doors open into a dark, dank and smelly tunnel. The associated smells of a hundred sweaty miners greets your nostrils. And your ears ring with the 'CLANG CLANG CLANG' as metal hits rock.`,
        );
    }
};
export const watchesMine = ({ player }: ObjectInteractionAction): Promise<void> =>
    box(
        player,
        `You watch the doors for some time. You notice that only slaves seem to go down there. You might be able to sneak down if you pass as a slave.`,
    );
export const leavesMine = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (holdsAna(player) && !isDone(player)) {
        await isStoppedWithBarrel(player);
        return;
    }
    if (!(await letsThrough(player))) {
        return;
    }
    player.sendMessage('The doors open with some effort!');
    player.sendMessage(SEARCHED);
    player.playSound('rs:sound/bigdoor_open');
    player.playSound('rs:sound/tt_up_stairs');
    if (await waitsThere(player, 1)) {
        player.teleport(UP.copy());
    }
};

/** The barrel is heavy, and Ana will not hear it said of herself. */
const isStoppedWithBarrel = async (player: Player): Promise<void> => {
    const guard = nearest(player, GUARDS, NEAR);
    if (!guard) {
        return;
    }
    const barrel = { npc: 'rs:ana:4982', key: 'ana', name: 'Ana (in a Barrel)' };
    const heard: DialogueTree = [
        guard => [Mood.angry, `Hey, where d'ya think you're going with that Barrel?`],
        text => `A guard comes over and takes the barrel off you.`,
        guard => [Mood.quiz, `Cor! This barrel is really heavy! Have you been mining lead?`],
        guard => [Mood.happy, `Har, har har!`],
        ana => [Mood.angry, `How rude! Why I ought to teach you a lesson.`],
        guard => [Mood.shock, `What was that!`],
        item => ['rs:ana_in_a_barrel', `The guard kicks the barrel open!`],
    ];
    await dialogue([player, { npc: guard, key: 'guard' }, barrel], heard);
    if (!isHere(player) || !holdsAna(player)) {
        return;
    }
    anaIsTaken(player);
    await onObstacle(player, async () => {
        shouts(undefined, player, `How dare you say that I'm as heavy as lead?`, 'Ana');
        await activeWorld.ticks(3);
        player.sendMessage('The guards drag Ana away and then throw you into a cell.');
        await activeWorld.ticks(3);
    });
    await locksUp(player, guard);
};

// --- The cave to the deeper mine ---

export const CAVE = [2698, 2699];
const WEST_OF_CAVE = new Position(3278, 9415, 0);
const EAST_OF_CAVE = new Position(3286, 9415, 0);
export const walksThroughCave = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const goesIn = player.position.x < object.x;
    if (!(await letsThrough(player))) {
        return;
    }
    if (goesIn && stageOf(player) < Stage.gavePineapple) {
        const guard = nearest(player, GUARDS, NEAR);
        player.sendMessage('Two guards block your way further into the caves.');
        if (guard) {
            await talks([player, { npc: guard, key: 'guard' }], [guard => [Mood.angry, `Hey you, move away from there!`]]);
        }
        return;
    }
    if (!goesIn && holdsAna(player) && !isDone(player)) {
        await isStoppedWithBarrel(player);
        return;
    }
    player.sendMessage(SEARCHED);
    player.sendMessage(goesIn ? 'You walk into the dark of the cavern...' : 'You walk into the darkness of the cavern...');
    if (await waitsThere(player, 2)) {
        player.teleport((goesIn ? EAST_OF_CAVE : WEST_OF_CAVE).copy());
        player.sendMessage(
            goesIn
                ? 'And emerge in a different part of this huge underground complex.'
                : '... and emerge in a different part of this huge underground complex.',
        );
    }
};

// --- The prison below ---

const ROCK = 'rs:rock:1855';
const ROCKS = 15;
/** The prison lies west of its gate, x 3292. */
export const opensPrison = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const npc = nearest(player, GUARDS, NEAR);
    const isInside = player.position.x < object.x || (player.position.x === object.x && onDoorAxis(player, object));
    player.sendMessage('This gate seems to be locked.');
    if (!npc) {
        return;
    }
    const men = [player, { npc, key: 'guard' }];
    if (!isInside) {
        player.sendMessage(`The nearby guard doesn't want to let you in.`);
        await dialogue(men, [guard => [Mood.angry, `Hey, move away from the gate. There's nothing interesting for you here.`]]);
        return;
    }
    if (player.inventory.amount(gameId(ROCK)) < ROCKS && !isDone(player)) {
        await dialogue(men, [
            guard => [
                Mood.angry,
                `Hey, move away from the gate. If you wanna get out you're gonna have to mine for it. You're gonna have to bring me 15 loads of rocks in one go!`,
            ],
            guard => [Mood.angry, `And then I'll let you out. You can go back to work with the other slaves then!`],
        ]);
        return;
    }
    await dialogue(men, [
        player => [Mood.neutral, `Okay, I have all your rocks here, let me out now. <col=0000ff>-- The guard unlocks the gate. --</col>`],
        guard => [Mood.neutral, `Okay, okay, come on out.`],
    ]);
    if (!isDone(player)) {
        takeExactly(player, [ROCK, ROCKS]);
    }
    await walkThroughDoubleDoor(player, object, PRISON_GATE, onDoorAxis(player, object), IRON);
    await dialogue(men, [guard => [Mood.neutral, `Okay, you've got all the rocks, you can go now, but keep your nose clean in future.`]]);
};
export const searchesPrison = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage(`You search the gates... yep, they're locked.`);
    player.sendMessage(`A nearby guard looks you over. He doesn't seem too impressed.`);
    await box(player, `It looks as if this is where very difficult prisoners are sent as a punishment.`);
};

// --- Ana's key ---

/** UNVERIFIED (MF-201 m): every line of this gate, which are Lost City's alone. A film of somebody with Ana's key would settle them. */
export const opensGoodMine = async ({ player, object }: AtGate): Promise<void> => {
    if (!carries(player, IRON_KEY) && player.position.y <= object.y) {
        player.sendMessage('This gate looks like it needs a key to open it.');
        return;
    }
    player.sendMessage('You push the gates open and walk through.');
    await walkThroughDoubleDoor(player, object, GOOD_MINE, onDoorAxis(player, object), 'rs:sound/grate_open');
};
export const searchesGoodMine = ({ player }: ObjectInteractionAction): Promise<void> =>
    box(
        player,
        `These wrought iron gates look like they're designed to keep people out. It looks like you'll need a key to get past these.`,
    );
