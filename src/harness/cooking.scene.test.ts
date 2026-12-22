import { findItem } from '@engine/config/config-handler';
import { Skill } from '@engine/world/actor/skills';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

const id = (key: string) => findItem(key)!.gameId;
const FIRE = 2732;
// Two tiles long, used from its east side: the player walks round to it
const RANGE = 2728;
const LUMBRIDGE_RANGE = 114;
/** "How many would you like to cook?" and its All. */
const HOW_MANY = 307;
const ALL = 3;

/** Uses inventory slot `slot` on the object `target`, as a player does: Use, then the object's Use row. */
const useOn = async (player: PlayerChannel, time: Lockstep, slot: number, target: string): Promise<void> => {
    await player.openTab(3);
    await time.advance(1);
    await player.click(`item:${slot}`, 'Use');
    await time.advance(1);
    const row = (await player.menuFor(target)).menu.find(each => each.option.startsWith('Use'))!;
    await player.click(target, row.option);
};

const chat = async (player: PlayerChannel): Promise<string[]> => (await player.look()).chat.map(line => line.text);
const chatbox = async (player: PlayerChannel): Promise<string[]> =>
    ((await player.interfaces()).widgets.chatbox ?? []).filter(widget => widget.text && widget.visible).map(widget => widget.text!);

/**
 * Cooking on fires and ranges, as Witch's Potion and Cook's Assistant need it: a raw food used on a fire is cooked
 * (or burnt) with the fire's animation and the cooking experience; a food that needs an oven, or a higher level, is
 * refused with the game's reason; cooked meat burns on purpose; several raw foods on a range ask how many, and All
 * cooks them one after another.
 */
