import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { writesDown } from './util/listen';

/**
 * Those who say something as they fight, met as a player meets them: a warrior struck in Al Kharid's palace, whose brothers come to help
 * (on film, 19 December 2006), and the barbarians, for their beer (OSRS 3211 t2368 to t2371); nobody else's beer is minded (t2703).
 */
const PALACE = { x: 3293, y: 3172 };
const LONGHALL = { x: 3081, y: 3437 };
const BARREL = { id: 11590, x: 3081, y: 3436 };
const FREE_BARREL = { id: 364, x: 3099, y: 3281 };
const HELP = 'Brother, I will help thee with this infidel!';
const OURS = "Oi - that's ours!";
const WAR_CRY = 'YYEEEEEAAARRRRGGHHHH!!!';
const SWINGS_WATCHED = 160;
const INVENTORY_TAB = 3;

describe('NPCs who speak up in a fight', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const said: { tick: number; npc: Npc; words: string }[] = [];
    const self = () => scene.world.findPlayer(scene.username)!;

    const stands = async (key: string, x: number, y: number): Promise<Npc> => {
        const npc = await scene.world.spawnNpc(key, new Position(x, y, 0), 'SOUTH', 0, null, { respawn: false });
        const say = npc.say.bind(npc);
        jest.spyOn(npc, 'say').mockImplementation((words: string) => {
            said.push({ tick: scene.world.currentTick, npc, words });
            return say(words);
        });
        return npc;
    };
    const keepsWell = (): void => self().skills.setLevel('hitpoints', 99);
    const until = async (isSo: () => boolean, ticks: number): Promise<void> => {
        for (let i = 0; i < ticks && !isSo(); i++) {
            keepsWell();
            await time.advance(1);
        }
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 77 });
        scene.placePlayer({ at: PALACE, skills: { hitpoints: 99, defence: 99 }, inventory: [gameId('rs:beer_glass')] });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has every idle warrior within five tiles help one who is struck, once', async () => {
        const struck = await stands('rs:al_kharid_warrior', PALACE.x + 1, PALACE.y);
        const near = [
            await stands('rs:al_kharid_warrior', PALACE.x - 1, PALACE.y + 1),
            await stands('rs:al_kharid_warrior', PALACE.x + 1, PALACE.y - 2),
        ];
        await time.advance(2);
        const target = (await player.look(3)).entities.find(
            ({ type, at }) => type === 'npc' && at.x === PALACE.x + 1 && at.y === PALACE.y,
        )!;
        await player.click(target.ref, 'Attack');
        await until(() => said.length > 0, 12);
        expect(said.map(({ npc, words }) => [near.includes(npc), words])).toEqual([
            [true, HELP],
            [true, HELP],
        ]);
        expect(new Set(said.map(({ tick }) => tick)).size).toBe(1);
        near.forEach(warrior => expect(combatStateOf(warrior).target).toBe(self()));
        await until(() => false, 12);
        expect(said).toHaveLength(2);
        [struck, ...near].forEach(warrior => warrior.despawn());
    });

    it('has nobody mind a glass filled at any other barrel', async () => {
        said.length = 0;
        self().teleport(new Position(FREE_BARREL.x, FREE_BARREL.y - 1, 0));
        await time.advance(3);
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click('item:0', 'Use');
        await time.advance(1);
        const barrel = `object:${FREE_BARREL.id}@${FREE_BARREL.x},${FREE_BARREL.y}`;
        const row = (await player.menuFor(barrel)).menu.find(({ option }) => option.startsWith('Use'))!;
        await player.click(barrel, row.option);
        const written = await writesDown(time, 4);
        expect(written.map(([, what]) => what)).toEqual(['2609', 'moves 827']);
        expect((await player.look(0)).chat.map(({ text }) => text)).toContain('You fill the glass with beer.');
        expect(self().inventory.items[0]?.itemId).toBe(gameId('rs:beer'));
        expect(said).toEqual([]);
        self().inventory.set(0, { itemId: gameId('rs:beer_glass'), amount: 1 });
    });

    it('has the barbarians come for whoever holds a glass to their beer', async () => {
        said.length = 0;
        self().teleport(new Position(LONGHALL.x, LONGHALL.y, 0));
        await time.advance(3);
        const barbarians = [
            await stands('rs:barbarian:3246', LONGHALL.x - 1, LONGHALL.y),
            await stands('rs:barbarian', LONGHALL.x - 2, LONGHALL.y),
            await stands('rs:barbarian_woman', LONGHALL.x, LONGHALL.y + 1),
        ];
        await time.advance(2);
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click('item:0', 'Use');
        await time.advance(1);
        const barrel = `object:${BARREL.id}@${BARREL.x},${BARREL.y}`;
        const row = (await player.menuFor(barrel)).menu.find(({ option }) => option.startsWith('Use'))!;
        await player.click(barrel, row.option);
        await until(() => said.length > 0, 8);
        expect(said.map(({ words }) => words)).toEqual([OURS, OURS, OURS]);
        expect((await player.look(0)).chat.map(({ text }) => text).join(' ')).toContain(
            "The barbarians probably don't like people messing with their barrels.",
        );
        barbarians.forEach(barbarian => expect(combatStateOf(barbarian).target).toBe(self()));
    });

    it('has a barbarian shout with one swing in four or so', async () => {
        said.length = 0;
        const barbarians = scene.world.npcList.filter((npc): npc is Npc => !!npc?.exists && combatStateOf(npc).target === self());
        const swings = barbarians.map(npc => jest.spyOn(npc, 'playAnimation'));
        const swung = () => swings.reduce((all, { mock }) => all + mock.calls.length, 0);
        await until(() => swung() >= SWINGS_WATCHED, 400);
        const cries = said.filter(({ words }) => words === WAR_CRY).length;
        expect(cries / swung()).toBeGreaterThan(0.1);
        expect(cries / swung()).toBeLessThan(0.4);
    }, 300_000);
});
