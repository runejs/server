import { widgets } from '@engine/config/config-handler';
import { equipmentIndex } from '@engine/config/item-config';
import { gameId } from '@engine/config/item-keys';
import { Position } from '@engine/world/position';
import { emotes } from '@plugins/buttons/player-emotes.plugin';
import { maxHitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { GROUND_PLANE } from '@plugins/skills/construction/owned-house';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { AtHome, GARDEN } from './util/at-home';
import { clickInView } from './util/click-in-view';

/** The rest of a house's games, for one at home alone: the jester, the fairy, the stones, the sphere, the darts and the target, all by the client's own clicks. */
describe("a house's party games", () => {
    const ROOM = { x: 0, y: 1 };
    const Tab = { ATTACK: 0, INVENTORY: 3, SPELLS: 6, EMOTES: 12 };
    const SPELLBOOK = 192;
    const BOARD = 401;
    const HAND = equipmentIndex('main_hand');
    const QUIVER = equipmentIndex('quiver');
    const Id = {
        jester: 13390,
        openBox: 13391,
        mushroom: 13379,
        clay: 13393,
        sphere: 13395,
        dartboard: [13400, 13401],
        target: [13402, 13403],
    };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let host: AtHome;

    const settle = async (pieces: Record<string, string>): Promise<void> => {
        await host.settle([{ kind: 'games_room', ...ROOM, turn: 0, pieces }]);
        host.self.inventory.clear();
        setHitpoints(host.self, maxHitpointsOf(host.self));
        await host.standIn(ROOM, { x: 4, y: 4 });
    };
    const wear = (slot: number, key: string, amount = 1): void => {
        host.self.equipment.set(slot, { itemId: gameId(key), amount });
        host.self.equipmentChanged();
    };
    const npc = async (name: string): Promise<EntityView | undefined> =>
        (await player.look(15)).entities.find(({ type, name: called }) => type === 'npc' && called === name);
    const says = async (line: string, ticks: number): Promise<void> => host.until(async () => (await host.chat()).includes(line), ticks);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 7681 });
        scene.placePlayer({ at: { x: 2953, y: 3224 }, skills: { attack: 60, strength: 60, ranged: 80, magic: 60, hitpoints: 60 } });
        ({ player, time } = await scene.begin());
        host = new AtHome(scene, player, time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('has a jester to copy, ten times right, a wrong one between them costing nothing', async () => {
        await settle({ game: 'jester' });
        await host.use(Id.jester, 'Activate');
        await says('You summon a jester.', 8);
        await time.advance(4);
        expect(await host.see(Id.openBox)).toHaveLength(1);
        await host.until(async () => (await npc('Jacky Jester')) !== undefined, 8);
        const { index: jester, at: his } = (await npc('Jacky Jester'))!;
        // In the room with his box, and the player beside him
        expect([his.x - GARDEN.x, his.y - GARDEN.y - 8].every(tile => tile >= 0 && tile < 8)).toBe(true);
        await player.walkTo(his.x > GARDEN.x + 3 ? his.x - 1 : his.x + 1, Math.max(his.y, GARDEN.y + 10));
        await player.openTab(Tab.EMOTES);
        const buttonOf = (animation: number): number =>
            Number(Object.keys(emotes).find(button => emotes[Number(button)].animationId === animation));
        const does = async (button: number): Promise<void> => {
            const emote = `widget:${(widgets.emotesTab << 16) | button}`;
            // Clap and Salute are further down the tab than it shows at first
            await player.scroll(emote);
            await player.click(emote);
            await time.advance(1);
        };
        /** Waits for his next emote as the client sees it. */
        const next = async (): Promise<number> => {
            for (let tick = 0; tick < 30; tick++) {
                const { observations } = await time.advance(1);
                const [seen] = observations.filter(({ type, index }) => type === 'npc.animation' && index === jester);
                // Not by the button alone: the skillcape's has no movement of its own, -1
                if (seen && buttonOf(Number(seen.animation)) >= 1) {
                    return Number(seen.animation);
                }
            }
            throw new Error('He does nothing');
        };
        // His bow as he comes is not for copying
        await time.advance(8);
        const jingles = jest.spyOn(host.self.music, 'jingle');
        const wrong = await next();
        await does(buttonOf(wrong) === 1 ? 2 : 1);
        await says('You got it wrong.', 2);
        for (let score = 1; score <= 10; score++) {
            await does(buttonOf(await next()));
            await says(`You got it right! Your score: ${score}`, 2);
        }
        await says('You win!', 1);
        expect(jingles.mock.calls.map(([key]) => key)).toEqual(['rs:game_lose', 'rs:game_win']);
        expect(jingles.mock.results.map(({ value }) => value)).toEqual([true, true]);
        jingles.mockRestore();
        // pop2 as his box shuts
        expect((await host.hears(() => time.advance(4))).map(({ id }) => id)).toContain(2215);
        expect(await npc('Jacky Jester')).toBeUndefined();
        expect(await host.see(Id.jester)).toHaveLength(1);
    }, 600_000);

    it('has a fairy to find by the feel of a stone, on her own tile', async () => {
        await settle({ game: 'treasure_hunt' });
        const STONE = 'rs:magic_stone:7677';
        await host.use(Id.mushroom, 'Activate');
        await host.until(() => host.held(STONE) === 1, 20);
        await time.advance(6);
        expect(await npc('Treasure fairy')).toBeUndefined();
        await player.openTab(Tab.INVENTORY);
        const feel = async (x: number, y: number): Promise<string> => {
            host.self.teleport(new Position(x, y, GROUND_PLANE), true, true);
            await time.advance(1);
            await player.click(`item:${host.self.inventory.findIndex(STONE)}`, 'Feel');
            await time.advance(2);
            return (await host.chat()).filter(line => /hot!$|\.$|\.\.\.$|fairy!$/i.test(line)).at(-1)!;
        };
        // Tile after tile of the garden and the room
        let found = false;
        const tiles = Array.from({ length: 128 }, (_, i) => ({ x: GARDEN.x + (i % 8), y: GARDEN.y + Math.floor(i / 8) }));
        const seen = new Set<string>();
        for (const { x, y } of tiles) {
            const said = await feel(x, y);
            seen.add(said);
            if (said === "You've found the fairy!") {
                found = true;
                break;
            }
        }
        expect(found).toBe(true);
        expect([...seen]).toEqual(expect.arrayContaining(['Very hot!', 'Hot!', 'Warmer...']));
        await time.advance(1);
        expect(await npc('Treasure fairy')).toBeDefined();
        expect(host.held(STONE)).toBe(0);
    }, 600_000);

    it('has a stone of clay that cracks and shatters, a blow a click', async () => {
        await settle({ stone: 'clay_attack_stone' });
        wear(HAND, 'rs:rune_scimitar');
        const before = host.self.skills.hitpoints.exp;
        await host.use(Id.clay, 'Set-up');
        await says('You activate the stone.', 8);
        // Neither arrows nor spells
        wear(HAND, 'rs:shortbow');
        await player.click((await npc('Combat stone'))!.ref, 'Hit');
        await says('You can only use melee attacks on the stone.', 8);
        for (const rune of ['air', 'mind']) {
            host.self.giveItem({ itemId: gameId(`rs:${rune}_rune`), amount: 10 });
        }
        await player.openTab(Tab.SPELLS);
        await time.advance(1);
        await player.click(`widget:${(SPELLBOOK << 16) | 0}`);
        await player.click((await npc('Combat stone'))!.ref, 'Cast');
        await says("You can't attack this npc.", 8);
        expect(host.held('rs:mind_rune')).toBe(10);
        wear(HAND, 'rs:rune_scimitar');
        const looks = new Set<number>();
        for (let blow = 0; blow < 120 && !(await host.chat()).includes('You shatter the stone!'); blow++) {
            const stone = (await npc('Combat stone'))!;
            looks.add(stone.id!);
            await player.click(stone.ref, 'Hit');
            await time.advance(6);
        }
        expect(await host.chat()).toContain('You shatter the stone!');
        // 4097 is whole, and a slash cracks its last digit
        expect([4097, 4098, 4099, 4100].filter(id => looks.has(id)).length).toBeGreaterThan(1);
        expect((await npc('Combat stone'))?.id ?? 4096).toBe(4096);
        expect(host.self.skills.hitpoints.exp).toBe(before);
        await time.advance(6);
        expect(await npc('Combat stone')).toBeUndefined();
        expect(await host.see(Id.clay)).toHaveLength(1);
    }, 600_000);

    it('has a sphere that spells of the other element bring to white', async () => {
        await settle({ balance: 'magical_balance_1' });
        for (const rune of ['air', 'water', 'earth', 'fire', 'mind']) {
            host.self.giveItem({ itemId: gameId(`rs:${rune}_rune`), amount: 1000 });
        }
        await host.use(Id.sphere, 'Activate');
        await host.until(async () => (await npc('Elemental balance')) !== undefined, 8);
        // Red, blue, green and cyan, six of each after the white one, and the strike against each
        const AGAINST = [2, 6, 0, 4];
        for (let casts = 0; casts < 60 && !(await host.chat()).includes('You have put the sphere in perfect balance!'); casts++) {
            const sphere = (await npc('Elemental balance'))!;
            const look = sphere.id! - 4021;
            expect(look).toBeGreaterThan(0);
            await player.openTab(Tab.SPELLS);
            await time.advance(1);
            await player.click(`widget:${(SPELLBOOK << 16) | AGAINST[Math.floor((look - 1) / 6)]}`);
            await player.click(sphere.ref, 'Cast');
            await time.advance(5);
        }
        expect(await host.chat()).toContain('You have put the sphere in perfect balance!');
        await time.advance(4);
        expect(await npc('Elemental balance')).toBeUndefined();
        expect(await host.see(Id.sphere)).toHaveLength(1);
    }, 600_000);

    it('has a dartboard and a target for what one wields, and tells one with nothing to throw', async () => {
        const board = async (child: number): Promise<string | undefined> =>
            ((await player.interfaces()).widgets.walkable ?? []).find(({ id }) => id === ((BOARD << 16) | child))?.text ?? undefined;
        const shoot = async ([whole]: number[], option: string): Promise<void> => {
            // Not while the last shot sticks in it: it turns back into the whole one under the mouse
            await host.until(async () => (await host.see(whole)).length === 1);
            await host.use(whole, option);
            await time.advance(5);
        };
        await settle({ ranging_game: 'dartboard' });
        host.self.equipment.set(HAND, null);
        host.self.equipmentChanged();
        await shoot(Id.dartboard, 'Throw-at');
        expect(await host.chat()).toContain('You must wield a thrown weapon.');
        wear(HAND, 'rs:bronze_dart', 20);
        for (let shot = 1; shot <= 10; shot++) {
            // dart, and then where it lands
            const [thrown, lands] = await host.hears(() => shoot(Id.dartboard, 'Throw-at'));
            expect(thrown).toEqual({ id: 2696, delay: 0 });
            expect([943, 944]).toContain(lands.id);
            expect(await board(10)).toBe(`${shot}`);
            expect(await board(22)).toMatch(/^You (scored [123]|missed)$/);
        }
        expect(host.self.equipment.items[HAND]?.amount).toBe(10);
        expect(await board(18)).toBe('Winner!');

        await settle({ ranging_game: 'archery_target' });
        wear(HAND, 'rs:shortbow');
        wear(QUIVER, 'rs:bronze_arrow', 20);
        const before = host.self.skills.ranged.exp;
        let hits = 0;
        for (let shot = 1; shot <= 10; shot++) {
            // arrowlaunch2
            expect((await host.hears(() => shoot(Id.target, 'Shoot-at')))[0]).toEqual({ id: 2693, delay: 0 });
            const said = await board(22);
            expect(said).toMatch(/^You (scored (1|2|3|5|10)|missed)$/);
            hits += said === 'You missed' ? 0 : 1;
        }
        expect(host.self.equipment.items[QUIVER]?.amount).toBe(10);
        expect(host.self.skills.ranged.exp - before).toBe(hits * 10);
    }, 600_000);
});
