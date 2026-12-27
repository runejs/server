import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import * as obstacles from '@plugins/skills/agility/obstacles';
import * as chance from '@plugins/skills/woodcutting/chance';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { trainedTo } from './util/trained-to';

/**
 * Brimhaven Dungeon: Saniboch's 875 coins, the door they open once, the vines and the stairs, and the whole way in over the
 * stepping stones and back out again on foot.
 */
describe('Brimhaven Dungeon', () => {
    const OUTSIDE = [2745, 3152, 0] as const;
    const INSIDE = [2713, 9564, 0] as const;
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let saniboch: Npc;
    let said: jest.SpyInstance;
    let played: jest.SpyInstance;
    let chops: jest.SpyInstance;
    let footing: jest.SpyInstance;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => [self().position.x, self().position.y, self().position.level];
    const coins = () => self().inventory.amount(gameId('rs:coins'));
    const lines = () => said.mock.calls.map(([line]) => String(line));

    const stand = async ([x, y, level]: readonly [number, number, number]) => {
        self().interfaceState.closeAllSlots();
        self().teleport(new Position(x, y, level));
        await time.advance(3);
        said.mockClear();
        played.mockClear();
    };
    const ask = async (option: string, choices: string[] = []) => {
        const seen = (await player.look(10)).entities.find(({ type, index }) => type === 'npc' && index === saniboch.worldIndex)!;
        await clickInView(player, time, seen.ref, option);
        return talkThrough(player, time, choices);
    };
    const click = (id: number, x: number, y: number, option: string) => clickInView(player, time, `object:${id}@${x},${y}`, option);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 107 });
        saniboch = await scene.spawnNpc('rs:saniboch', { x: 2745, y: 3150 }, 'NORTH', { respawn: false });
        scene.placePlayer({ at: { x: OUTSIDE[0], y: OUTSIDE[1] }, skills: { woodcutting: 9, agility: 12 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
        played = jest.spyOn(self(), 'playAnimation');
        chops = jest.spyOn(chance, 'rollChop');
        // A fall off the stones into the lava is agility-falls' to test
        footing = jest.spyOn(obstacles, 'keepsFooting').mockReturnValue(true);
    }, 240_000);

    afterAll(async () => {
        said.mockRestore();
        played.mockRestore();
        chops.mockRestore();
        footing.mockRestore();
        await scene.destroy();
    });

    it('keeps out whoever has not paid', async () => {
        await stand(OUTSIDE);
        await click(5083, 2743, 3153, 'Enter');
        expect(await talkThrough(player, time)).toContain("You can't go in there without paying!");
        expect(at()).toEqual([...OUTSIDE]);
        expect(await ask('Pay')).toContain("I don't have the money on me at the moment.");
        expect(await ask('Talk-to', ['Can I go through that door please?'])).toContain('Hummph.');
    });

    it('takes 875 coins, by Pay or by talk, and only once', async () => {
        self().giveItem({ itemId: gameId('rs:coins'), amount: 2000 });
        await stand(OUTSIDE);
        const paid = await ask('Pay');
        expect(paid).toContain('You give Saniboch 875 coins.');
        expect(paid).toContain('You may now pass the door.');
        expect(coins()).toBe(1125);
        expect(await ask('Pay')).toContain('You have already given me lots of nice coins, you may go in.');
        expect(coins()).toBe(1125);
    });

    it('opens the door once for it, and lets the player out for nothing', async () => {
        await stand(OUTSIDE);
        await click(5083, 2743, 3153, 'Enter');
        await time.advance(3);
        expect(played).toHaveBeenCalledWith(832);
        expect(at()).toEqual([...INSIDE]);
        await click(5084, 2714, 9564, 'Leave');
        await time.advance(2);
        expect(at()).toEqual([...OUTSIDE]);
        await click(5083, 2743, 3153, 'Enter');
        expect(await talkThrough(player, time)).toContain("You can't go in there without paying!");
        await ask('Talk-to', ['Can I go through that door please?', "Ok, here's 875 coins."]);
        expect(coins()).toBe(250);
    });

    it('needs an axe and the level to chop the vines on the way in', async () => {
        await stand([2691, 9564, 0]);
        await click(5103, 2690, 9564, 'Chop-down');
        expect(await talkThrough(player, time)).toContain("you'll need an axe that you have the Woodcutting level to use.");
        self().giveItem('rs:bronze_axe');
        await click(5103, 2690, 9564, 'Chop-down');
        expect(await talkThrough(player, time)).toContain('You need a Woodcutting level of 10 to hack your way through the vines.');
        expect(at()).toEqual([2691, 9564, 0]);
        expect(chops).not.toHaveBeenCalled();
    });

    it('chops through as recorded: a try two ticks after the line, then every four, and two tiles in one', async () => {
        trainedTo(self(), 'woodcutting', 10);
        await stand([2691, 9564, 0]);
        chops.mockReturnValueOnce(false).mockReturnValueOnce(true);
        await click(5103, 2690, 9564, 'Chop-down');
        const seen: [number, string | number][] = [];
        for (let tick = 0; tick < 14; tick++) {
            await time.advance(1);
            seen.push(...lines().map((line): [number, string] => [tick, line]));
            if (at()[0] === 2689) {
                seen.push([tick, 'across']);
                break;
            }
            said.mockClear();
        }
        const start = seen[0][0];
        expect(seen.map(([tick, what]) => [tick - start, what])).toEqual([
            [0, 'You try to chop through the vines.'],
            [6, 'You hack your way through the vines.'],
            [6, 'across'],
        ]);
        expect(played.mock.calls.map(([id]) => id)).toEqual([879, 879, null]);
        const hidden = () => self().instance.getTileModifications(new Position(2690, 9564, 0)).mods.hiddenObjects.length;
        await time.advance(2);
        expect(hidden()).toBe(0);
        expect(at()).toEqual([2689, 9564, 0]);
    });

    it('lets a player with no axe and no level back out', async () => {
        self().inventory.clear();
        trainedTo(self(), 'woodcutting', 1);
        for (const [id, vine, inner, outer] of [
            [5103, [2690, 9564], [2689, 9564], [2691, 9564]],
            [5104, [2683, 9569], [2683, 9570], [2683, 9568]],
            [5105, [2673, 9499], [2674, 9499], [2672, 9499]],
            [5106, [2675, 9479], [2676, 9479], [2674, 9479]],
            [5107, [2694, 9482], [2695, 9482], [2693, 9482]],
        ] as const) {
            await stand([inner[0], inner[1], 0]);
            chops.mockReturnValueOnce(true);
            await click(id, vine[0], vine[1], 'Chop-down');
            await time.advance(7);
            expect([id, ...at()]).toEqual([id, outer[0], outer[1], 0]);
        }
    });

    it.each([
        [5094, [2648, 9592], [2649, 9591, 0], 'Walk-up', [2643, 9595, 2]],
        [5096, [2644, 9593], [2643, 9595, 2], 'Walk-down', [2649, 9591, 0]],
        [5097, [2635, 9514], [2636, 9517, 0], 'Walk-up', [2636, 9510, 2]],
        [5098, [2635, 9511], [2636, 9510, 2], 'Walk-down', [2636, 9517, 0]],
    ] as const)('climbs stairs %i', async (id, stairs, from, option, to) => {
        await stand(from);
        await click(id, stairs[0], stairs[1], option);
        await time.advance(6);
        expect(at()).toEqual([...to]);
    });

    it('lets a player who paid in, over the stones to the far stairs, and all the way back out on foot', async () => {
        const walk = async (...tiles: readonly (readonly [number, number])[]) => {
            for (const [x, y] of tiles) {
                await player.walkTo(x, y);
                for (let tick = 0; tick < 40 && !(at()[0] === x && at()[1] === y); tick++) {
                    await time.advance(1);
                }
                expect(at()).toEqual([x, y, 0]);
            }
        };
        // Farther than a click reaches, by the way recorded players run it (OSRS 90)
        const toTheStones = [
            [2674, 9567],
            [2661, 9568],
            [2649, 9562],
        ] as const;
        const toTheStairs = [
            [2647, 9540],
            [2636, 9517],
        ] as const;
        const use = async (id: number, x: number, y: number, option: string, to: readonly number[]) => {
            await click(id, x, y, option);
            for (let tick = 0; tick < 25 && String(at()) !== String(to); tick++) {
                await time.advance(1);
            }
            expect([id, ...at()]).toEqual([id, ...to]);
            await time.advance(3);
        };
        self().inventory.clear();
        self().giveItem({ itemId: gameId('rs:coins'), amount: 875 });
        self().giveItem('rs:bronze_axe');
        trainedTo(self(), 'woodcutting', 10);
        chops.mockReturnValue(true);
        await stand(OUTSIDE);
        await ask('Pay');

        await use(5083, 2743, 3153, 'Enter', INSIDE);
        await walk([2691, 9564]);
        await use(5103, 2690, 9564, 'Chop-down', [2689, 9564, 0]);
        await walk(...toTheStones);
        await use(5110, 2649, 9561, 'Jump-from', [2647, 9557, 0]);
        await walk(...toTheStairs);
        await use(5097, 2635, 9514, 'Walk-up', [2636, 9510, 2]);

        // Back with nothing left but the way they came: no axe, and neither level
        self().inventory.clear();
        trainedTo(self(), 'woodcutting', 1);
        trainedTo(self(), 'agility', 1);
        await use(5098, 2635, 9511, 'Walk-down', [2636, 9517, 0]);
        await walk([2647, 9540], [2647, 9557]);
        await use(5111, 2647, 9558, 'Jump-from', [2649, 9562, 0]);
        await walk([2661, 9568], [2674, 9567], [2689, 9564]);
        await use(5103, 2690, 9564, 'Chop-down', [2691, 9564, 0]);
        await walk([2713, 9564]);
        await use(5084, 2714, 9564, 'Leave', OUTSIDE);
    }, 120_000);
});
