import { readFileSync } from 'fs';
import { join } from 'path';
import { findItem, findNpc } from '@engine/config/config-handler';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { Emote, emoteAnimation } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { Mood, type MoodName } from '@plugins/quests/mesanim';
import type { Interfaces, PlayerChannel, WidgetView } from '../player';
import { Scene } from '../scene';
import type { Lockstep } from '../time';
import { expectServerError } from './server-errors';

type Stage = number | 'complete';

/** What one of a quest's people says first at some of its stages: one of `says`, each up to its first menu. */
interface Talk {
    stages: Stage[];
    /** Item keys, each once or `key*amount`. */
    carried?: string[];
    worn?: string[];
    /** What the quest holds of the player besides the stage, where somebody's words go by that too. */
    state?: Record<string, unknown>;
    /** `npc: `, `player: ` and `box: ` lines, `over: ` for one shouted, `chat: ` for a message, `MENU a | b` for choices. */
    says: string[][];
    /**
     * The faces that recordings prove, by the line they are made at: a mood, or `none` for a head that keeps still. Only those: a line without
     * one here has no proof of its face. Filled by wt/quests-tools/faces-proven.py.
     */
    faces?: Record<string, MoodName | 'none'>;
}

/** A box that was read, and what the client was told its head should do. */
interface HeardBox {
    line: string;
    animation: number | undefined;
}

interface QuestTalks {
    quest: string;
    /** Quests that have to be done before this one's people talk of it. */
    done?: string[];
    /** `stand`, where somebody talks in one place alone: the player's tile, and theirs. */
    people: { npc: string; stand?: { player: Tile; person: Tile }; talks: Talk[] }[];
}

interface Tile {
    x: number;
    y: number;
}

const PLAYER: Tile = { x: 3222, y: 3217 };
const PERSON: Tile = { x: 3222, y: 3219 };
const CONTINUE = 'Click here to continue';
const PLAYER_BOXES = [64, 65, 66, 67];
const NPC_BOXES = [241, 242, 243, 244];
const MENUS = [228, 230, 232, 234, 235];
/** Ticks without anything new after which a talk counts as over. */
const SILENCE = 12;
const LONGEST_TALK = 250;
/** Ticks without a box before the next talk is begun. */
const SETTLED = 3;

const read = (quest: string): QuestTalks => JSON.parse(readFileSync(join(__dirname, '../fixtures/quest-talks', `${quest}.json`), 'utf8'));

/** However the client wrapped and coloured it. */
const plain = (text: string): string =>
    text
        .replace(/<[^>]*>|@\w{3}@/g, '')
        .replace(/\s+/g, ' ')
        .trim();

const speakerOf = (line: string): string => line.slice(0, line.indexOf(' '));
const wordsOf = (line: string): string => line.slice(line.indexOf(' ') + 1);
/** Whether a head's movement is this mood's, over however many lines the client's font has made of the words. */
const isFace = (face: MoodName | 'none', animation: number | undefined): boolean =>
    [1, 2, 3, 4].some(lines => emoteAnimation(face === 'none' ? Emote.NONE : Mood[face], lines) === animation);

/** The boxes that were said with another face than a recording has: a long line is spread over several, each with the same one. */
const wrongFaces = (heard: HeardBox[], faces: NonNullable<Talk['faces']>): string[] =>
    heard.flatMap(({ line, animation }) => {
        const faced = Object.entries(faces);
        const [, face] =
            faced.find(([said]) => said === line) ??
            faced.find(([said]) => speakerOf(said) === speakerOf(line) && wordsOf(said).includes(wordsOf(line))) ??
            [];
        return face && !isFace(face, animation) ? [`${line} [${animation}, and not ${face}]`] : [];
    });

const besideTheBoxes = (line: string): boolean => line.startsWith('over: ') || line.startsWith('chat: ');

/**
 * One speaker's boxes in a row as one line, since a long line is spread over as many as it takes. A box that says the same
 * as the one before it is left out: on the screen the two cannot be told apart.
 */
const joined = (lines: string[]): string[] =>
    lines
        .filter((line, at) => line !== lines[at - 1])
        .reduce<string[]>((sofar, line) => {
            const last = sofar[sofar.length - 1];
            if (last !== undefined && speakerOf(last) === speakerOf(line) && speakerOf(line) !== 'MENU') {
                return [...sofar.slice(0, -1), `${last} ${wordsOf(line)}`];
            }
            return [...sofar, line];
        }, []);

