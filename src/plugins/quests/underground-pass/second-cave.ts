import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import type { ObjectInteractionAction, objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { scriptedStance } from '@engine/world/actor/player/sync/stance';
import { Position } from '@engine/world/position';
import { standsFor } from '@engine/world/script-length';
import { takeOne } from '@plugins/items/take-one';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { showStage } from '@plugins/objects/staged-object';
import { Mood } from '@plugins/quests/mesanim';
import { walksBy } from '@plugins/quests/shadow-of-the-storm/steps';
import { waitsThere } from '@plugins/quests/waits-there';
import { Glide, LOG_BALANCE, hurt, keepsFooting, onObstacle, pDelay, walkOverTo } from '@plugins/skills/agility/obstacles';
import { squeezePipe, walkUpTo } from '@plugins/skills/agility/shortcut-moves';
import { comesTo } from './held';
import { Item, OFFERINGS, Stage, carries, gives, goesFrom, hasOfferedAll, offers, stageOf } from './stages';

/** From the slaves' cages to the great doors: quest_upass.rs2, upass_obstacles.rs2. */

const LOCK = 'rs:sound/lockeddoor';
const CAGE_LEAF = 3269;
const PICK_XP = 3;
/** UNVERIFIED (CB-122): one time in two, whatever one's level: Lost City's "some arbitrary rng". */
const picksIt = (): boolean => randomBetween(0, 99) >= 50;
const slamsShut = (player: Player): void => {
    player.sendMessage('The cage slams shut behind you.');
    player.playSound('rs:sound/grate_close', 1, 50);
};

export const picksCage = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage('You attempt to pick the lock...');
    if (!picksIt()) {
        player.sendMessage('You fail to pick the lock.');
        return;
    }
    player.playSound(LOCK);
    player.sendMessage('You manage to pick the lock.');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    player.skills.addExp('thieving', PICK_XP);
    player.sendMessage('You walk through.');
    await walkThroughDoor(player, object, CAGE_LEAF, onDoorAxis(player, object));
    slamsShut(player);
};
/** The two that lead by the swamp round the bridges. Lost City saw on a film that they open at once. */
const SHORTCUT_LEVEL = 50;
export const picksShortcut = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (player.skills.getLevel('thieving') < SHORTCUT_LEVEL) {
        player.sendMessage(`You need a Thieving level of ${SHORTCUT_LEVEL} to pick this lock.`);
        return;
    }
    player.sendMessage('You attempt to pick the lock...');
    if (!picksIt()) {
        player.sendMessage('You fail to pick the lock.');
        return;
    }
    player.playSound(LOCK);
    player.sendMessage('You manage to pick the lock.');
    await walkThroughDoor(player, object, CAGE_LEAF, onDoorAxis(player, object));
    player.skills.addExp('thieving', PICK_XP);
    player.sendMessage('You walk through...');
    slamsShut(player);
};
export const searchesBars: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You search the bars...');
    if (await waitsThere(player, 0)) {
        player.sendMessage('...The cage has been locked.');
    }
};

/** The two together, in one tick: recorded 2,236 times of 2,236. */
const DIGS = { animation: 830, sound: 'rs:sound/digspade' } as const;
const TUNNEL = 3218;
const BEYOND_MUD = new Position(2392, 9646, 0);
const IN_THE_CAGE = new Position(2393, 9651, 0);
export const digsMud = async ({ player, object }: ItemOnObjectAction): Promise<void> => {
    player.playAnimation(DIGS.animation);
    player.playSound(DIGS.sound);
    player.sendMessage('You dig into the pile of mud...');
    player.sendMessage("...and find it's a filled in tunnel!");
    if (!(await waitsThere(player, 1))) {
        return;
    }
    void showStage(player.instance, object, TUNNEL, standsFor(3));
    player.sendMessage('You push your way through the tunnel.');
    if (await waitsThere(player, 0)) {
        player.teleport(BEYOND_MUD.copy());
    }
};
/** UNVERIFIED (CB-126): the tunnel's other end, which Lost City forgot ("cavewalltunnel_upass_tocells"): where it leads is its name, that it says nothing is ours. A film would settle it. */
export const goesBackToCells: objectInteractionActionHandler = async ({ player }) => {
    if (await waitsThere(player, 0)) {
        player.teleport(IN_THE_CAGE.copy());
    }
};

