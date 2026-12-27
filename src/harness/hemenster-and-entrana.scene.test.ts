import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * The people of Hemenster and Entrana, the ways into McGrubor's Wood, and the way through Entrana's dungeon: down the monk's
 * ladder and out by the magic door, each where it stands.
 */
describe('Hemenster and Entrana', () => {
    const AT = { x: 2648, y: 3450 };
    const SHOP = 300;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const npcs: Record<string, Npc> = {};
    const self = () => scene.world.findPlayer(scene.username)!;
    const messages = async (): Promise<string> => (await player.look(0)).chat.map(({ text }) => text).join(' ');
    const place = (): number[] => [self().position.x, self().position.y];

    const goTo = async (x: number, y: number): Promise<void> => {
        self().interfaceState.closeAllSlots();
        self().teleport(new Position(x, y, 0));
        await time.advance(3);
    };
    const talkTo = async (name: string, choices: string[] = [], option = 'Talk-to'): Promise<string> => {
        self().interfaceState.closeAllSlots();
        await time.advance(1);
        const { position, worldIndex } = npcs[name];
        if (self().position.distanceBetween(position) > 8) {
            await goTo(position.x, position.y - 2);
        }
        const seen = (await player.look(12)).entities.find(entity => entity.type === 'npc' && entity.index === worldIndex)!;
        await clickInView(player, time, seen.ref, option);
        return talkThrough(player, time, choices, 160);
    };
    const use = async (id: number, option: string): Promise<void> => {
        const seen = (await player.look(12)).entities.find(entity => entity.type === 'object' && entity.id === id)!;
        await clickInView(player, time, seen.ref, option);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 31 });
        const spawns: [string, string, number, number][] = [
            ['morris', 'rs:morris', 2643, 3440],
            ['jack', 'rs:grandpa_jack', 2650, 3452],
            ['forester', 'rs:forester:231', 2651, 3468],
            ['frincos', 'rs:frincos', 2808, 3342],
            ['mazion', 'rs:mazion', 2816, 3345],
            ['monk', 'rs:cave_monk', 2822, 3374],
            ['priest', 'rs:high_priest', 2851, 3349],
            ['tegid', 'rs:tegid', 2913, 3417],
        ];
        for (const [name, key, x, y] of spawns) {
            npcs[name] = await scene.spawnNpc(key, { x, y }, 'SOUTH');
        }
        scene.placePlayer({ at: AT, skills: { prayer: 43 } });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it("has Morris and Grandpa Jack say theirs, and sells the old man's rod", async () => {
        await goTo(2645, 3441);
        expect(await talkTo('morris')).toContain('only those with a competition pass');
        await goTo(2648, 3452);
        expect(await talkTo('jack', ['Tell me a story then.'])).toContain('a diamond the size of a radish');
        const RODS = 'Can I buy one of your fishing rods?';
        expect(await talkTo('jack', [RODS])).toContain("I don't have enough money for that");
        self().giveItem({ itemId: gameId('rs:coins'), amount: 5 });
        expect(await talkTo('jack', [RODS, `Very fair, I'll buy that rod!`])).toContain("You're welcome young 'un.");
        expect(self().inventory.has(gameId('rs:fishing_rod'))).toBe(true);
        expect(self().inventory.has(gameId('rs:coins'))).toBe(false);
        expect(await talkTo('jack', [RODS])).toContain('when you already have one');
    });

    it("keeps McGrubor's gate shut, and lets a player through the loose railing both ways", async () => {
        await goTo(2650, 3467);
        await use(52, 'Open');
        expect(await talkThrough(player, time, [], 60)).toMatch(/This is private land!.*find another way in/);
        await goTo(2665, 3500);
        await use(51, 'Squeeze-through');
        await time.advance(12);
        expect(place()).toEqual([2661, 3500]);
        await use(51, 'Squeeze-through');
        await time.advance(12);
        expect(place()).toEqual([2662, 3500]);
        expect(await messages()).toContain('You squeeze through the loose railing.');
    });

    it("opens Frincos' shop, and hears the island's others", async () => {
        await talkTo('frincos', ['What are you selling?']);
        await time.advance(2);
        expect((await player.look(0)).interfaces.screen).toBe(SHOP);
        expect(await talkTo('mazion')).toMatch(/Nice weather|fine day today|stole my banana/);
        expect(await talkTo('priest')).toContain('May it be spiritually uplifting!');
        // At the water's edge: from the lake itself nobody gets out to him
        await goTo(2911, 3416);
        expect(await talkTo('tegid')).toContain('I suppose it is.');
    });

    it('goes down the ladder for one who takes the risk, their prayer drained, and out to the Wilderness', async () => {
        await goTo(2824, 3373);
        expect(await talkTo('monk', [`Well that is a risk I will have to take.`])).toContain('This ladder only goes one way!');
        await time.advance(2);
        expect(self().position.y).toBeLessThan(3400);

        await use(2408, 'Climb-down');
        await talkThrough(player, time, [`I don't think I'm strong enough to enter then.`], 160);
        expect(self().position.y).toBeLessThan(3400);
        await use(2408, 'Climb-down');
        await talkThrough(player, time, ['Well that is a risk I will have to take.'], 160);
        await time.advance(2);
        expect(place()).toEqual([2822, 9774]);
        // 95 in a hundred of the 43
        expect(self().skills.prayer.level).toBe(3);

        await goTo(2871, 9750);
        await use(2407, 'Open');
        await time.advance(5);
        expect(place()).toEqual([3250, 3772]);
        expect(await messages()).toContain('You feel the world around you dissolve...');
    });
});
