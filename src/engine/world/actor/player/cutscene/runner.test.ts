import { MinimapState } from '@engine/net/outbound-packet-handler';
import { PlayerLock } from '@engine/world/actor/player/lock';
import type { Player } from '@engine/world/actor/player/player';
import { DamageType } from '@engine/world/actor/update-flags';
import { Position } from '@engine/world/position';
import { isPerforming, playCutscene, playCutscenes } from './runner';
import { Cutscene } from './schema';

/** The world's clock, moved by the tests: each `ticks` waits for so many a `tick()`. */
const mockWaiting: { ticks: number; resolve: () => void }[] = [];
const mockSpawnNpc = jest.fn();
jest.mock('@engine/world', () => ({
    activeWorld: {
        ticks: (ticks: number) => new Promise<void>(resolve => mockWaiting.push({ ticks, resolve })),
        spawnNpc: (...args: unknown[]) => mockSpawnNpc(...args),
    },
}));

/** The line in the chatbox, until the tests click it away. */
let mockRead: ((shown: boolean) => void) | null = null;
jest.mock('@engine/world/actor/dialogue', () => ({
    ...jest.requireActual('@engine/world/actor/dialogue'),
    dialogue: () => new Promise<boolean>(resolve => (mockRead = resolve)),
}));

const tick = async (count = 1): Promise<void> => {
    for (let i = 0; i < count; i++) {
        for (const waiting of mockWaiting.splice(0)) {
            waiting.ticks--;
            if (waiting.ticks <= 0) {
                waiting.resolve();
            } else {
                mockWaiting.push(waiting);
            }
        }
        // All that follows from the tick runs before the next
        await new Promise(resolve => setImmediate(resolve));
    }
};

const AT = { x: 3200, y: 3200, level: 0 };

const threeTicks = (id: string): Cutscene =>
    Cutscene.parse({
        id,
        stage: 'shared',
        player: { at: AT },
        fade: false,
        steps: [
            { at: 0, minimap: 'black' },
            { at: 0, sound: { id: 1 } },
        ],
        length: 3,
        end: 'stay',
    });

/** The pane of solid black, and the fade's animations to it and back from it (fade.ts). */
const BLACK = 317;
const TO_BLACK = 1377;
const FROM_BLACK = 1378;

/** The cover over the game view as InterfaceState keeps it, noting each one sent: a fade by its animation, and null as it is taken off. */
const viewCover = (covers: (number | null)[]) => {
    let cover: { widgetId: number } | null = null;
    return {
        coverScreen: (widgetId: number, fill?: () => void) => {
            if (fill) {
                fill();
            } else if (cover?.widgetId !== widgetId) {
                covers.push(widgetId);
            }
            cover = { widgetId };
            return cover;
        },
        isCoveredBy: (other: unknown) => cover === other,
        uncoverScreen: () => {
            if (cover) {
                covers.push(null);
            }
            cover = null;
        },
    };
};

const watcher = () => {
    const setMinimapState = jest.fn();
    const playSound = jest.fn();
    const covers: (number | null)[] = [];
    const player = {
        username: 'watcher',
        lock: new PlayerLock(),
        position: new Position(AT.x, AT.y, AT.level),
        arena: null,
        personalInstance: { name: 'personal' },
        instance: { name: 'world' },
        interaction: { cancel: jest.fn() },
        walkingQueue: { clear: jest.fn(), speed: null },
        interfaceState: {
            closeAllSlots: jest.fn(),
            chatboxWidget: null,
            ...viewCover(covers),
        },
        outgoingPackets: {
            setMinimapState,
            setItemOnWidget: jest.fn(),
            playWidgetAnimation: (_widget: number, _child: number, animation: number) => covers.push(animation),
        },
        camera: { reset: jest.fn() },
        playSound,
        jumpTo: jest.fn(),
        stopAnimation: jest.fn(),
        clearFaceActor: jest.fn(),
    };
    return { player: player as unknown as Player, setMinimapState, playSound, covers };
};