/** Along the ledge with one's face to the rock (human_ready_sidestep and its gait, and their likes to the other side). */
const LEDGE = {
    x: 2374,
    /** Where one sets foot on it from either end, and where the hands may slip. */
    south: 9638,
    north: 9643,
    slips: 9642,
    southwards: { stance: scriptedStance(755, 754, 755), on: 752, off: 758 },
    northwards: { stance: scriptedStance(757, 756, 757), on: 753, off: 759 },
};
const HOLDS = [90, 300] as const;
const FALL_HURTS = 5;
const STUMBLES = 764;
export const crossesLedge = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (player.position.x < object.x) {
        player.sendMessage("You can't do that from here.");
        return;
    }
    await onObstacle(player, async () => {
        const isGoingNorth = player.position.y < object.y;
        const { stance, on, off } = isGoingNorth ? LEDGE.northwards : LEDGE.southwards;
        const stepsTo = (y: number): Promise<void> => walkOverTo(player, new Position(LEDGE.x, y, 0));
        player.sendMessage('You put your foot on the ledge and try to edge across...');
        player.playAnimation(on);
        player.overrideStance(stance);
        for (const y of isGoingNorth ? [LEDGE.south + 1, LEDGE.slips - 1, LEDGE.slips] : [LEDGE.north, LEDGE.slips]) {
            await stepsTo(y);
        }
        if (!keepsFooting(player, ...HOLDS)) {
            player.playAnimation(STUMBLES);
            player.sendMessage('You fall in to the rat pit.');
            player.exactMove(new Position(LEDGE.x - 1, LEDGE.slips, 0), 30, Glide.SOUTH, false, 18);
            await pDelay(0);
            player.overrideStance(null);
            hurt(player, FALL_HURTS);
            await pDelay(0);
            return;
        }
        await stepsTo(isGoingNorth ? LEDGE.north : LEDGE.south);
        if (isGoingNorth) {
            await walkOverTo(player, new Position(LEDGE.x + 1, LEDGE.north + 1, 0));
        }
        player.playAnimation({ id: off, delay: 20 });
        await pDelay(0);
        player.overrideStance(null);
    });
};

/** The two of the seven that one falls off to the north. */
const FALLS_NORTH = [2399, 2406];
const ROW_OF_THOSE = 9632;
export const crossesBridge = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    onObstacle(player, async () => {
        const { x, y, level } = player.position;
        const end = new Position(object.x + (x > object.x ? -1 : 1), object.y, level);
        player.sendMessage('You start to cross the rock bridge...');
        player.playSound('rs:sound/log_balance', 2);
        player.overrideStance(LOG_BALANCE);
        await walkOverTo(player, new Position(x + Math.trunc((end.x - x) / 2), y + Math.trunc((end.y - y) / 2), level));
        if (!keepsFooting(player, ...HOLDS)) {
            const isNorth = object.y === ROW_OF_THOSE && FALLS_NORTH.includes(object.x);
            const dy = isNorth ? 1 : -1;
            const { position } = player;
            player.playAnimation({ id: STUMBLES, delay: 10 });
            player.playSound('rs:sound/stumble_loop', 5, 10);
            player.sendMessage('...and fall off it.');
            await pDelay(0);
            player.exactMove(new Position(position.x, position.y + dy, level), 45, isNorth ? Glide.NORTH : Glide.SOUTH, false, 30);
            await pDelay(0);
            player.overrideStance(null);
            player.teleport(new Position(position.x, position.y + 2 * dy, level));
            await pDelay(2);
            hurt(player, FALL_HURTS);
            return;
        }
        player.sendMessage('...and make it.');
        await walkOverTo(player, end);
        player.overrideStance(null);
    });

/**
 * The unicorn's cave is on the map twice, with the beast and without, so many tiles apart: the pipe and the tunnels lead each player into the
 * one that is so for them.
 */
const TWIN = 25;
const SQUEEZE_TICKS = 6;
const PIPE_XP = 3;
let pipeBusyUntil = 0;
export const squeezesIntoCave = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const isGoingEast = object.x < 2415;
    const dx = isGoingEast ? 1 : -1;
    if (!(await walkUpTo(player, new Position(isGoingEast ? object.x - 1 : object.x + 2, object.y, 0)))) {
        return;
    }
    const { currentTick } = activeWorld;
    if (pipeBusyUntil >= currentTick) {
        player.sendMessage('The pipe is being used');
        return;
    }
    pipeBusyUntil = currentTick + SQUEEZE_TICKS;
    const on = stageOf(player) >= Stage.killedUnicorn ? TWIN + 1 : 1;
    const { x, y } = player.position;
    await comesTo(player, new Position(x + dx * (3 + on + 3), y, 0), async () => {
        await squeezePipe(player, dx, 0, [3]);
        player.sendMessage('You crawl through the pipe.');
        player.teleport(new Position(x + dx * (3 + on), y, 0));
        await squeezePipe(player, dx, 0, [3]);
        player.skills.addExp('agility', PIPE_XP);
    });
};

