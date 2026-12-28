import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { whole } from '@plugins/minigames/treasure-trails/puzzle.plugin';
import { isTrailItem, levels } from '@plugins/minigames/treasure-trails/scrolls';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { pushPiece } from './util/push-piece';

/** Level 3's own ways through the client: the wizards who guard its coordinates, and the puzzle boxes. */
describe('treasure trails, level 3', () => {
    const PUZZLE_SCREEN = 363;
    const TOOLS = ['rs:spade', 'rs:sextant', 'rs:watch', 'rs:chart'];

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = () => scene.world.findPlayer(scene.username)!;
    const held = () => self().inventory.items.flatMap(item => (item ? [item.itemId] : []));
    const trailItem = () => held().find(isTrailItem);
    const screen = async () => (await player.look(0)).interfaces.screen;
    const about = (key: string): Npc[] => scene.world.npcList.filter((npc): npc is Npc => !!npc?.exists && npc.key === key);

    const setOut = async (item: number, at: { x: number; y: number }, ...more: string[]): Promise<void> => {
        self().interfaceState.closeAllSlots();
        self().inventory.clear();
        self().giveItem(item);
        more.forEach(key => self().giveItem(gameId(key)));
        self().savedMetadata.treasureTrail = { item, steps: 0 };
        self().teleport(new Position(at.x, at.y, 0));
        await time.advance(4);
    };
    const clickItem = async (item: number, option: string): Promise<void> => {
        await player.openTab(3);
        await player.click(`item:${self().inventory.findIndex(item)}`, option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 1506 });
        const skills = { attack: 99, strength: 99, defence: 99, hitpoints: 99 };
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills });
        ({ player, time } = await scene.begin());
        await time.advance(3);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it.each([
        ['zamorak', 7262],
        ['saradomin', 3554],
    ])('has a follower of %s come at the first dig, and the casket after his death', async (god, scroll) => {
        const row = levels.hard.scrolls.find(each => each.scroll === scroll)!;
        expect(row.guardian).toBe(god);
        const wizard = `rs:${god}_wizard`;
        await setOut(scroll, row.dig!, ...TOOLS);
        await clickItem(gameId('rs:spade'), 'Dig');
        await time.advance(3);
        expect(about(wizard)).toHaveLength(1);
        expect(trailItem()).toBe(scroll);
        // No second one, and nothing dug up while he is about
        await clickItem(gameId('rs:spade'), 'Dig');
        await time.advance(3);
        expect(about(wizard)).toHaveLength(1);
        expect(trailItem()).toBe(scroll);

        dealDamage(about(wizard)[0], { damage: 200, source: self() });
        await time.advance(8);
        expect(about(wizard)).toHaveLength(0);
        // Striking back may have taken the player off the spot
        self().teleport(new Position(row.dig!.x, row.dig!.y, 0));
        await time.advance(2);
        await clickItem(gameId('rs:spade'), 'Dig');
        expect(await talkThrough(player, time)).toContain(`You've found a casket!`);
        expect(trailItem()).toBe(row.casket);
    });

    it('has no second one come for who digs while the first falls', async () => {
        const row = levels.hard.scrolls.find(({ scroll }) => scroll === 7262)!;
        await setOut(7262, row.dig!, ...TOOLS);
        await clickItem(gameId('rs:spade'), 'Dig');
        await time.advance(3);
        const [wizard] = about('rs:zamorak_wizard');
        self().teleport(new Position(row.dig!.x, row.dig!.y, 0));
        await time.advance(1);
        dealDamage(wizard, { damage: 200, source: self() });
        let most = 0;
        for (let tick = 0; tick < 6; tick++) {
            if (wizard.exists) {
                await clickItem(gameId('rs:spade'), 'Dig');
            }
            await time.advance(1);
            most = Math.max(most, about('rs:zamorak_wizard').length);
        }
        await time.advance(3);
        expect([most, about('rs:zamorak_wizard').length]).toEqual([1, 0]);
    });

    it('has the wizard leave when his player does', async () => {
        const row = levels.hard.scrolls.find(({ scroll }) => scroll === 7262)!;
        await setOut(7262, row.dig!, ...TOOLS);
        await clickItem(gameId('rs:spade'), 'Dig');
        await time.advance(3);
        expect(about('rs:zamorak_wizard')).toHaveLength(1);
        self().teleport(new Position(3222, 3218, 0));
        await time.advance(3);
        expect(about('rs:zamorak_wizard')).toHaveLength(0);
    });

    it('has a puzzle to solve before the next scroll', async () => {
        const OZIACH = 'rs:oziach';
        await setOut(2794, { x: 3222, y: 3218 });
        let oziach: Npc | undefined;
        const talk = async (): Promise<string> => {
            const npc = (oziach ??= await scene.world.spawnNpc(OZIACH, new Position(3222, 3220, 0), 'SOUTH', 0, null, { respawn: false }));
            await time.advance(2);
            const seen = (await player.look(8)).entities.find(e => e.type === 'npc' && e.index === npc.worldIndex)!;
            await clickInView(player, time, seen.ref, 'Talk-to');
            return talkThrough(player, time);
        };
        expect(await talk()).toContain('Oziach has given you a puzzle box!');
        expect(held()).toContain(2795);
        await clickItem(2795, 'Open');
        await time.advance(2);
        expect(await screen()).toBe(PUZZLE_SCREEN);
        const board = (): (number | null)[] => self().savedMetadata.treasureTrailPuzzle;
        const mixed = [...board()];
        expect(mixed).not.toEqual(whole('castle'));

        // A piece beside the hole, pushed with the mouse
        const hole = mixed.indexOf(null);
        const place = hole % 5 === 0 ? hole + 1 : hole - 1;
        await pushPiece(player, place);
        await time.advance(2);
        expect([board()[hole], board()[place]]).toEqual([mixed[place], null]);

        self().interfaceState.closeAllSlots();
        await time.advance(1);
        expect(await talk()).toContain(`That isn't right, keep trying.`);
        self().savedMetadata.treasureTrailPuzzle = whole('castle');
        const said = await talk();
        expect(said).toContain('Well done, traveller.');
        expect(said).toContain('Oziach has given you another clue scroll!');
        expect(held()).not.toContain(2795);
    });
});
