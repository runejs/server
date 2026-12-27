import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { restoreStats } from '@plugins/combat/core/effects';
import { turnOn } from '@plugins/combat/core/turn-on';
import type { Observation } from './clock';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * What monsters cast, as the client shows it (plans/server/review/what-monsters-cast.md): each set upon a player in the open who does not
 * strike back, one after another.
 */
const AT = { x: 3222, y: 3218 };
const SPLASH = 85;
/** human_block_1 for a blow of nothing on a bare body; human_hit2 to _4 for one that hurts. */
const PLAYER_CRIES = [511, 514, 515, 516];

describe('what monsters cast', () => {
    let scene: Scene;
    let time: Lockstep;
    let self: () => Player;
    let here: Npc | null = null;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 611 });
        // Little Magic, so that spells land
        scene.placePlayer({
            at: AT,
            skills: { hitpoints: 99, attack: 60, strength: 60, defence: 60 },
            settings: { autoRetaliateEnabled: false },
        });
        ({ time } = await scene.begin());
        self = () => scene.world.findPlayer(scene.username)!;
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    /** What is seen while the monster fights for so many ticks, kept alive and the player with it, and lowered levels as they are. */
    const fought = async (key: string, ticks: number, away = 1, begins = (_: Npc): void => undefined) => {
        const player = self();
        restoreStats(player);
        const at = new Position(player.position.x + away, player.position.y, 0);
        const npc = await scene.world.spawnNpc(key, at, 'WEST', 0, null, { respawn: false });
        here = npc;
        begins(npc);
        turnOn(npc, player);
        const seen: Observation[] = [];
        // As low as they went: a point a minute comes back by itself
        const lowest = { attack: Number.POSITIVE_INFINITY, defence: Number.POSITIVE_INFINITY };
        for (let tick = 0; tick < ticks; tick++) {
            seen.push(...(await time.advance(1)).observations);
            setHitpoints(player, 99);
            for (const skill of ['attack', 'defence'] as const) {
                lowest[skill] = Math.min(lowest[skill], player.skills.getLevel(skill));
            }
        }
        const of = (type: string) => seen.filter(observation => observation.type === type);
        return {
            npc,
            lowest,
            casts: of('npc.animation')
                .filter(({ index }) => index === npc.worldIndex)
                .map(({ animation }) => Number(animation)),
            on: of('self.graphic').map(({ id }) => Number(id)),
            told: of('message.ReceiveChatboxMessage').map(({ message }) => String(message)),
            says: of('npc.chat')
                .filter(({ index }) => index === npc.worldIndex)
                .map(({ text }) => String(text)),
            flies: of('message.CreateProjectile').length,
            splats: of('self.hit').map(({ tick }) => tick),
            cries: of('message.PlaySound')
                .filter(({ soundId }) => PLAYER_CRIES.includes(Number(soundId)))
                .map(({ tick, delay }) => ({ tick, delay: Number(delay) })),
        };
    };
    // Whatever became of its test: one who stays keeps the next off the player
    afterEach(async () => {
        if (here?.exists) {
            here.despawn();
        }
        await time.advance(10);
    });

    it('a gnome shoots from where it stands', async () => {
        const gnome = await fought('rs:gnome', 12, 5);
        expect(gnome.casts).toContain(190);
        expect(gnome.flies).toBeGreaterThan(1);
        expect(gnome.npc.position.x - self().position.x).toBe(5);
    }, 120_000);

    it('a Monk of Zamorak zaps between his punches, and nothing flies or splashes', async () => {
        const monk = await fought('rs:monk_of_zamorak', 160);
        expect(monk.casts).toEqual(expect.arrayContaining([422, 707]));
        expect([monk.on, monk.flies]).toEqual([[], 0]);
        // The zap is struck and shown in the tick it is made, and cried at in it too; one that takes nothing is neither seen nor heard
        expect(monk.cries).toEqual(monk.splats.map(tick => ({ tick, delay: 20 })));
    }, 120_000);

    it('a catablepon breathes with its bite, again and again, and weakens each time', async () => {
        const catablepon = await fought('rs:catablepon:4398', 80);
        expect(catablepon.casts).toContain(4272);
        expect(catablepon.told.filter(line => line === 'You feel weakened.').length).toBeGreaterThan(1);
        expect(self().skills.getLevel('strength')).toBeLessThan(60 - 4);
        // One cry a turn, the bite's, and none for the breath: 15 of 15 recorded (OSRS cap75, cap1723)
        expect(catablepon.cries).toEqual(catablepon.splats.map(tick => ({ tick, delay: 20 })));
    }, 120_000);

    it('Ahrim curses one who is cursed, and it splashes', async () => {
        const ahrim = await fought('rs:ahrim_the_blighted', 360);
        expect(ahrim.casts).toEqual(expect.arrayContaining([1163, 1164, 1165, 1167]));
        expect(ahrim.on).toContain(SPLASH);
        // Confuse and Curse took once each and no more; what his aura takes of Strength, without a word, may leave Weaken nothing to do
        expect(ahrim.told.filter(line => line === 'You feel confused.')).toHaveLength(1);
        expect(ahrim.told).toContain('You feel weakened.');
        for (const lowered of [ahrim.lowest.attack, ahrim.lowest.defence]) {
            expect(lowered).toBeGreaterThanOrEqual(56);
            expect(lowered).toBeLessThan(60);
        }
    }, 180_000);

    it('a chaos druid holds from afar, lowers Attack, and comes up to punch', async () => {
        const druid = await fought('rs:chaos_druid', 80, 6);
        expect(druid.casts[0]).toBe(710);
        expect(druid.casts).toContain(422);
        expect(druid.told).toContain('You feel confused.');
        expect(Math.abs(druid.npc.position.x - self().position.x)).toBeLessThanOrEqual(1);
    }, 120_000);

    it('a druid casts Entangle and punches', async () => {
        const druid = await fought('rs:druid', 120, 6);
        expect(druid.casts).toEqual(expect.arrayContaining([422, 710]));
    }, 120_000);

    it('the Fire Wizard weakens too, and strikes on while it lasts', async () => {
        const wizard = await fought('rs:fire_wizard', 60, 5);
        expect(wizard.casts).toEqual(expect.arrayContaining([1162, 1164]));
        expect(wizard.told.filter(line => line === 'You feel weakened.')).toHaveLength(1);
    }, 120_000);

    it('a gnome woman shoots from beside', async () => {
        const gnome = await fought('rs:gnome_woman', 20, 5);
        expect(gnome.casts).toContain(190);
        expect(gnome.flies).toBeGreaterThan(1);
        expect(gnome.npc.position.x - self().position.x).toBe(1);
    }, 120_000);

    it.each([
        ['the monastery', 'rs:monk:803'],
        ['Entrana', 'rs:monk'],
    ])(
        'a monk of %s heals himself',
        async (_, key) => {
            const monk = await fought(key, 60, 1, npc => {
                combatStateOf(npc).maxHitpoints = hitpointsOf(npc);
                setHitpoints(npc, 5);
            });
            expect(monk.casts).toEqual(expect.arrayContaining([422, 709]));
            expect(hitpointsOf(monk.npc)).toBeGreaterThan(5);
        },
        120_000,
    );

    it('a highwayman calls out once, and strikes from beside', async () => {
        const highwayman = await fought('rs:highwayman', 30, 5);
        expect(highwayman.says).toEqual(['Stand and deliver!']);
        expect(highwayman.casts).toContain(386);
        expect(Math.abs(highwayman.npc.position.x - self().position.x)).toBeLessThanOrEqual(1);
    }, 120_000);

    it('a Necromancer curses and calls up a zombie, which sets upon the player and is gone after 200 ticks', async () => {
        // By the tower, where more than one may set upon a player, as in Lumbridge they may not
        self().teleport(new Position(2670, 3240, 0));
        await time.advance(3);
        const necromancer = await fought('rs:necromancer', 160);
        expect(necromancer.casts).toEqual(expect.arrayContaining([422, 718]));
        const zombies = () => scene.world.npcList.filter(npc => npc?.exists && npc.key === 'rs:summoned_zombie');
        expect(zombies().length).toBeGreaterThan(0);
        expect(combatStateOf(zombies()[0]!).target).toBe(self());
        necromancer.npc.despawn();
        for (let tick = 0; tick < 200; tick++) {
            await time.advance(1);
            setHitpoints(self(), 99);
        }
        expect(zombies()).toHaveLength(0);
    }, 300_000);
});