const sameBoxes = (heard: string[], wanted: string[]): boolean =>
    JSON.stringify(joined(heard)) === JSON.stringify(joined(wanted.filter(line => !besideTheBoxes(line))));

/** What the box now up says, as the talks are written down; null while there is none. */
const boxOf = ({ interfaces, widgets }: Interfaces): { line: string; lines: WidgetView[] } | null => {
    const lines = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])]
        .filter(widget => widget.visible && widget.text)
        .sort((one, other) => one.y - other.y || one.x - other.x);
    if (lines.length === 0) {
        return null;
    }
    const id = interfaces.dialogue ?? interfaces.chatbox ?? -1;
    const texts = lines.map(line => plain(line.text!)).filter(text => text !== CONTINUE);
    if (MENUS.includes(id)) {
        // Without its title
        return { line: `MENU ${texts.slice(1).join(' | ')}`, lines };
    }
    if (PLAYER_BOXES.includes(id) || NPC_BOXES.includes(id)) {
        // Without the speaker's name
        return { line: `${PLAYER_BOXES.includes(id) ? 'player' : 'npc'}: ${texts.slice(1).join(' ')}`, lines };
    }
    return { line: `box: ${texts.join(' ')}`, lines };
};

/**
 * Plays the talks written down in fixtures/quest-talks for these quests: a player at the stage, with the items, clicks
 * "Talk-to" on the person and reads on up to the first menu. What the client shows is held against what is written: who
 * speaks, the words, and the choices in their order.
 * `errors` are those the server writes because its people do not stand at home here.
 */