describe('playing cutscenes', () => {
    beforeEach(() => mockWaiting.splice(0));

    it('refuses a second one while the first plays, which goes on to its end', async () => {
        const { player, playSound } = watcher();
        const first = playCutscene(player, threeTicks('first'));
        await tick();
        await expect(playCutscene(player, threeTicks('second'))).rejects.toThrow('watcher is already watching a cutscene.');
        await expect(playCutscenes(player, [{ cutscene: threeTicks('third') }])).rejects.toThrow('already watching');
        await tick(4);
        await expect(first).resolves.toBe('finished');
        expect(playSound).toHaveBeenCalledTimes(1);
        expect(player.lock.has('cutscene')).toBe(false);
    });

    it('puts the player back only when what waits at its end is done', async () => {
        const { player, setMinimapState } = watcher();
        let close = (): void => undefined;
        const atEnd = jest.fn(() => new Promise<void>(resolve => (close = resolve)));
        const played = playCutscene(player, threeTicks('waiting'), { atEnd });
        await tick(1);
        expect(atEnd).not.toHaveBeenCalled();
        await tick(6);
        expect(atEnd).toHaveBeenCalledTimes(1);
        expect(player.lock.has('cutscene')).toBe(true);
        expect(setMinimapState.mock.calls).toEqual([[MinimapState.BLACK]]);
        close();
        await expect(played).resolves.toBe('finished');
        expect(setMinimapState.mock.calls).toEqual([[MinimapState.BLACK], [MinimapState.NORMAL]]);
        expect(player.lock.has('cutscene')).toBe(false);
    });

    it('plays a row to its end, its parts not refusing one another, the minimap black throughout', async () => {
        const { player, playSound, setMinimapState } = watcher();
        const row = playCutscenes(player, [{ cutscene: threeTicks('first') }, { cutscene: threeTicks('second') }]);
        await tick(4);
        expect(player.lock.has('cutscene')).toBe(true);
        await expect(playCutscene(player, threeTicks('another'))).rejects.toThrow('already watching');
        await tick(4);
        await expect(row).resolves.toBe('finished');
        expect(playSound).toHaveBeenCalledTimes(2);
        expect(setMinimapState.mock.calls).toEqual([[MinimapState.BLACK], [MinimapState.BLACK], [MinimapState.NORMAL]]);
        expect(player.lock.has('cutscene')).toBe(false);
    });

    it('says when the player is put back, before it is over, and only when it was not cut short', async () => {
        const { player } = watcher();
        const seen: string[] = [];
        const played = playCutscene(player, threeTicks('told'), { onPutBack: () => seen.push(`held ${player.lock.has('cutscene')}`) }).then(
            outcome => seen.push(outcome),
        );
        await tick(5);
        await played;
        expect(seen).toEqual(['held true', 'finished']);
    });

    describe('that stays dark once the player is back', () => {
        const dark = (darkWhenBack?: number): Cutscene => Cutscene.parse({ ...threeTicks('back'), fade: true, darkWhenBack });
        /** Plays it until the follow-up is told, or for so many ticks: what was told, and when. */
        const playUntilTold = async (cutscene: Cutscene, ticks: number) => {
            const { player, covers, setMinimapState } = watcher();
            const told = jest.fn(() => [covers[covers.length - 1], setMinimapState.mock.calls.length]);
            const played = playCutscene(player, cutscene, { onPutBack: told });
            let passed = 0;
            for (; passed < ticks && !told.mock.calls.length; passed++) {
                await tick();
            }
            return { player, covers, told, played, passed };
        };

        it('has the light, the minimap and what follows wait for so many ticks', async () => {
            const atOnce = await playUntilTold(dark(), 30);
            const later = await playUntilTold(dark(2), 30);
            expect(later.passed - atOnce.passed).toBe(2);
            // Still black, and the minimap back, as it is told; the light begins with it
            expect(later.told.mock.results[0].value).toEqual([BLACK, 2]);
            expect(later.covers[later.covers.length - 1]).toBe(FROM_BLACK);
            await tick(4);
            await expect(later.played).resolves.toBe('finished');
            expect(later.told).toHaveBeenCalledTimes(1);
        });

        it('owes what follows to a player who logs out meanwhile', async () => {
            const { passed } = await playUntilTold(dark(), 30);
            const { player, told, played } = await playUntilTold(dark(2), passed);
            expect(told).not.toHaveBeenCalled();
            player.lock.breakAll('logout');
            expect(told).toHaveBeenCalledTimes(1);
            await tick(4);
            await played;
            expect(told).toHaveBeenCalledTimes(1);
            expect(player.lock.has('cutscene')).toBe(false);
        });
    });

    it('comes back out of the dark, though it never went dark, and gives the player back even when what follows it fails', async () => {
        const { player, covers } = watcher();
        const failing = () => {
            throw new Error('no such reward');
        };
        const played = playCutscene(player, { ...threeTicks('dark'), lightens: true }, { onPutBack: failing }).catch(
            error => error.message,
        );
        await tick(4);
        expect(covers).toEqual([FROM_BLACK]);
        await tick(4);
        expect(covers).toEqual([FROM_BLACK, null]);
        await expect(played).resolves.toBe('no such reward');
        expect(player.lock.has('cutscene')).toBe(false);
    });

    it('goes on lightening while a line waits to be read, and is light three ticks after it began', async () => {
        const { player, covers } = watcher();
        const lit = {
            ...threeTicks('lit'),
            steps: [
                { at: 0, darkness: 4 },
                { at: 0, fade: 'in' },
                { at: 0, dialogue: [{ who: 'player', text: 'Oh, be quiet...' }] },
            ],
        };
        const played = playCutscene(player, Cutscene.parse(lit));
        await tick();
        expect(covers).toEqual([BLACK, FROM_BLACK]);
        await tick(2);
        expect(covers).toEqual([BLACK, FROM_BLACK]);
        await tick();
        expect(covers).toEqual([BLACK, FROM_BLACK, null]);
        mockRead!(true);
        await tick(4);
        expect(covers).toEqual([BLACK, FROM_BLACK, null]);
        await expect(played).resolves.toBe('finished');
    });

    it('is over in the tick its last line is clicked away', async () => {
        const { player } = watcher();
        const lastWord = { ...threeTicks('last_word'), steps: [{ at: 2, dialogue: [{ who: 'player', text: `Who's Juliet?` }] }] };
        const over = jest.fn();
        void playCutscene(player, Cutscene.parse(lastWord)).then(over);
        await tick(6);
        expect(over).not.toHaveBeenCalled();
        mockRead!(true);
        await new Promise(resolve => setImmediate(resolve));
        expect(over).toHaveBeenCalledWith('finished');
    });

    it('goes dark for as many ticks as it says, black from the third on', async () => {
        const { player, covers } = watcher();
        void playCutscene(player, Cutscene.parse({ ...threeTicks('quick'), fade: true, darkAfter: 3 }));
        await tick(2);
        expect(covers).toEqual([TO_BLACK]);
        await tick();
        // The stage is set, and it lightens at once
        expect(covers).toEqual([TO_BLACK, BLACK, FROM_BLACK]);
        const slow = watcher();
        void playCutscene(slow.player, Cutscene.parse({ ...threeTicks('slow'), fade: true }));
        await tick(3);
        expect(slow.covers).toEqual([TO_BLACK, BLACK]);
        await tick();
        expect(slow.covers).toEqual([TO_BLACK, BLACK, FROM_BLACK]);
    });

    it('may change what is behind the dark before it is black, and neither cuts to black nor turns black in the light', async () => {
        const { player, covers } = watcher();
        void playCutscene(player, Cutscene.parse({ ...threeTicks('early'), fade: true, darkAfter: 2 }));
        await tick(2);
        // The stage is set, and it lightens at once
        expect(covers).toEqual([TO_BLACK, FROM_BLACK]);
        await tick(2);
        expect(covers).toEqual([TO_BLACK, FROM_BLACK]);
        await tick();
        expect(covers.slice(0, 3)).toEqual([TO_BLACK, FROM_BLACK, null]);
        // The dark of its own end is lifted as evenly, and nothing comes down after it
        await tick(20);
        expect(covers).toEqual([TO_BLACK, FROM_BLACK, null, TO_BLACK, FROM_BLACK, null]);
    });

    it('goes on to black behind the new place when its first step keeps the light away', async () => {
        const { player, covers } = watcher();
        const kept = {
            ...threeTicks('kept'),
            fade: true,
            darkAfter: 2,
            length: 8,
            steps: [
                { at: 0, fade: 'out' },
                { at: 5, fade: 'in' },
            ],
        };
        void playCutscene(player, Cutscene.parse(kept));
        await tick(2);
        expect(covers).toEqual([TO_BLACK]);
        await tick();
        expect(covers).toEqual([TO_BLACK, BLACK]);
        await tick(4);
        expect(covers).toEqual([TO_BLACK, BLACK, FROM_BLACK]);
    });

    it('waits at its end only for what is still to go of a dark that a step began', async () => {
        const { player, covers } = watcher();
        const ending = {
            ...threeTicks('ending'),
            fade: true,
            length: 6,
            steps: [
                { at: 1, fade: 'in' },
                { at: 4, fade: 'out' },
            ],
        };
        void playCutscene(player, Cutscene.parse(ending));
        // Set at the fourth tick, dark again from the eighth, over at the tenth and black at the eleventh
        await tick(10);
        expect(covers.slice(-1)).toEqual([TO_BLACK]);
        await tick();
        expect(covers.slice(-2)).toEqual([BLACK, FROM_BLACK]);
    });

    it('stays dark while a line waits, when the light is told to come after it', async () => {
        const { player, covers } = watcher();
        const dark = {
            ...threeTicks('dark'),
            steps: [
                { at: 0, darkness: 4 },
                { at: 0, dialogue: [{ who: 'player', text: 'Oh, be quiet...' }] },
                { at: 0, fade: 'in' },
            ],
        };
        const played = playCutscene(player, Cutscene.parse(dark));
        await tick(5);
        expect(covers).toEqual([BLACK]);
        mockRead!(true);
        await tick(5);
        expect(covers).toEqual([BLACK, FROM_BLACK, null]);
        await expect(played).resolves.toBe('finished');
    });

    it('lets another start once the first is over', async () => {
        const { player } = watcher();
        const first = playCutscene(player, threeTicks('first'));
        await tick(4);
        await first;
        const second = playCutscene(player, threeTicks('second'));
        await tick(4);
        await expect(second).resolves.toBe('finished');
    });

    describe("with the world's own people", () => {
        const npc = () => {
            const own = {
                type: 'npc',
                exists: true,
                haltRandomMovement: jest.fn(),
                resumeWandering: jest.fn(),
                despawn: jest.fn(),
                kill: jest.fn(() => (own.exists = false)),
                playAnimation: jest.fn(),
            };
            return own;
        };
        const twoGuards = (steps: object[]): Cutscene =>
            Cutscene.parse({
                id: 'guards',
                stage: 'shared',
                player: { at: AT },
                fade: false,
                actors: { own: { npc: 'rs:guard', at: AT }, copy: { npc: 'rs:guard', at: AT } },
                steps,
                length: 3,
                end: 'stay',
            });

        it('has an NPC of the world play its part, and lets it go; only a copy is made and taken away', async () => {
            const { player } = watcher();
            const [own, copy] = [npc(), npc()];
            mockSpawnNpc.mockReset().mockResolvedValue(copy);
            const played = playCutscene(player, twoGuards([{ at: 1, actor: 'own', anim: 422 }]), { cast: { own: own as never } });
            await tick(2);
            expect([own.haltRandomMovement.mock.calls.length, isPerforming(own as never), isPerforming(copy as never)]).toEqual([
                1,
                true,
                false,
            ]);
            expect(own.playAnimation).toHaveBeenCalled();
            await tick(3);
            await expect(played).resolves.toBe('finished');
            expect(mockSpawnNpc).toHaveBeenCalledTimes(1);
            expect([own.resumeWandering.mock.calls.length, own.despawn.mock.calls.length, copy.despawn.mock.calls.length]).toEqual([
                1, 0, 1,
            ]);
            expect(isPerforming(own as never)).toBe(false);
        });

        it('lets an actor stroll about the stage, and keeps the others where they stand', async () => {
            const { player } = watcher();
            mockSpawnNpc.mockReset().mockImplementation(async () => npc());
            const cutscene = twoGuards([{ at: 1, sound: { id: 1 } }]);
            cutscene.actors!.copy.strolls = 5;
            const played = playCutscene(player, cutscene);
            await tick(5);
            await expect(played).resolves.toBe('finished');
            expect(mockSpawnNpc.mock.calls.map(([, , , strolls]) => strolls)).toEqual([0, 5]);
        });

        it('sets an actor strolling from where it stands when a step says so', async () => {
            const { player } = watcher();
            const [own, copy] = [npc(), { ...npc(), strollFromHere: jest.fn() }];
            mockSpawnNpc.mockReset().mockResolvedValue(copy);
            const played = playCutscene(player, twoGuards([{ at: 1, actor: 'copy', strolls: 3 }]), { cast: { own: own as never } });
            await tick(5);
            await expect(played).resolves.toBe('finished');
            expect(copy.strollFromHere.mock.calls).toEqual([[3]]);
        });

        it('takes one out of the world as a death does when a step says so: it comes back in its time, a copy does not', async () => {
            const { player } = watcher();
            const [own, copy] = [npc(), npc()];
            mockSpawnNpc.mockReset().mockResolvedValue(copy);
            const steps = [
                { at: 1, actor: 'own', despawn: true },
                { at: 1, actor: 'copy', despawn: true },
                { at: 2, actor: 'player', say: 'Gone.' },
            ];
            const overhead = jest.fn();
            Object.assign(player, { overhead });
            const played = playCutscene(player, twoGuards(steps), { cast: { own: own as never } });
            await tick(5);
            await expect(played).resolves.toBe('finished');
            expect(own.kill).toHaveBeenCalledWith(true);
            expect(copy.kill).toHaveBeenCalledWith(false);
            expect(own.resumeWandering).not.toHaveBeenCalled();
        });

        it('plays on without one that is killed meanwhile', async () => {
            const { player } = watcher();
            const [own, copy] = [npc(), npc()];
            mockSpawnNpc.mockReset().mockResolvedValue(copy);
            const played = playCutscene(player, twoGuards([{ at: 2, actor: 'own', anim: 422 }]), { cast: { own: own as never } });
            await tick(1);
            own.exists = false;
            await tick(4);
            await expect(played).resolves.toBe('finished');
            expect(own.playAnimation).not.toHaveBeenCalled();
            expect(own.resumeWandering).not.toHaveBeenCalled();
        });

        it("plays in the player's own instance, or openly in the world's", async () => {
            for (const [openly, name] of [
                [undefined, 'personal'],
                [true, 'world'],
            ] as const) {
                const { player } = watcher();
                mockSpawnNpc.mockReset().mockImplementation(async () => npc());
                const played = playCutscene(player, twoGuards([{ at: 0, minimap: 'black' }]), { openly });
                await tick(5);
                await played;
                expect(mockSpawnNpc.mock.calls.map(call => call[4])).toEqual([{ name }, { name }]);
            }
        });
    });

    describe('what it does to the screen', () => {
        const PICTURE = 385;
        const captioned = (steps: object[], more: object = {}): Cutscene =>
            Cutscene.parse({
                id: 'captioned',
                stage: 'shared',
                player: { at: AT },
                fade: false,
                actors: { guard: { npc: 'rs:guard', at: AT } },
                steps,
                length: 3,
                end: 'stay',
                ...more,
            });
        const screen = () => {
            const { player, setMinimapState } = watcher();
            const showInTabForNow = jest.fn();
            const setSidebarWidget = jest.fn();
            const playSoundAtPosition = jest.fn();
            const showPicture = jest.fn();
            Object.assign(player.outgoingPackets, { playSoundAtPosition });
            Object.assign(player.interfaceState, { showPicture, coverScreen: jest.fn(), uncoverScreen: jest.fn() });
            Object.assign(player, { setSidebarWidget, showInTabForNow, sidebarWidget: (index: number) => index + 100 });
            return { player, setMinimapState, showInTabForNow, setSidebarWidget, playSoundAtPosition, showPicture };
        };
        const guard = () => ({ exists: true, updateFlags: { addDamage: jest.fn() }, despawn: jest.fn() });

        it('hides the minimap and all tabs but those named from before the first fade, and gives them back', async () => {
            const { player, setMinimapState, showInTabForNow, setSidebarWidget } = screen();
            mockSpawnNpc.mockReset().mockResolvedValue(guard());
            const played = playCutscene(
                player,
                captioned([{ at: 0, sound: { id: 1 } }], { fade: true, hides: { minimap: 'black', tabs: { but: ['friends', 'music'] } } }),
            );
            // Before the first step, and before the stage is set
            await Promise.resolve();
            expect(setMinimapState.mock.calls).toEqual([[MinimapState.BLACK]]);
            const hidden = showInTabForNow.mock.calls.map(([index]) => index);
            expect(hidden).toContain(0);
            expect(hidden).not.toContain(8);
            expect(hidden).not.toContain(13);
            await tick(20);
            await expect(played).resolves.toBe('finished');
            expect(setMinimapState).toHaveBeenLastCalledWith(MinimapState.NORMAL);
            expect(setSidebarWidget).toHaveBeenCalledWith(0, 100);
        });

        it('takes its picture off again at the end', async () => {
            const { player, showPicture } = screen();
            mockSpawnNpc.mockReset().mockResolvedValue(guard());
            const played = playCutscene(player, captioned([{ at: 1, overlay: PICTURE }]));
            await tick(5);
            await played;
            expect(showPicture.mock.calls).toEqual([[PICTURE], [null]]);
        });

        it('shows a hit without anyone hurt, and plays a sound from its tile', async () => {
            const { player, playSoundAtPosition } = screen();
            const actor = guard();
            mockSpawnNpc.mockReset().mockResolvedValue(actor);
            const played = playCutscene(
                player,
                captioned([
                    { at: 0, actor: 'guard', hit: { damage: 11, left: 12, of: 23 } },
                    { at: 1, actor: 'guard', hit: { damage: 0, left: 12, of: 23 } },
                    { at: 1, sound: { id: 906, from: { x: 3201, y: 3202 }, radius: 15, delay: 4 } },
                ]),
            );
            await tick(5);
            await played;
            expect(actor.updateFlags.addDamage.mock.calls).toEqual([
                [11, DamageType.DAMAGE, 12, 23],
                [0, DamageType.NO_DAMAGE, 12, 23],
            ]);
            expect(playSoundAtPosition).toHaveBeenCalledWith(906, 3201, 3202, 1, 15, 4);
        });
    });
});