describe('cooking on fires and ranges', () => {
    const AT = { x: 3222, y: 3218 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const held = (key: string) => self().inventory.items.filter(item => item?.itemId === id(key)).length;
    const fire = `object:${FIRE}@${AT.x + 1},${AT.y}`;
    const range = `object:${RANGE}@${AT.x},${AT.y + 1}`;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 31 });
        scene.placePlayer({
            at: AT,
            skills: { cooking: 99 },
            inventory: [id('rs:raw_shrimp'), id('rs:bread_dough'), id('rs:raw_swordfish'), id('rs:cooked_meat')],
        });
        scene.spawnObject({ id: FIRE, at: { x: AT.x + 1, y: AT.y } });
        scene.spawnObject({ id: RANGE, at: { x: AT.x, y: AT.y + 1 }, type: 10 });
        ({ player, time } = await scene.begin());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('cooks a raw shrimp on a fire, with the fire animation and 30 experience', async () => {
        const before = self().skills.get(Skill.COOKING).exp;
        await useOn(player, time, 0, fire);
        const seen: Observation[] = [];
        for (let tick = 0; tick < 6 && held('rs:shrimps') === 0; tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(held('rs:raw_shrimp')).toBe(0);
        expect(held('rs:shrimps')).toBe(1);
        expect(self().skills.get(Skill.COOKING).exp - before).toBe(30);
        expect(seen.some(observation => observation.type === 'self.animation' && observation.id === 897)).toBe(true);
        // Only the result is said, as recorded (cap559, cap1102)
        const lines = await chat(player);
        expect(lines).toContain('You successfully cook some shrimps.');
        expect(lines.filter(line => /on the fire|on the stove|nicely cooked/.test(line))).toEqual([]);
    });

    it('refuses bread dough on a fire: it needs an oven', async () => {
        await useOn(player, time, self().inventory.findIndex(id('rs:bread_dough')), fire);
        await time.advance(3);
        expect(await chatbox(player)).toEqual(expect.arrayContaining(['You need a proper oven to cook that.']));
        expect(held('rs:bread_dough')).toBe(1);
        await player.click('widget:continue', 'Continue').catch(() => undefined);
        await time.advance(1);
    });

    it('burns cooked meat on purpose, for the witch', async () => {
        await useOn(player, time, self().inventory.findIndex(id('rs:cooked_meat')), fire);
        for (let tick = 0; tick < 6 && held('rs:burnt_meat') === 0; tick++) {
            await time.advance(1);
        }
        expect(held('rs:cooked_meat')).toBe(0);
        expect(held('rs:burnt_meat')).toBe(1);
        expect(await chat(player)).toContain('You deliberately burn the nicely cooked meat.');
    });

    it('refuses a swordfish to a cook below level 45', async () => {
        self().skills.setLevel(Skill.COOKING, 44);
        await useOn(player, time, self().inventory.findIndex(id('rs:raw_swordfish')), fire);
        await time.advance(3);
        expect(await chatbox(player)).toEqual(expect.arrayContaining(['You need a Cooking level of 45 to cook a swordfish.']));
        expect(held('rs:raw_swordfish')).toBe(1);
    });

    it('asks how many of several raw foods to cook on a range, and cooks them all', async () => {
        self().skills.setLevel(Skill.COOKING, 1);
        for (let shrimp = 0; shrimp < 5; shrimp++) {
            self().giveItem(id('rs:raw_shrimp'));
        }
        await time.advance(1);
        const before = self().skills.get(Skill.COOKING).exp;
        await useOn(player, time, self().inventory.findIndex(id('rs:raw_shrimp')), range);
        // The box opens the tick after the player has walked round to the range's open side
        for (let tick = 0; tick < 10 && (await player.look(0)).interfaces.dialogue !== HOW_MANY; tick++) {
            await time.advance(1);
        }
        expect((await player.look(0)).interfaces.dialogue).toBe(HOW_MANY);
        // When each shrimp goes on (its animation) and comes off (the raw one taken), by the world's tick
        const on: number[] = [];
        const off: number[] = [];
        const at = () => scene.world.currentTick;
        const animation = jest.spyOn(self(), 'playAnimation');
        const remove = jest.spyOn(self(), 'removeFirstItem');
        animation.mockImplementation(function (this: unknown, ...args) {
            on.push(at());
            return (jest.requireActual('@engine/world/actor/player/player').Player.prototype.playAnimation as Function).apply(self(), args);
        });
        remove.mockImplementation(function (this: unknown, ...args) {
            off.push(at());
            return (jest.requireActual('@engine/world/actor/player/player').Player.prototype.removeFirstItem as Function).apply(
                self(),
                args,
            );
        });
        // The tick the choice is played in: the one the box closes in
        let chosen = -1;
        void self()
            .interfaceState.widgetClosed('chatbox')
            .then(() => {
                chosen = at();
            });
        const seen: Observation[] = [];
        try {
            await player.click(`widget:${(HOW_MANY << 16) | ALL}`, 'Cook All');
            for (let tick = 0; tick < 30 && held('rs:raw_shrimp') > 0; tick++) {
                seen.push(...(await time.advance(1)).observations);
            }
            await time.advance(2);
        } finally {
            animation.mockRestore();
            remove.mockRestore();
        }
        // The first goes on at the choice and comes off a tick later, as one used on its own does; the next goes on
        // four ticks after the last
        expect(on.slice(0, 2).map(tick => tick - chosen)).toEqual([0, 4]);
        expect(off.slice(0, 2).map(tick => tick - chosen)).toEqual([1, 5]);
        const cooked = held('rs:shrimps') - 1;
        const burnt = held('rs:burnt_shrimp');
        expect(held('rs:raw_shrimp')).toBe(0);
        expect(cooked + burnt).toBe(5);
        expect(self().skills.get(Skill.COOKING).exp - before).toBe(30 * cooked);
        expect(seen.some(observation => observation.type === 'self.animation' && observation.id === 896)).toBe(true);
    });
});

/**
 * The Lumbridge Castle range is the cook's: before Cook's Assistant he will not have it used; after, it cooks, and
 * burns less than other ranges.
 */
describe.each([
    ["before Cook's Assistant", 1, false],
    ["after Cook's Assistant", 'complete', true],
] as const)('the Lumbridge range %s', (_, progress, lent) => {
    const AT = { x: 3208, y: 3213 };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let rangeRef: string | undefined;
    let said: string[] = [];
    let shrimps = 0;
    const self = () => scene.world.findPlayer(scene.username)!;

    beforeAll(async () => {
        // The cook who refuses it is one of the world's own NPCs
        scene = await Scene.create({ seed: 33, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: AT,
            skills: { cooking: 99 },
            inventory: [id('rs:raw_shrimp')],
            quests: { 'rs:cooks_assistant': progress },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        rangeRef = (await player.look(8)).entities.find(entity => entity.type === 'object' && entity.id === LUMBRIDGE_RANGE)?.ref;
        await useOn(player, time, 0, rangeRef!);
        for (let tick = 0; tick < 12; tick++) {
            await time.advance(1);
            said = [...said, ...(await chatbox(player))];
        }
        shrimps = self().inventory.items.filter(item => item?.itemId === id('rs:shrimps')).length;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it(lent ? 'cooks on it' : 'is refused it by the cook', () => {
        expect(rangeRef).toBeDefined();
        if (lent) {
            expect(shrimps).toBe(1);
        } else {
            expect(said).toEqual(expect.arrayContaining(['Hey! Who said you could use that?']));
            expect(shrimps).toBe(0);
        }
    });
});
