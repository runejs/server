import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { WorldInstance } from '@engine/world/instances';
import type { Position } from '@engine/world/position';
import { freeTileAround } from '@plugins/combat/core/squares';
import { type Flight, fliesTo } from '@plugins/random-events/core/tools';
import type { LandscapeObject } from '@runejs/filestore';
import { pick, waits } from '../../by-itself';
import { CASTS, FLAMES } from './magic';

/**
 * Malignius Mortifer raises the dead, or tries to: 58 casts in five OSRS recordings (364, 465 to 468), every one of them 101 ticks after the
 * last. A flame flies to a tile two or three from him, and three ticks later one of four stands there and cries, or a fungus does, over
 * which he does. The dead follow him, fall 21 ticks after they came, and are gone in smoke.
 */
const CRIES = ['Da mihi potentiam!', 'Veni, cohortes malefici!'];
/** firestrike_casting on him, firestrike_travel to the tile */
const FIRE = { id: 99, delay: 0, height: 92 };
const FLYING_FIRE = 100;
const FLIGHT: Flight = { from: 35, to: 1, delay: 50, length: 6, step: 10, slope: 0, offset: 0 };
const LANDS = { least: 2, most: 3, after: 3 };

interface Dead {
    npc: string;
    cries: string;
    sound: string;
    /** Its movement as it falls. */
    falls: number;
}
/**
 * UNVERIFIED (MT-86): how the dead fall. OSRS's have looks of their own since 22 January 2007, and movements that go with them; these are
 * the deaths of the older bodies (zombie_death, skeleton_death, ghost_death, and human_death for the mage, who stands and walks as a
 * human does). A film of 2005 or 2006 of him would settle it.
 */
const DEAD: Dead[] = [
    { npc: 'rs:zombie:2714', cries: 'DUUUHHH', sound: 'rs:sound/elemental_summon_zombie', falls: 302 },
    { npc: 'rs:skeleton:2715', cries: 'Krrrrsssss', sound: 'rs:sound/elemental_summon_skeleton', falls: 263 },
    { npc: 'rs:ghost:2716', cries: 'OooOOOooooOOOOooo', sound: 'rs:sound/elemental_summon_ghost', falls: 126 },
    { npc: 'rs:skeleton_mage:2717', cries: 'Krrrrsssss', sound: 'rs:sound/elemental_summon_skeletonmage', falls: 836 },
];
const STANDS_FOR = 3;
const FALLS_AFTER = 21;
const LIES_FOR = 3;
/** smokepuff_large */
const SMOKE = 188;

/** summoned_nastyfungus */
const FUNGUS = 9530;
const FUNGUS_STANDS_FOR = 24;
const CURSES = ['Blast - fungi again!', 'Curses - more fungi!'];

/**
 * UNVERIFIED (MT-86): that each of the four, and each of his two curses over a fungus, comes one time in six. Recorded are 10 zombies, 8
 * skeletons, 11 ghosts, 6 mages, and 15 and 8 fungi.
 */
const OUTCOMES: (Dead | string)[] = [...DEAD, ...CURSES];

const EVERY = 101;
const LOOKS_UP_BEFORE = 2;
/** What he does besides takes no time of the wait. */
export const RAISES_AFTER = [EVERY - LOOKS_UP_BEFORE, EVERY - LOOKS_UP_BEFORE] as const;

const HEARD_WITHIN = 5;
const heardAt = (instance: WorldInstance, at: Position, sound: string): void =>
    activeWorld.playLocationSound(at, instance.instanceId, sound, 1, HEARD_WITHIN, HEARD_WITHIN);

const rises = async (malignius: Npc, at: Position, { npc: key, cries, sound, falls }: Dead): Promise<void> => {
    const { instance } = malignius;
    const dead = await activeWorld.spawnNpc(key, at, 'SOUTH', 0, instance, { respawn: false });
    dead.say(cries);
    heardAt(instance, at, sound);
    // It is raised in the middle of a tick, and its own first turn, from which it counts, is in the next
    await waits(dead, STANDS_FOR - 1);
    dead.follow(malignius);
    await waits(dead, FALLS_AFTER - STANDS_FOR);
    dead.playAnimation(falls);
    await waits(dead, LIES_FOR);
    const lay = dead.position.copy();
    dead.despawn();
    await activeWorld.ticks(1);
    instance.playGraphic(lay, SMOKE);
    heardAt(instance, lay, 'rs:sound/smokepuff');
};

const grows = async (malignius: Npc, at: Position, curse: string): Promise<void> => {
    const { instance } = malignius;
    const { x, y, level } = at;
    const fungus = { objectId: FUNGUS, x, y, level, type: 10, orientation: 1 } as LandscapeObject;
    malignius.say(curse);
    instance.spawnGameObject(fungus);
    heardAt(instance, at, 'rs:sound/pick');
    await activeWorld.ticks(FUNGUS_STANDS_FOR);
    instance.despawnGameObject(fungus);
};

const comesOfIt = async (malignius: Npc, at: Position): Promise<void> => {
    await waits(malignius, LANDS.after);
    malignius.instance.playGraphic(at, FLAMES);
    const outcome = pick(OUTCOMES);
    await (typeof outcome === 'string' ? grows(malignius, at, outcome) : rises(malignius, at, outcome));
};

/** He leaves whoever talks to him, cries out and casts. */
export const raisesTheDead = async (malignius: Npc): Promise<void> => {
    malignius.face(null);
    await waits(malignius, LOOKS_UP_BEFORE);
    const at = freeTileAround(malignius, malignius.position, LANDS.least, LANDS.most);
    if (!at) {
        return;
    }
    malignius.playAnimation(CASTS.movement);
    malignius.playGraphics(FIRE);
    malignius.say(pick(CRIES));
    heardAt(malignius.instance, malignius.position, CASTS.sound);
    fliesTo(malignius, at, FLYING_FIRE, FLIGHT);
    // His next cast is counted from this one. Gone from the world, he or what he raised: nothing more comes of it
    comesOfIt(malignius, at).catch(() => undefined);
};