export const searchesUnicornsCage: objectInteractionActionHandler = async ({ player }) => {
    player.sendMessage('You search the cage...');
    if (!(await waitsThere(player, 2))) {
        return;
    }
    if (carries(player, Item.railing)) {
        player.sendMessage('But find nothing.');
        return;
    }
    player.sendMessage('You find a loose railing lying on the floor.');
    gives(player, Item.railing);
};
export const pushesBoulder: npcInteractionActionHandler = async ({ player }) => {
    await dialogue([player], [player => [Mood.sad, `It's too heavy to move with just my hands.`]]);
};
/** While it rolls for one, nobody else can put a pole to it. */
const rolling = new WeakSet<Npc>();
/**
 * The three lines are on the film of October 2007, all in one second of it, and in RuneScape's transcript; the rolling is Lost City's.
 * UNVERIFIED (CB-125): the ticks between them, and how it comes to stand there again for the next. A film with its picture would settle it.
 */
export const leversBoulder = async ({ player, npc: boulder }: ItemOnNpcAction): Promise<void> => {
    if (stageOf(player) !== Stage.downWell || rolling.has(boulder)) {
        return;
    }
    rolling.add(boulder);
    const { x, y } = boulder.position;
    try {
        await onObstacle(player, async () => {
            player.sendMessage('You use the pole as leverage...');
            walksBy(boulder, [
                [x, y + 1],
                [x, y + 2],
            ]);
            await pDelay(0);
            player.sendMessage('...and tip the boulder onto its side...');
            await pDelay(0);
            player.sendMessage('...It tumbles down the slope...');
            await pDelay(0);
            goesFrom(player, Stage.downWell, Stage.killedUnicorn);
            player.teleport(new Position(player.position.x - TWIN, player.position.y, player.position.level));
        });
    } finally {
        boulder.teleport(new Position(x, y, boulder.position.level));
        rolling.delete(boulder);
    }
    await dialogue([player], [player => [Mood.neutral, `I heard something breaking.`]]);
};
export const searchesSmashedCage: objectInteractionActionHandler = async ({ player }) => {
    if (stageOf(player) >= Stage.inCavern) {
        player.sendMessage('You search the cage remains...');
        if (await waitsThere(player, 2)) {
            player.sendMessage('But find nothing.');
        }
        return;
    }
    player.sendMessage('The unicorn was killed by the boulder.');
    if (carries(player, Item.horn)) {
        player.sendMessage('Nothing remains.');
        return;
    }
    const heard = await dialogue([player], [player => [Mood.neutral, `All that remains is a damaged horn.`]]);
    if (heard && !carries(player, Item.horn)) {
        gives(player, Item.horn);
    }
};

const SOUTH_WALL = 3;
const TO_THE_PALADINS = new Position(2371, 9666, 0);
const TO_THE_UNICORN = new Position(2401, 9610, 0);
export const passesTunnel: objectInteractionActionHandler = ({ player, object }) => {
    if (object.orientation === SOUTH_WALL) {
        player.teleport(TO_THE_PALADINS.copy());
        return;
    }
    const { x, y } = TO_THE_UNICORN;
    player.teleport(new Position(stageOf(player) >= Stage.killedUnicorn ? x - TWIN : x, y, 0));
};

const HORN = OFFERINGS[0];
export const feedsWell = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    const offering = OFFERINGS.find(key => gameId(key) === item.itemId);
    if (!offering) {
        return;
    }
    player.sendMessage(`You throw the ${offering === HORN ? 'unicorn horn' : 'coat of arms'} into the flames...`);
    if (!(await waitsThere(player, 1)) || !takeOne(player, offering)) {
        return;
    }
    offers(player, offering);
    player.sendMessage('You hear a howl in the distance.');
    if (hasOfferedAll(player)) {
        player.playSound(LOCK);
        player.sendMessage('You hear a click from nearby...');
        player.sendMessage('It sounded like it came from the skull above the door');
    }
};

/** Where the great doors lead, as recorded (OSRS 2968) and in Lost City; the scrape is the recording's, which has a box beside it that is of 2019 or later. */
const IN_THE_CAVERN = new Position(2173, 4725, 1);
const BEFORE_THE_DOORS = new Position(2370, 9719, 0);
const SCRAPES = 'rs:sound/scrape';
export const opensGreatDoors: objectInteractionActionHandler = ({ player, object }) => {
    const isInside = object.y < 6400;
    if (!isInside && !hasOfferedAll(player)) {
        player.sendMessage('The door is locked.');
        return;
    }
    player.teleport((isInside ? BEFORE_THE_DOORS : IN_THE_CAVERN).copy());
    player.playSound(SCRAPES);
    if (!isInside) {
        goesFrom(player, Stage.killedUnicorn, Stage.inCavern);
    }
};
