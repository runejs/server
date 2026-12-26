import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { listen } from './util/listen';

const WINE = new Position(2930, 3515, 0);
const MONKS = ['rs:monk_of_zamorak', 'rs:monk_of_zamorak:189'];

/** Things on the ground that somebody watches: the Wine of Zamorak in its temple, the tea on show in Varrock. */
describe('taking what is guarded', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const has = (key: string) => self().inventory.has(gameId(key));
    const take = async (key: string, at: Position) => {
        const lying = (await player.look(10)).groundItems.find(
            item => item.id === gameId(key) && item.at.x === at.x && item.at.y === at.y,
        )!;
        await player.click(lying.ref, (await player.menuFor(lying.ref)).menu.find(row => row.option.startsWith('Take'))!.option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 71, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        scene.placePlayer({ at: { x: 2931, y: 3515 }, skills: { hitpoints: 99, attack: 60, magic: 60, defence: 60 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('burns and weakens the thief of the wine, and the monks keep it', async () => {
        const said = jest.spyOn(self(), 'sendMessage');
        const monks = scene.world.npcList.filter(npc => npc && MONKS.includes(npc.key));
        const cries = monks.map(monk => jest.spyOn(monk!, 'say'));
        const heard = listen(time);
        await take('rs:wine_of_zamorak', WINE);
        await time.advance(4);
        // zamorak_flame (OSRS 3243 t5175)
        expect(heard.map(({ id }) => id)).toContain(229);
        expect(said).toHaveBeenCalledWith('STOP STEALING MY WINE! GAH!');
        expect(cries.flatMap(cry => cry.mock.calls.map(([line]) => line))).toContain("Hands off Zamorak's wine!");
        expect(has('rs:wine_of_zamorak')).toBe(false);
        expect(self().skills.hitpoints.level).toBeLessThanOrEqual(94);
        expect(self().skills.attack.level).toBe(56);
        expect(self().skills.magic.level).toBe(56);
    });

    it('is theirs, burnt, when no monk is near', async () => {
        for (const monk of scene.world.npcList.filter(npc => npc && MONKS.includes(npc.key))) {
            scene.world.deregisterNpc(monk!);
        }
        await time.advance(2);
        await take('rs:wine_of_zamorak', WINE);
        await time.advance(4);
        expect(has('rs:wine_of_zamorak')).toBe(true);
    });

    it('has the Tea Seller call out for his tea', async () => {
        const tea = new Position(3271, 3413, 0);
        self().teleport(new Position(tea.x, tea.y - 1, 0));
        await time.advance(4);
        await take('rs:cup_of_tea', tea);
        await time.advance(3);
        const chat = (await player.interfaces()).widgets.chatbox ?? [];
        expect(chat.map(widget => widget.text ?? '').join(' ')).toContain('Hey! Put that back!');
        expect(has('rs:cup_of_tea')).toBe(false);
    });
});
