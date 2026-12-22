import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import { teleblock } from '@plugins/combat/core/teleblock';
import { OBELISKS, STONE_REACH } from '@plugins/objects/obelisks/wilderness-obelisks';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { SentToPlayer } from './util/sent';

const id = (key: string) => findItem(key)!.gameId;

const chat = (observations: Observation[]): string[] =>
    observations.filter(({ type }) => type === 'message.ReceiveChatboxMessage').map(({ message }) => String(message));

/** Clicks the nearest object with the id, and gives it time. */
const clickObject = async (
    player: PlayerChannel,
    time: Lockstep,
    objectId: number,
    option: string,
    ticks: number,
): Promise<Observation[]> => {
    const { entities, self } = await player.look(6);
    const away = (at: { x: number; y: number }) => Math.abs(at.x - self.position.x) + Math.abs(at.y - self.position.y);
    const [nearest] = entities.filter(entity => entity.type === 'object' && entity.id === objectId).sort((a, b) => away(a.at) - away(b.at));
    await player.click(nearest.ref, option);
    return (await time.advance(ticks)).observations;
};

/**
 * The obelisk by the Graveyard, tick by tick as OSRS captures 464, 3886 and 3889 have it: lit in the tick of the touch,
 * dark ten ticks later, the players on the pad leaving the tick after and landing two ticks on.
 */
describe('a Wilderness obelisk', () => {
    const STONE = 14829;
    const CENTRE = OBELISKS[STONE];
    const LIT = 14825;
    // Beside the north-east stone, on no tile of the pad
    const BESIDE = { x: CENTRE.x + STONE_REACH + 1, y: CENTRE.y + STONE_REACH };
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let sent: SentToPlayer;
    let second: SentToPlayer;
    let touchedAt: number;
    let trip: Observation[];
    let landed: { x: number; y: number };
    let stayed: { x: number; y: number };
    let refused: string[];
    const self = () => scene.world.findPlayer(scene.username)!;
    const onPadOf = ({ x, y }: { x: number; y: number }) =>
        Object.values(OBELISKS).some(centre => Math.abs(centre.x - x) <= 1 && Math.abs(centre.y - y) <= 1);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 12 });
        scene.placePlayer({ at: BESIDE });
        scene.placeSecondPlayer({ at: { x: CENTRE.x + STONE_REACH + 3, y: CENTRE.y } });
        const begun = await scene.begin();
        ({ player, time } = begun);
        const other = scene.world.playerList.find(someone => someone && someone !== self())!;
        sent = new SentToPlayer(self(), scene.world);
        second = new SentToPlayer(other, scene.world);

        await clickObject(player, time, STONE, 'Activate', 1);
        for (let tick = 0; tick < 4 && !sent.sounds.length; tick++) {
            await time.advance(1);
        }
        touchedAt = sent.sounds[0].tick;
        self().teleport(new Position(CENTRE.x, CENTRE.y, 0));
        trip = (await time.advance(16)).observations;
        const { x, y } = self().position;
        landed = { x, y };
        stayed = { x: other.position.x, y: other.position.y };

        // Back, and blocked
        self().teleport(new Position(BESIDE.x, BESIDE.y, 0));
        await time.advance(3);
        await clickObject(player, time, STONE, 'Activate', 2);
        self().teleport(new Position(CENTRE.x, CENTRE.y, 0));
        teleblock(self(), self());
        refused = chat((await time.advance(16)).observations);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('lights its four stones, heard by the player who touched one, and puts them out ten ticks later', () => {
        const stones = [-STONE_REACH, STONE_REACH].flatMap(dx =>
            [-STONE_REACH, STONE_REACH].map(dy => `${CENTRE.x + dx},${CENTRE.y + dy}`),
        );
        const placed = (objectId: number, tick: number) =>
            sent.locs.filter(loc => loc.kind === 'set' && loc.id === objectId && loc.tick === tick).map(({ x, y }) => `${x},${y}`);
        expect(placed(LIT, touchedAt).sort()).toEqual([...stones].sort());
        expect(placed(STONE, touchedAt + 10).sort()).toEqual([...stones].sort());
        expect(sent.sounds.filter(({ tick }) => tick === touchedAt)).toEqual(Array(4).fill({ tick: touchedAt, id: 204, delay: 10 }));
        expect(second.sounds.filter(({ id: sound }) => sound === 204)).toEqual([]);
    });

    it('takes whoever stands on the pad to the pad of an obelisk, thirteen ticks after the touch', () => {
        const flashes = sent.graphics.filter(({ id: graphic, tick }) => graphic === 661 && tick === touchedAt + 11);
        expect(flashes).toHaveLength(9);
        expect(flashes.every(({ height }) => height === 92)).toBe(true);
        // The client's log, which counts its ticks from another start than the server's
        const seenAt = (found: Observation | undefined) => found?.tick;
        const flashed = seenAt(trip.find(({ type }) => type === 'message.CreateStationaryGFX'))!;
        expect(seenAt(trip.find(({ type, id: animation }) => type === 'self.animation' && animation === 3945))).toBe(flashed);
        expect(seenAt(trip.find(({ message }) => message === 'Ancient magic teleports you to a place within the wilderness!'))).toBe(
            flashed + 2,
        );
        expect(onPadOf(landed)).toBe(true);
        expect(landed).not.toEqual(CENTRE);
    });

    it('leaves behind whoever stands off the pad, and whoever is teleblocked', () => {
        expect(stayed).toEqual({ x: CENTRE.x + STONE_REACH + 3, y: CENTRE.y });
        expect(refused).toContain('A magical force stops you from teleporting.');
        expect(self().position).toMatchObject(CENTRE);
    });
});

