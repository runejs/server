import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The crossbow, and the specials of the dragon longsword, the dragon halberd and the magic bows, each through
 * the client: the tab's special button arms it, the next swing is the special.
 */
const PLAYER = { x: 3222, y: 3218 };
const GOBLIN_TILE = { x: 3223, y: 3218 };
const COMBAT_TAB = 0;
const BRONZE_ARROW = 882;
const BRONZE_BOLT = 877;

const arm = async (player: PlayerChannel, time: Lockstep, tab: number, button: number): Promise<void> => {
    await player.openTab(COMBAT_TAB);
    await time.advance(1);
    await player.click(`widget:${(tab << 16) | button}`);
};

const attack = async (player: PlayerChannel, name: string): Promise<void> => {
    const target = (await player.look(4)).entities.find(entity => entity.type === 'npc' && entity.name === name)!;
    await player.click(target.ref, 'Attack');
};

describe('a crossbow with bronze bolts', () => {
    const CROSSBOW = 837;
    const SHOOT = 427;
    const BOLTS = 10;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 55 });
        scene.placePlayer({
            at: PLAYER,
            skills: { ranged: 40 },
            equipment: { main_hand: CROSSBOW, quiver: { itemId: BRONZE_BOLT, amount: BOLTS } },
        });
        await scene.spawnNpc('rs:goblin', { x: PLAYER.x, y: PLAYER.y + 4 });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('shoots bolts from where it stands, with the crossbow animation', async () => {
        expect((await player.animation(SHOOT)).exists).toBe(true);
        await attack(player, 'Goblin');
        const { observations } = await time.until({ observation: 'npc.hit', maxTicks: 12 });
        expect(observations.some(observation => observation.type === 'self.animation' && observation.id === SHOOT)).toBe(true);
        expect(observations.some(observation => observation.type === 'npc.hit')).toBe(true);
        expect(observations.filter(observation => observation.type === 'self.moved')).toHaveLength(0);
    });
});

describe('Cleave, the dragon longsword special', () => {
    const DRAGON_LONGSWORD = 1305;
    const TAB = 81;
    const SPECIAL_BUTTON = 10;
    const ANIMATION = 1058;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 56 });
        scene.placePlayer({ at: PLAYER, skills: { attack: 60, strength: 60 }, equipment: { main_hand: DRAGON_LONGSWORD } });
        await scene.spawnNpc('rs:goblin', GOBLIN_TILE);
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('swings the special animation on the armed blow', async () => {
        await arm(player, time, TAB, SPECIAL_BUTTON);
        await attack(player, 'Goblin');
        const { observations } = await time.until({ observation: 'self.animation', where: { id: ANIMATION }, maxTicks: 8 });
        expect(observations.some(observation => observation.type === 'self.animation' && observation.id === ANIMATION)).toBe(true);
        expect((await player.varp(300)).value).toBe(750);
    });
});

describe('Sweep, the dragon halberd special, on a scorpion', () => {
    const DRAGON_HALBERD = 3204;
    const TAB = 84;
    const SPECIAL_BUTTON = 8;
    const ANIMATION = 1203;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 57 });
        scene.placePlayer({ at: PLAYER, skills: { attack: 60, strength: 60, hitpoints: 50 }, equipment: { main_hand: DRAGON_HALBERD } });
        await scene.spawnNpc('rs:scorpion', { x: PLAYER.x + 2, y: PLAYER.y });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('strikes a two-tile creature twice in one swing', async () => {
        await arm(player, time, TAB, SPECIAL_BUTTON);
        await attack(player, 'Scorpion');
        const swing = await time.until({ observation: 'self.animation', where: { id: ANIMATION }, maxTicks: 10 });
        const after = (await time.advance(3)).observations;
        const hits = [...swing.observations, ...after].filter(observation => observation.type === 'npc.hit');
        expect(hits.length).toBeGreaterThanOrEqual(2);
        expect((await player.varp(300)).value).toBe(700);
    });
});

describe('the magic bows', () => {
    const MAGIC_SHORTBOW = 861;
    const TAB = 77;
    const SPECIAL_BUTTON = 8;
    const SNAPSHOT_ANIMATION = 1074;
    const ARROWS = 20;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 58 });
        scene.placePlayer({
            at: PLAYER,
            skills: { ranged: 60, hitpoints: 50 },
            equipment: { main_hand: MAGIC_SHORTBOW, quiver: { itemId: BRONZE_ARROW, amount: ARROWS } },
        });
        await scene.spawnNpc('rs:goblin', { x: PLAYER.x, y: PLAYER.y + 3 });
        const begun = await scene.begin();
        player = begun.player;
        time = begun.time;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('Snapshot looses two arrows in one draw', async () => {
        await arm(player, time, TAB, SPECIAL_BUTTON);
        await attack(player, 'Goblin');
        const swing = await time.until({ observation: 'self.animation', where: { id: SNAPSHOT_ANIMATION }, maxTicks: 10 });
        expect(swing.observations.some(observation => observation.type === 'self.animation' && observation.id === SNAPSHOT_ANIMATION)).toBe(
            true,
        );
        // Both arrows land three tiles off at +3 (a shot's processing tick); the goblin shows the second a tick later, one
        // hit a tick on an NPC as ours draws them (plans/server/review/combat-hits.md row 5)
        const after = (await time.advance(4)).observations;
        const hits = [...swing.observations, ...after].filter(observation => observation.type === 'npc.hit');
        expect(hits.length).toBeGreaterThanOrEqual(2);
        expect((await player.varp(300)).value).toBe(450);
    });
});
