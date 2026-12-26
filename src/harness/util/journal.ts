import { incomingPackets } from '@engine/net/inbound-packet-handler';
import type { Player } from '@engine/world/actor/player/player';
import { Skill, type SkillName } from '@engine/world/actor/skills';
import { turnClock } from '@engine/world/actor/tick-queue';

/** Something a player did or was sent, and the tick it was played in. */
export interface Entry {
    tick: number;
    what: 'click' | 'step' | 'line' | 'gesture' | 'picture' | 'graphic' | 'sound' | 'jingle' | 'opens' | 'shuts' | 'experience' | 'hurt';
    /** The packet's opcode, the tile, the line, the number of what is played, the interface, the skill, or whether they are in the picture. */
    detail: number | string;
}

/** What a client sends without anybody having clicked: idling, the camera, its window, a map that has loaded. */
const NOT_CLICKS = [234, 160, 216, 13, 58, 121, 178];

/**
 * Writes down, in order, what happens to a player from now on, each with the tick it is played in: a click that comes between two ticks,
 * and what it does at once, belong to the coming one. For rules of the kind "in the tick of the last step". `journal.splice(0)` begins a
 * new page.
 */
export const keepJournal = (player: Player): Entry[] => {
    const journal: Entry[] = [];
    const note = (what: Entry['what'], detail: Entry['detail']): void => {
        journal.push({ tick: player.tickQueue.currentTick + (turnClock.inProgress ? 0 : 1), what, detail });
    };
    /** Has a method of something that is the player's own say what it is called with, before it does what it does. */
    const hear = <T extends object, K extends keyof T>(on: T, name: K, says: (...args: any[]) => void): void => {
        const method = (on[name] as (...args: any[]) => unknown).bind(on);
        on[name] = ((...args: any[]) => {
            says(...args);
            return method(...args);
        }) as T[K];
    };

    hear(player, 'sendMessage', (lines: string | string[]) => [lines].flat().forEach(line => note('line', line)));
    hear(player, 'playAnimation', (animation: number | { id: number } | null) => {
        // Null goes on to stopAnimation
        if (animation !== null) {
            note('gesture', typeof animation === 'object' ? animation.id : animation);
        }
    });
    hear(player, 'stopAnimation', () => note('gesture', -1));
    hear(player, 'setUnseen', (unseen: boolean) => note('picture', unseen ? 'out' : 'in'));
    hear(player, 'playGraphics', (graphic: number | { id: number }) => note('graphic', typeof graphic === 'object' ? graphic.id : graphic));
    hear(player.updateFlags, 'addDamage', (damage: number) => note('hurt', damage));
    hear(player.outgoingPackets, 'playSound', (sound: number) => note('sound', sound));
    hear(player.outgoingPackets, 'playQuickSong', (jingle: number) => note('jingle', jingle));
    hear(player.interfaceState, 'openWidget', (widget: number) => note('opens', widget));
    // Some of what gives it names the skill, and some its number
    hear(player.skills, 'addExp', (skill: number | SkillName) => note('experience', Skill[player.skills.getSkillId(skill)].toLowerCase()));
    player.interfaceState.closed.subscribe(({ widget: { widgetId } }) => note('shuts', widgetId));
    player.walkingQueue.movementEvent$.subscribe(({ x, y }) => note('step', `${x},${y}`));
    for (const packet of incomingPackets.values()) {
        if (!NOT_CLICKS.includes(packet.opcode)) {
            hear(packet, 'handler', (from: Player) => {
                if (from === player) {
                    note('click', packet.opcode);
                }
            });
        }
    }
    return journal;
};

/** The tick of the last entry of its kind before another, or in all: of the player's last step, say. */
export const lastOf = (journal: Entry[], what: Entry['what'], until: number = Number.POSITIVE_INFINITY): number | undefined =>
    journal.filter(entry => entry.what === what && entry.tick <= until).at(-1)?.tick;

/** The ticks of whatever matches: a line by a part of it, all else by its number. */
export const ticksOf = (journal: Entry[], what: Entry['what'], detail?: number | string): number[] =>
    journal
        .filter(
            entry =>
                entry.what === what &&
                (detail === undefined || (typeof detail === 'string' ? String(entry.detail).includes(detail) : entry.detail === detail)),
        )
        .map(({ tick }) => tick);