describe('objects one of a kind', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;
    const self = () => scene.world.findPlayer(scene.username)!;
    const standAt = async (x: number, y: number, level = 0) => {
        self().teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const shopTitle = async () =>
        ((await player.interfaces()).widgets.screen ?? []).filter(widget => widget.visible && widget.text).map(widget => widget.text);

    beforeAll(async () => {
        scene = await Scene.create({ seed: 13 });
        scene.placePlayer({ at: { x: 3227, y: 3413 } });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it("sells rotten tomatoes from the crates: the Veg Stall's by Varrock's pillory, Fadli's at the Duel Arena", async () => {
        await clickObject(player, time, 6839, 'Buy', 4);
        expect(await shopTitle()).toContain("Pelters' Veg Stall");
        self().interfaceState.closeAllSlots();
        await standAt(3382, 3267);
        await clickObject(player, time, 3195, 'Buy', 4);
        expect(await shopTitle()).toContain('Shop of Distaste');
        self().interfaceState.closeAllSlots();
        await time.advance(1);
    });

    it("lets a player borrow the shed's tools, never a second of either", async () => {
        const has = () => [id('rs:rake'), id('rs:spade')].map(item => self().inventory.amount(item));
        await standAt(3202, 3170);
        await clickObject(player, time, 10375, 'Take', 3);
        await talk.until('Which would you like to take?');
        await talk.click('Rake.');
        expect(has()).toEqual([1, 0]);
        expect(chat(await clickObject(player, time, 10375, 'Take', 3))).toContain("You 'borrow' a spade.");
        expect(has()).toEqual([1, 1]);
        expect(chat(await clickObject(player, time, 10375, 'Take', 3))).toContain("You've already got a spade and a rake.");
        expect(has()).toEqual([1, 1]);
    });

    it("gives Rimmington's spade to a player without one, and has it back 50 ticks later", async () => {
        const there = async () => (await player.look(6)).entities.some(entity => entity.type === 'object' && entity.id === 9662);
        const spade = id('rs:spade');
        expect(self().inventory.amount(spade)).toBe(1);
        await standAt(2979, 3240);
        await clickObject(player, time, 9662, 'Take', 3);
        expect(self().inventory.amount(spade)).toBe(1);
        expect(await there()).toBe(true);

        self().inventory.removeFirst(spade);
        await clickObject(player, time, 9662, 'Take', 3);
        expect(self().inventory.amount(spade)).toBe(1);
        expect(await there()).toBe(false);
        await time.advance(50);
        expect(await there()).toBe(true);
    });

    it("groans from Goblin Village's sacks", async () => {
        await standAt(2961, 3506);
        await clickObject(player, time, 23, 'Prod', 2);
        await talk.until('You hear a muffled groan. The sack wriggles slightly.');
        await talk.click('Click here to continue');
        expect(chat(await clickObject(player, time, 23, 'Open', 3))).toContain('I have no reason to do that.');
    });
});
