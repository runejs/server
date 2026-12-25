import { findItem } from '@engine/config/config-handler';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/** Aggie called a mad old witch: she waves her hands, and coins or flour are gone (Lost City 377's aggie.rs2). */
describe('calling Aggie a mad old witch', () => {
    const BY_AGGIE = { x: 3087, y: 3260 };
    const WAVES = 881;
    const PICK = 2581;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const held = (key: string) => server().inventory.amount(id(key));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 157, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: BY_AGGIE });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** Insults her, carrying this, and says what was said, and whether she waved her hands and was heard. */
    const insult = async (carried: [string, number][]): Promise<{ said: string; waved: boolean; heard: boolean }> => {
        server().inventory.clear();
        for (const [key, amount] of carried) {
            server().giveItem({ itemId: id(key), amount });
        }
        await time.advance(2);
        const aggie = (await player.look(8)).entities.find(entity => entity.type === 'npc' && entity.name === 'Aggie')!;
        const seen: Observation[] = [];
        const advance = time.advance.bind(time);
        const watched = jest.spyOn(time, 'advance').mockImplementation(async ticks => {
            const step = await advance(ticks);
            seen.push(...step.observations);
            return step;
        });
        await player.click(aggie.ref, 'Talk-to');
        const said = await talkThrough(player, time, ["You mad old witch, you can't help me."]);
        watched.mockRestore();
        return {
            said,
            waved: seen.some(each => each.type === 'npc.animation' && Number(each.animation) === WAVES),
            heard: seen.some(each => each.type === 'message.PlaySound' && Number(each.soundId) === PICK),
        };
    };

    it.each([
        [120, 20],
        [100, 5],
        [21, 5],
    ])(
        'costs one with %i coins %i of them',
        async (coins, fine) => {
            const { said, waved, heard } = await insult([['rs:coins', coins]]);
            expect(said).toContain('Oh, you like to call a witch names do you?');
            expect(said).toContain(`Aggie waves her hands about, and you seem to be ${fine} coins poorer.`);
            expect(said).toContain("That's a fine for insulting a witch. You should learn some respect.");
            expect([waved, heard]).toEqual([true, true]);
            expect(held('rs:coins')).toBe(coins - fine);
        },
        120_000,
    );

    it('costs one with fewer coins their flour', async () => {
        const { said, waved } = await insult([
            ['rs:coins', 20],
            ['rs:pot_of_flour', 1],
        ]);
        expect(said).toContain('you seem to have lost some flour.');
        expect(said).toContain('Thank you for your kind present of flour.');
        expect(waved).toBe(true);
        expect([held('rs:coins'), held('rs:pot_of_flour')]).toEqual([20, 0]);
    }, 120_000);

    it('only warns one with neither', async () => {
        const { said, waved } = await insult([]);
        expect(said).toContain('You never know what shape you could wake up in.');
        expect(waved).toBe(false);
    }, 120_000);
});
