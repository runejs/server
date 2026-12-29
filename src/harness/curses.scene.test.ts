import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The curse and binding spells through the client: Confuse lowers a goblin's attack and refuses a second time;
 * Bind holds a goblin where it stands and refuses while it holds.
 */
const SPELLBOOK = 192;
const CONFUSE = 1;
const BIND = 420;
const BODY_RUNE = 559;
const WATER_RUNE = 555;
const EARTH_RUNE = 557;
const NATURE_RUNE = 561;
const RUNES = 40;

const castAt = async (player: PlayerChannel, time: Lockstep, button: number, target: string): Promise<void> => {
    await player.openTab(6);
    await time.advance(1);
    await player.click(`widget:${(SPELLBOOK << 16) | button}`);
    await player.click(target, 'Cast');
};

describe('cursing and binding a goblin', () => {
    const SEED = 47;
    const PLAYER = { x: 3222, y: 3218 };
    const GOBLIN_TILE = { x: 3222, y: 3223 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let goblinRef: string;
    let goblinIndex: number;

    const goblin = () => scene.truth().npcs.find(npc => npc.index === goblinIndex)!;
    const chat = async () => (await player.look(1)).chat.map(line => line.text);

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED });
        scene.placePlayer({
            at: PLAYER,
            skills: { magic: 25, hitpoints: 50 },
            inventory: [
                { itemId: BODY_RUNE, amount: RUNES },
                { itemId: WATER_RUNE, amount: RUNES },
                { itemId: EARTH_RUNE, amount: RUNES },
                { itemId: NATURE_RUNE, amount: RUNES },
            ],
            settings: { autoRetaliateEnabled: false },
        });
        const spawned = await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        goblinIndex = spawned.worldIndex;
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
        goblinRef = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Goblin')!.ref;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lowers the goblin attack with Confuse, and says so on a second cast', async () => {
        expect(goblin().skills.attack).toBe(1);
        // A curse can splash; cast until it takes
        for (let casts = 0; casts < 5 && goblin().skills.attack === 1; casts++) {
            await castAt(player, time, CONFUSE, goblinRef);
            await time.advance(6);
        }
        expect(goblin().skills.attack).toBe(0);

        await castAt(player, time, CONFUSE, goblinRef);
        await time.advance(2);
        expect(await chat()).toContain("Your foe's attack has already been lowered.");
    });

    it('holds the goblin with Bind, and says so while it holds', async () => {
        const until = async (isSo: () => boolean | Promise<boolean>, ticks: number): Promise<void> => {
            for (let tick = 0; tick < ticks && !(await isSo()); tick++) {
                await time.advance(1);
            }
        };
        // Until the tick in which one takes: how long it waited for the cast before it, and how many splashed, is the dice's
        for (let casts = 0; casts < 5 && !goblin().frozen; casts++) {
            await castAt(player, time, BIND, goblinRef);
            await until(() => goblin().frozen, 6);
        }
        expect(goblin().frozen).toBe(true);
        const held = goblin().position;

        // The next cast comes five ticks after it, and a goblin is held for nine
        await castAt(player, time, BIND, goblinRef);
        const REFUSED = 'Your target is already held by a magical force.';
        await until(async () => (await chat()).includes(REFUSED), 6);
        expect(await chat()).toContain(REFUSED);
        expect([goblin().frozen, goblin().position]).toEqual([true, held]);
    });
});
