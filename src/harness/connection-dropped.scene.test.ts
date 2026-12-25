import { widgets } from '@engine/config/config-handler';
import { actionHookMap } from '@engine/plugins/loader';
import { type Player, holdLostPlayers } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { activatePrayer, prayers } from '@plugins/combat/prayer/prayers';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * A character that stays in the world while its client's connection is down, and is not where it was when the client is back: the client
 * has kept the map, the people and the things it knew, and is shown those that are there now.
 */
describe('a client that comes back to a character it lost', () => {
    const START = { x: 3222, y: 3218 };
    /** Falador's square, so far off that nothing of the first map is in it. */
    const FALADOR = new Position(2965, 3380, 0);
    const COINS = 995;
    const LOBSTER = 379;
    const BONES = 526;
    const SWORD = 1277;
    const COMBAT_TAB = 0;
    /** The flour in the mill's bin, which nothing here fills. */
    const VARP = 695;
    const WITHIN = 12;
    /** How far off the client is shown people: fifteen tiles, and one they may have walked since. */
    const IN_VIEW = 16;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const self = (): Player => scene.world.findPlayer(scene.username)!;
    const peopleSeen = async () => {
        const { entities } = await player.look(WITHIN);
        return {
            npcs: entities.flatMap(({ type, index }) => (type === 'npc' ? [index!] : [])).sort((a, b) => a - b),
            players: entities.flatMap(({ type, name }) => (type === 'player' ? [name!.toLowerCase().replace(' ', '_')] : [])),
        };
    };
    /** Whom the server takes the client to know, all of them in the world and near: the client counts on the same list, or loses its way in it. */
    const npcsThere = (): number[] => {
        const { position, trackedNpcs } = self();
        for (const npc of trackedNpcs) {
            const { x, y, level } = npc.position;
            expect([npc.exists, level]).toEqual([true, position.level]);
            expect(Math.max(Math.abs(x - position.x), Math.abs(y - position.y))).toBeLessThanOrEqual(IN_VIEW);
        }
        return trackedNpcs.map(({ worldIndex }) => worldIndex).sort((a, b) => a - b);
    };
    const itemsSeen = async (): Promise<number[]> => (await player.look(WITHIN)).groundItems.map(({ id }) => id);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 83, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: START, skills: { hitpoints: 60, prayer: 60, attack: 40 }, inventory: [LOBSTER, SWORD] });
        scene.placeSecondPlayer({ at: { x: FALADOR.x + 2, y: FALADOR.y } });
        ({ player, time } = await scene.begin());
        await time.advance(3);
        holdLostPlayers('scene', { keeps: () => true });
    }, 240_000);

    afterAll(async () => {
        holdLostPlayers('scene', { keeps: () => false });
        await scene?.destroy();
    });

    it('has the map, the people and the things of where it was taken as the connection dropped', async () => {
        const before = await peopleSeen();
        expect(before.npcs.length).toBeGreaterThan(0);
        await scene.dropConnection(time, async tick => {
            self().teleport(FALADOR.copy());
            self().instance.spawnWorldItem({ itemId: COINS, amount: 5 }, new Position(FALADOR.x, FALADOR.y + 1, 0));
            await tick(4);
        });
        await time.advance(3);
        expect((await player.look(0)).self.position).toMatchObject({ x: FALADOR.x, y: FALADOR.y });
        const people = await peopleSeen();
        expect(people.npcs).toEqual(npcsThere());
        expect(people.npcs.filter(index => before.npcs.includes(index))).toEqual([]);
        expect(people.players).toContain(scene.secondUsername);
        expect(await itemsSeen()).toContain(COINS);
        // And it walks there as anywhere
        await player.walkTo(FALADOR.x, FALADOR.y + 3);
        await time.advance(5);
        expect([self().position.x, self().position.y]).toEqual([FALADOR.x, FALADOR.y + 3]);
        expect((await player.look(0)).self.position).toMatchObject({ x: FALADOR.x, y: FALADOR.y + 3 });
    }, 240_000);

    it('has who came and went meanwhile, where it stood all the time', async () => {
        const { instance, position } = self();
        await scene.dropConnection(time, async tick => {
            const gone = scene.world.npcList.find(npc => npc?.exists && npc.worldIndex === npcsThere()[0]);
            if (gone) {
                scene.world.deregisterNpc(gone);
            }
            await scene.world.spawnNpc('rs:man', new Position(position.x + 1, position.y, 0), 'SOUTH', 0, null, { respawn: false });
            instance.spawnWorldItem({ itemId: COINS, amount: 7 }, new Position(position.x + 1, position.y, 0));
            await tick(4);
        });
        await time.advance(3);
        expect((await peopleSeen()).npcs).toEqual(npcsThere());
        expect((await itemsSeen()).filter(id => id === COINS)).toHaveLength(2);
    }, 240_000);

    it('has it all too when the connection was lost again before anything was said to it', async () => {
        const { inventory } = self();
        const bones = () => self().giveItem(BONES);
        await scene.dropConnection(time, async tick => {
            self().teleport(new Position(START.x, START.y, 0));
            bones();
            await tick(3);
        });
        await scene.dropConnection(time, async tick => {
            bones();
            await tick(3);
        });
        await scene.dropConnection(time, async () => undefined);
        await time.advance(3);
        const seen = await player.look(0);
        expect(seen.self.position).toMatchObject(START);
        expect((await peopleSeen()).npcs).toEqual(npcsThere());
        expect(seen.inventory.filter(({ id }) => id === BONES)).toHaveLength(2);
        expect(inventory.amount(BONES)).toBe(2);
    }, 240_000);

    it('has the windows an encounter has up: the one that was, and one that came meanwhile', async () => {
        const shown = async () => (await player.look(0)).interfaces.screen;
        const encounter = self().lock.hold('encounter');
        const open = (widgetId: number) => self().interfaceState.openWidget(widgetId, { slot: 'screen' });
        try {
            open(widgets.questReward);
            await time.advance(1);
            await scene.dropConnection(time, tick => tick(3));
            await time.advance(2);
            expect(await shown()).toBe(widgets.questReward);
            await scene.dropConnection(time, async tick => {
                open(widgets.questJournal);
                await tick(3);
            });
            await time.advance(2);
            expect(await shown()).toBe(widgets.questJournal);
            expect(self().interfaceState.widgetOpen('screen', widgets.questJournal)).toBe(true);
            self().interfaceState.closeAllSlots();
            await time.advance(1);
            expect(await shown()).toBeNull();
        } finally {
            encounter.release();
        }
    }, 240_000);

    it('has all of its own state as the server has it, and is not greeted again', async () => {
        const PROTECT_FROM_MELEE = prayers.find(({ key }) => key === 'protect_from_melee')!;
        const greetings = async () => (await player.look(0)).chat.filter(({ text }) => text.startsWith('Welcome to RuneJS')).length;
        const before = await player.look(0);
        const greeted = await greetings();
        let logins = 0;
        const counted = { type: 'player_init' as const, handler: () => void logins++ };
        actionHookMap.player_init!.push(counted);
        await scene.dropConnection(time, async tick => {
            const lost = self();
            lost.skills.setHitpoints(40);
            lost.removeFirstItem(LOBSTER);
            lost.skills.setHitpoints(52);
            lost.equipItem(SWORD, lost.inventory.findIndex(SWORD), 'main_hand');
            lost.skills.addExp('attack', 200_000);
            lost.setRunEnergy(3_300);
            lost.outgoingPackets.updateClientConfig(VARP, 1);
            expect(activatePrayer(lost, PROTECT_FROM_MELEE)).toBe(true);
            await tick(4);
        });
        actionHookMap.player_init = actionHookMap.player_init!.filter(hook => hook !== counted);
        await time.advance(3);

        const { inventory, skills, self: own, interfaces } = await player.look(0);
        const truth = scene.truth().player;
        expect(inventory.map(({ slot, id, amount }) => ({ slot, itemId: id, amount }))).toEqual(truth.inventory);
        expect(inventory.length).toBe(before.inventory.length - 2);
        // The harness reads no Construction from the client
        const { construction, ...readable } = truth.skills;
        for (const [name, { level, exp }] of Object.entries(readable)) {
            expect([name, skills[name].level, skills[name].xp]).toEqual([name, level, Math.floor(exp)]);
        }
        expect(skills.attack.baseLevel).toBeGreaterThan(before.skills.attack.baseLevel);
        expect(own.headIcon).not.toBeNull();
        expect(interfaces.tabs[COMBAT_TAB]).toBe(self().sidebarWidget(COMBAT_TAB));
        expect(interfaces.tabs[COMBAT_TAB]).not.toBe(before.interfaces.tabs[COMBAT_TAB]);
        expect((await player.varp(VARP)).value).toBe(1);
        expect((await player.varp(PROTECT_FROM_MELEE.varp)).value).toBe(1);
        expect([await greetings(), logins]).toEqual([greeted, 0]);
    }, 240_000);
});