export const describePlayedTalks = (seed: number, quests: string[], ...errors: RegExp[]): void => {
    describe(`what the people of ${quests.join(', ')} say at each stage`, () => {
        let scene: Scene;
        let player: PlayerChannel;
        let time: Lockstep;
        /** What the head of the box last opened was told to do. */
        let headMoves: number | undefined;

        const server = () => scene.world.findPlayer(scene.username)!;

        beforeAll(async () => {
            scene = await Scene.create({ seed });
            expectServerError(...errors);
            scene.removeNpcsInView(PLAYER);
            // Above level 52: the jail guards set upon whoever has no more than twice their level, before a word is said
            scene.placePlayer({ at: PLAYER, skills: { attack: 60, strength: 60, defence: 60, hitpoints: 60 } });
            ({ player, time } = await scene.begin());
            const packets = server().outgoingPackets;
            const { playWidgetAnimation } = packets;
            packets.playWidgetAnimation = (widgetId, childId, animation) => {
                headMoves = animation;
                playWidgetAnimation.call(packets, widgetId, childId, animation);
            };
        }, 240_000);

        afterAll(async () => {
            await scene.destroy();
        });

        const setQuest = (quest: string, stage: Stage) => {
            if (stage === 'complete') {
                // As a save holds it: no scroll and no rewards
                Object.assign(server().getQuest(quest), { progress: 'complete', complete: true });
            } else {
                server().setQuestProgress(quest, stage);
            }
        };

        const setKit = ({ carried = [], worn = [] }: Talk) => {
            const { inventory, equipment, bank } = server();
            for (const container of [inventory, equipment, bank]) {
                container.clear();
            }
            for (const each of carried) {
                const [key, amount = '1'] = each.split('*');
                if (findItem(key)!.stackable) {
                    inventory.add({ itemId: gameId(key), amount: Number(amount) });
                } else {
                    for (let count = 0; count < Number(amount); count++) {
                        inventory.add({ itemId: gameId(key), amount: 1 });
                    }
                }
            }
            for (const key of worn) {
                equipment.set(equipmentIndex(findItem(key)!.equipmentData!.equipmentSlot), { itemId: gameId(key), amount: 1 });
            }
        };

        /** Reads on until one of the wordings has been heard whole, or nothing more comes. */
        const hear = async (wordings: string[][]): Promise<{ boxes: string[]; beside: string[]; heads: HeardBox[] }> => {
            const boxes: string[] = [];
            const heads: HeardBox[] = [];
            const beside: string[] = [];
            const whole = () =>
                wordings.some(wanted => sameBoxes(boxes, wanted) && wanted.filter(besideTheBoxes).every(line => beside.includes(line)));
            let up: string | null = null;
            /** Ticks the box has been up; below nought just after a click, whose answer takes a tick. */
            let shown = 0;
            for (let tick = 0, quiet = 0; tick < LONGEST_TALK && quiet < SILENCE; tick++) {
                const { observations } = await time.advance(1);
                for (const { type, message, text } of observations) {
                    if (type === 'message.ReceiveChatboxMessage') {
                        beside.push(`chat: ${plain(String(message))}`);
                    } else if (type === 'npc.chat') {
                        beside.push(`over: ${plain(String(text))}`);
                    }
                }
                const box = boxOf(await player.interfaces());
                quiet = box ? 0 : quiet + 1;
                if (box && box.line !== up) {
                    up = box.line;
                    shown = 0;
                    boxes.push(box.line);
                    heads.push({ line: box.line, animation: headMoves });
                    continue;
                }
                up = box?.line ?? null;
                shown++;
                if (whole() || box?.line.startsWith('MENU ')) {
                    break;
                }
                // Clicked only once the client has drawn it: a tick on
                const next = shown > 0 && box?.lines.find(line => line.text === CONTINUE);
                if (next) {
                    await player.click(next.ref);
                    shown = -1;
                }
            }
            return { boxes, beside, heads };
        };

        /** Shuts what the talk before has left behind: a level gained by its reward is told of only after it. */
        const settle = async () => {
            for (let quiet = 0; quiet < SETTLED; ) {
                server().interfaceState.closeAllSlots();
                await time.advance(1);
                quiet = boxOf(await player.interfaces()) ? 0 : quiet + 1;
            }
        };

        const talkTo = async (person: string, stand: { player: Tile; person: Tile }, talk: Talk, says: string[][]) => {
            await settle();
            server().teleport(new Position(stand.player.x, stand.player.y, 0));
            server().skills.setHitpoints(server().skills.hitpoints.levelForExp);
            setKit(talk);
            // Someone new each time: some of them fight, walk off or vanish
            const npc = await scene.world.spawnNpc(person, new Position(stand.person.x, stand.person.y, 0), 'SOUTH', 0, null, {
                respawn: false,
            });
            try {
                await time.advance(2);
                const seen = (await player.look(6)).entities.find(
                    each => each.type === 'npc' && each.at.x === npc.position.x && each.at.y === npc.position.y,
                );
                if (!seen) {
                    throw new Error(`${person} is not to be seen at ${stand.person.x}, ${stand.person.y}`);
                }
                await player.click(seen.ref, 'Talk-to');
                return await hear(says);
            } finally {
                server().interfaceState.closeAllSlots();
                if (npc.exists) {
                    scene.world.deregisterNpc(npc);
                }
            }
        };

        const cases = quests
            .map(read)
            .flatMap(({ quest, done = [], people }) =>
                people.map(({ npc, stand = { player: PLAYER, person: PERSON }, talks }) => ({ quest, done, person: npc, stand, talks })),
            );

        it.each(cases)(
            '$quest: $person',
            async ({ quest, done, person, stand, talks }) => {
                expect(findNpc(person)).toBeTruthy();
                const wrong: { at: string; heard: string[]; wanted: string[][]; faces: string[] }[] = [];
                for (const talk of talks) {
                    const says = talk.says.map(lines => lines.map(line => line.split('{player}').join(server().displayName)));
                    for (const stage of talk.stages) {
                        server().quests = [];
                        done.forEach(each => setQuest(each, 'complete'));
                        setQuest(quest, stage);
                        if (talk.state) {
                            Object.assign(server().getQuest(quest).metadata, talk.state);
                            server().sendQuestVarps(quest);
                        }
                        const { boxes, beside, heads } = await talkTo(person, stand, talk, says);
                        const right = says.some(
                            wanted => sameBoxes(boxes, wanted) && wanted.filter(besideTheBoxes).every(line => beside.includes(line)),
                        );
                        const faces = Object.fromEntries(
                            Object.entries(talk.faces ?? {}).map(([line, face]) => [
                                line.split('{player}').join(server().displayName),
                                face,
                            ]),
                        );
                        const faulty = wrongFaces(heads, faces);
                        if (!right || faulty.length) {
                            const kit = [
                                ...(talk.carried ?? []),
                                ...(talk.worn ?? []),
                                ...(talk.state ? [JSON.stringify(talk.state)] : []),
                            ].join(', ');
                            wrong.push({
                                at: `stage ${stage}${kit && ` with ${kit}`}`,
                                heard: [...joined(boxes), ...beside],
                                wanted: right ? [] : says,
                                faces: faulty,
                            });
                        }
                    }
                }
                expect(wrong).toEqual([]);
            },
            900_000,
        );
    });
};
