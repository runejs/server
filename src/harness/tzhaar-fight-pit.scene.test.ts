import { gameId } from '@engine/config/item-keys';
import { getVarbitMorphIndex } from '@engine/util/varbits';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { combatStateOf, hitpointsOf, isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { currentChampion, isInPitFight } from '@plugins/minigames/tzhaar/fight-pit';
import { inPit, inWaitingRoom } from '@plugins/minigames/tzhaar/pit-places';
import { isViewing } from '@plugins/minigames/tzhaar/viewing-orb';
import { mayBeVisited } from '@plugins/random-events/core/events';
import { filestore } from '@server/game/game-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';

/**
 * The TzHaar Fight Pit (minigames/tzhaar/fight-pit.ts) between two clients: Jagex's manual, article 1990, and two films of March 2007.
 * Each comes in by the vent door from the city; what the screens say is read off the clients. One world for all of it, as the pit is one
 * for everybody: its round, its pause and its champion go on from one test to the next.
 */
const BY_THE_DOOR = [
    { x: 2399, y: 5178 },
    { x: 2398, y: 5178 },
];
const [DOOR_TO_PIT, DOOR_TO_CITY] = [9368, 9369];
const [ORB, ORB_SCREEN, STOP_VIEWING, ROCK] = [9391, 374, 5, 2626];
const SWORD = 1277;
const OVERLAY = 373;
/** The count of foes as the overlay has it: the client puts the number in as it draws, and "You're the Winner!" at none. */
const FOES = 'Foes Remaining: %1';
const FOES_VARP = 560;
/** Which view of the orb the client has, and that one is a rock. */
const [VIEW_VARBIT, MORPHED_VARBIT] = [1050, 996];
const RED_SKULL = 1;
const SIGNAL_AFTER = 51;
const PAUSE = 50;
const SKILLS = { attack: 60, strength: 60, defence: 40, hitpoints: 60, prayer: 43 };

describe('the TzHaar Fight Pit', () => {
    let scene: Scene;
    let time: Lockstep;
    let first: PlayerChannel;
    let second: PlayerChannel;
    const one = (): Player => scene.world.findPlayer(scene.username)!;
    const two = (): Player => scene.world.findPlayer(scene.secondUsername)!;
    const at = ({ position }: Player): number[] => [position.x, position.y];
    const tokkul = (player: Player): number => player.inventory.amount(gameId('rs:tokkul'));
    const chat = async (channel: PlayerChannel): Promise<string[]> => (await channel.look(1)).chat.map(({ text }) => text);

    /** What the client shows of a screen, or in the chatbox. */
    const shown = async (channel: PlayerChannel, where: 'chatbox' | typeof OVERLAY): Promise<string[]> =>
        Object.values((await channel.interfaces()).widgets)
            .flatMap(widgets => widgets ?? [])
            .filter(({ text, visible, id }) => text && visible && (where === 'chatbox' || id >> 16 === where))
            .map(({ text }) => text!);

    const varbit = async (varbitId: number): Promise<number> => {
        const { index } = filestore.configStore.varbitStore.getVarbit(varbitId)!;
        return getVarbitMorphIndex(varbitId, { [index]: (await first.varp(index)).value });
    };
    const views = async (): Promise<number[]> => [await varbit(VIEW_VARBIT), await varbit(MORPHED_VARBIT)];
    const foes = async (channel: PlayerChannel): Promise<number> => (await channel.varp(FOES_VARP)).value;

    const pass = async (channel: PlayerChannel, door: number, done: () => boolean): Promise<void> => {
        const vent = (await channel.look(8)).entities.find(({ type, id }) => type === 'object' && id === door)!;
        await channel.click(vent.ref, 'Pass');
        for (let tick = 0; tick < 12 && !done(); tick++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const enter = (channel: PlayerChannel, player: () => Player): Promise<void> =>
        pass(channel, DOOR_TO_CITY, () => inWaitingRoom(player()) || inPit(player()));
    const until = async (done: () => boolean, ticks: number): Promise<number> => {
        for (let tick = 0; tick < ticks && !done(); tick++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
        return scene.world.currentTick;
    };
    const fell = async (player: Player, by: Player): Promise<void> => {
        dealDamage(player, { damage: 5000, source: by });
        await until(() => !isInPitFight(player), 10);
        await time.advance(1);
    };
    const attackOn = async (channel: PlayerChannel, name: string): Promise<boolean> => {
        const other = (await channel.look(20)).entities.find(
            entity => entity.type === 'player' && entity.name?.toLowerCase() === name.toLowerCase(),
        )!;
        return (await channel.menuFor(other.ref)).options.includes('Attack');
    };
    /** Sets the one beside the other, as the pit sets them down anywhere. */
    const meet = async (): Promise<void> => {
        one().teleport(two().position.copy());
        await time.advance(2);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 973 });
        const placement = { skills: SKILLS, settings: { autoRetaliateEnabled: false } };
        scene.placePlayer({ at: BY_THE_DOOR[0], ...placement });
        scene.placeSecondPlayer({ at: BY_THE_DOOR[1], ...placement });
        const begun = await scene.begin();
        ({ player: first, time } = begun);
        second = begun.second!;
    }, 240_000);

    /** Both back in the city with a sword and no more, whatever became of them, and the pause after a round over. */
    beforeEach(async () => {
        for (const [index, player] of [one(), two()].entries()) {
            const { x, y } = BY_THE_DOOR[index];
            player.teleport(new Position(x, y, 0));
        }
        await time.advance(PAUSE + 2);
        for (const player of [one(), two()]) {
            player.inventory.items.forEach((_, slot) => player.inventory.set(slot, slot === 0 ? { itemId: SWORD, amount: 1 } : null));
            player.skills.setLevel('hitpoints', SKILLS.hitpoints);
        }
        await time.advance(1);
        expect([isInPitFight(one()), isInPitFight(two())]).toEqual([false, false]);
    }, 120_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it('takes in two who wait, holds them to the signal, and crowns the last who stands', async () => {
        await enter(first, one);
        await time.advance(10);
        // One alone waits
        expect(inWaitingRoom(one())).toBe(true);
        // A random event may come to one who waits, and to nobody in a round (MR-90)
        expect(mayBeVisited(one())).toBe(true);

        await enter(second, two);
        const gathered = await until(() => isInPitFight(one()) && isInPitFight(two()), 4);
        expect([inPit(one()), inPit(two())]).toEqual([true, true]);
        expect([mayBeVisited(one()), mayBeVisited(two())]).toEqual([false, false]);
        expect(at(one())).not.toEqual(at(two()));
        await time.advance(1);
        expect((await shown(first, 'chatbox')).join(' ')).toContain('Wait for my signal before fighting.');
        expect(await shown(first, OVERLAY)).toEqual(['Current Champion: TzHaar-Xil-Huz']);

        await meet();
        expect(await attackOn(first, scene.secondUsername)).toBe(true);
        const them = (await first.look(3)).entities.find(({ type, name }) => type === 'player' && name)!;
        await first.click(them.ref, 'Attack');
        await time.advance(3);
        expect(combatStateOf(one()).target).toBeNull();
        expect(await chat(first)).toContain("The fight hasn't started yet.");

        await time.advance(gathered + SIGNAL_AFTER - scene.world.currentTick + 1);
        expect((await shown(second, 'chatbox')).join(' ')).toContain('FIGHT!');
        expect(await shown(second, OVERLAY)).toEqual(['Current Champion: TzHaar-Xil-Huz', FOES]);
        expect(await foes(second)).toBe(1);

        await first.click((await first.look(3)).entities.find(({ type, name }) => type === 'player' && name)!.ref, 'Attack');
        await time.advance(3);
        expect(combatStateOf(one()).target).toBe(two());
        // No white skull for it
        expect(one().savedMetadata.skullTicks ?? 0).toBe(0);

        const worth = two().skills.getCombatLevel();
        await fell(two(), one());
        expect(inWaitingRoom(two())).toBe(true);
        expect(two().inventory.has(SWORD)).toBe(true);
        const said = await chat(second);
        expect(said).toContain('You have been defeated!');
        expect(said.filter(line => /you are dead/i.test(line))).toEqual([]);
        expect(await shown(second, OVERLAY)).toEqual([]);

        expect(currentChampion()).toMatch(/^JalYt-Ket-/);
        expect(await shown(first, OVERLAY)).toEqual([`Current Champion: ${currentChampion()}`, FOES]);
        expect(await foes(first)).toBe(0);
        expect(one().skullIcon).toBe(RED_SKULL);
        expect(tokkul(one())).toBe(0);

        // Out through the fire wall, and paid
        one().teleport(one().position.copy().setX(2399).setY(5166));
        await time.advance(2);
        await pass(first, DOOR_TO_PIT, () => inWaitingRoom(one()));
        await time.advance(3);
        expect(tokkul(one())).toBe(worth);
        expect(await shown(first, OVERLAY)).toEqual([]);
        expect(await attackOn(first, scene.secondUsername)).toBe(false);
    }, 300_000);

    it('keeps a champion who stays for the next round, and counts nobody who walks out of it', async () => {
        await enter(first, one);
        await enter(second, two);
        await until(() => isInPitFight(one()) && isInPitFight(two()), 4);
        await time.advance(SIGNAL_AFTER + 1);
        const worth = two().skills.getCombatLevel();
        await fell(two(), one());
        const stood = at(one());
        await time.advance(PAUSE - 5);
        expect(isInPitFight(two())).toBe(false);
        await until(() => isInPitFight(two()), 8);
        expect(at(one())).toEqual(stood);
        await time.advance(1);
        expect(await shown(second, OVERLAY)).toEqual([`Current Champion: ${currentChampion()}`]);

        await time.advance(SIGNAL_AFTER);
        two().teleport(two().position.copy().setX(2399).setY(5166));
        await time.advance(2);
        await pass(second, DOOR_TO_PIT, () => inWaitingRoom(two()));
        await time.advance(1);
        expect([(await shown(first, OVERLAY)).at(-1), await foes(first)]).toEqual([FOES, 0]);

        one().teleport(one().position.copy().setX(2399).setY(5166));
        await time.advance(2);
        await pass(first, DOOR_TO_PIT, () => inWaitingRoom(one()));
        await time.advance(3);
        expect(tokkul(one())).toBe(worth);
    }, 300_000);

    it('sends the TzHaar in on a round that does not end, and then hits all of them with 1s', async () => {
        await enter(first, one);
        await enter(second, two);
        const gathered = await until(() => isInPitFight(one()) && isInPitFight(two()), 4);
        const signal = gathered + SIGNAL_AFTER;
        const sent = (): Npc[] => scene.world.npcList.filter(npc => npc?.exists && inPit(npc as unknown as Player));
        const to = async (sinceSignal: number): Promise<void> => {
            while (scene.world.currentTick < signal + sinceSignal) {
                for (const player of [one(), two()]) {
                    player.skills.setLevel('hitpoints', 5000);
                }
                await time.advance(Math.min(10, signal + sinceSignal - scene.world.currentTick));
            }
        };
        const kinds = (): string[] => [...new Set(sent().map(({ key }) => key.split(':')[1]))].sort();

        await to(148);
        expect(sent()).toEqual([]);
        await to(153);
        expect([sent().length, kinds()]).toEqual([4, ['tz_kih']]);
        const targets = sent().map(npc => combatStateOf(npc).target);
        expect(targets.every(target => target === one() || target === two())).toBe(true);
        await to(353);
        expect([sent().length, kinds()]).toEqual([8, ['tz_kek', 'tz_kih']]);
        await to(553);
        expect([sent().length, kinds()]).toEqual([12, ['tok_xil', 'tz_kek', 'tz_kih']]);

        await to(755);
        sent().forEach(npc => npc.despawn());
        // What they had in the air comes in first
        await time.advance(5);
        one().skills.setLevel('hitpoints', 50);
        await time.advance(5);
        expect(hitpointsOf(one())).toBe(45);

        // The round over, they are gone
        await fell(two(), one());
        expect(sent()).toEqual([]);
        const left = hitpointsOf(one());
        await time.advance(5);
        expect(hitpointsOf(one())).toBeGreaterThanOrEqual(left);
    }, 400_000);

    it('pays a champion who left the world in the pit, and takes nothing from one whom the server stopped as they died', async () => {
        await enter(first, one);
        await enter(second, two);
        await until(() => isInPitFight(one()) && isInPitFight(two()), 4);
        await time.advance(SIGNAL_AFTER + 1);
        const worth = two().skills.getCombatLevel();
        await fell(two(), one());
        one().logout();
        await scene.login(time);
        await time.advance(4);
        expect(inPit(one()) && !isInPitFight(one())).toBe(false);
        expect(tokkul(one())).toBe(worth);

        await until(() => isInPitFight(one()) && isInPitFight(two()), PAUSE + 10);
        await time.advance(SIGNAL_AFTER + 1);
        dealDamage(one(), { damage: 5000, source: two() });
        await time.advance(1);
        expect(isDying(one())).toBe(true);
        one().logout();
        await scene.login(time);
        await time.advance(6);
        expect([isDying(one()), one().inventory.has(SWORD), tokkul(one())]).toEqual([false, true, worth]);
    }, 400_000);

    it('has nobody come back into the pit who logged out there', async () => {
        await enter(first, one);
        await enter(second, two);
        await until(() => isInPitFight(one()) && isInPitFight(two()), 4);
        one().logout();
        await time.advance(2);
        expect(isInPitFight(two())).toBe(true);
        await scene.login(time);
        await until(() => Boolean(one()) && !inPit(one()), 6);
        expect(inWaitingRoom(one()) || isInPitFight(one())).toBe(true);
    }, 300_000);

    it('has one who was looking into the orb as the server went down come back as themselves, in the waiting room', async () => {
        await enter(first, one);
        await first.click((await first.look(8)).entities.find(({ type, id }) => type === 'object' && id === ORB)!.ref, 'Look-into');
        await until(() => isViewing(one()), 10);
        await time.advance(2);
        expect(await views()).toEqual([1, 1]);
        // A server that goes down without a word: it saves a rock, and tells the client nothing more
        const { savedMetadata } = one();
        one().onLogout(() => {
            savedMetadata.npcTransformation = ROCK;
        });
        const told = jest.spyOn(one().outgoingPackets, 'updateClientConfig').mockImplementation(() => undefined);
        one().logout();
        told.mockRestore();
        await scene.login(time);
        await until(() => Boolean(one()) && inWaitingRoom(one()), 6);
        await time.advance(1);
        expect(await views()).toEqual([0, 0]);
        expect([one().savedMetadata.npcTransformation, isViewing(one())]).toEqual([undefined, false]);
    }, 300_000);

    it('shows the pit to one who looks into the orb, from its five boulders, and takes them in with the rest', async () => {
        await enter(first, one);
        const orb = (await first.look(8)).entities.find(({ type, id }) => type === 'object' && id === ORB)!;
        await first.click(orb.ref, 'Look-into');
        await until(() => isViewing(one()), 10);
        await time.advance(2);
        expect(at(one())).toEqual([2398, 5150]);
        expect(one().savedMetadata.npcTransformation).toBe(ROCK);
        for (const [button, x, y] of [
            [12, 2384, 5157],
            [13, 2409, 5158],
            [14, 2411, 5137],
            [15, 2388, 5138],
        ]) {
            await first.click(`widget:${(ORB_SCREEN << 16) | button}`);
            await time.advance(2);
            expect(at(one())).toEqual([x, y]);
        }
        await first.click(`widget:${(ORB_SCREEN << 16) | STOP_VIEWING}`);
        await time.advance(2);
        expect([isViewing(one()), inWaitingRoom(one())]).toEqual([false, true]);
        expect(one().savedMetadata.npcTransformation).toBeUndefined();

        // Looking again as another comes in: the round has them both, and the one is no rock any more
        await first.click((await first.look(8)).entities.find(({ type, id }) => type === 'object' && id === ORB)!.ref, 'Look-into');
        await until(() => isViewing(one()), 10);
        await enter(second, two);
        await until(() => isInPitFight(one()) && isInPitFight(two()), 4);
        expect([isViewing(one()), inPit(one())]).toEqual([false, true]);
        expect(one().savedMetadata.npcTransformation).toBeUndefined();
    }, 300_000);
});
