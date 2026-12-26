import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import type { WorldInstance } from '@engine/world/instances';
import { Position } from '@engine/world/position';

/**
 * The Party Room Knights, "who will dance for your delight. Their singing isn't a delight though!" (Party Pete): Lost City 377's
 * partyroom.rs2.
 */
export const KNIGHT = 'rs:knight:660';
export const PETE = 'rs:party_pete';
const FIRST = new Position(2735, 3468, 0);
const HOW_MANY = 6;
/** The third of them sings. */
const SINGER = 2;
const STAY_AT_MOST = 100;

/**
 * Each line, and after how many ticks.
 *
 * UNVERIFIED (PTY-2): the ticks. The script counts 6, 5 and 3, which its authors' notes and its engine make 5, 4 and 2. A film of the whole song would settle
 * them.
 */
const SONG: [after: number, line: string][] = [
    [5, "We're Knights of the Party Room"],
    [4, 'We dance round and round like a loon'],
    [4, 'Quite often we like to sing'],
    [4, 'Unfortunately we make a din'],
    [4, "We're Knights of the Party Room"],
    [4, 'Do you like our helmet plumes?'],
    [4, "Everyone's happy now we can move"],
    [4, 'Like a party animal in the groove'],
];
const PETES_TURN = 2;
const THEN_GONE = 2;

const inRoom = (instance: WorldInstance, key: string): Npc[] =>
    activeWorld.findNpcsByKey(key, instance.instanceId).filter(npc => npc.exists);
export const knightsDance = (instance: WorldInstance): boolean => inRoom(instance, KNIGHT).length > 0;

export const nightlyDance = async (instance: WorldInstance): Promise<void> => {
    const knights = await Promise.all(
        Array.from({ length: HOW_MANY }, (_, i) =>
            activeWorld.spawnNpc(KNIGHT, new Position(FIRST.x + i, FIRST.y, FIRST.level), 'SOUTH', 0, instance, { respawn: false }),
        ),
    );
    const go = (): void => knights.filter(knight => knight.exists).forEach(knight => knight.despawn());
    // Whatever becomes of the song
    void activeWorld.ticks(STAY_AT_MOST).then(go);
    for (const [after, line] of SONG) {
        await activeWorld.ticks(after);
        knights[SINGER].say(line);
    }
    await activeWorld.ticks(PETES_TURN);
    inRoom(instance, PETE)[0]?.say('The party room is a silly place!');
    await activeWorld.ticks(THEN_GONE);
    go();
};
