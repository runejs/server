import { findQuest } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { PlayerQuest } from '@engine/config/quest-config';
import { questMap } from '@engine/plugins/loader';
import type { Quest } from '@engine/world/actor/player/quest';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveHouse } from '@plugins/skills/construction/owned-house';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { questAt } from './util/quest-at';
import { told } from './util/told';
import { trainedTo } from './util/trained-to';

/**
 * The standard spellbook's teleports as Lost City 377's teleport.rs2 and magic.rs2 check them: the Magic level, each
 * rune by name, a staff paying its element, a quest's lock; and the home teleport's half-hour recharge.
 */
const SPELLBOOK = 192;
const VARROCK = 12;
const ARDOUGNE = 388;
const HOME = 591;
const HOUSE = 581;
/** Where the home teleport remembers its last cast. */
const HOME_CAST_AT = 'home_teleport_cast_at';
/** human_castteleport. */
const CAST_TELEPORT = 714;
const START = { x: 3222, y: 3218 };

describe('teleport spells', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const chat = async () => (await player.look(1)).chat.map(line => line.text);
    const held = (key: string) => self().inventory.amount(gameId(key));

    const give = (runes: Record<string, number>) => {
        self().inventory.clear();
        for (const [key, amount] of Object.entries(runes)) {
            self().giveItem({ itemId: gameId(key), amount });
        }
    };

    const cast = async (button: number, ticks = 6) => {
        self().teleport(new Position(START.x, START.y, 0));
        await time.advance(2);
        await player.openTab(6);
        await time.advance(1);
        await player.click(`widget:${(SPELLBOOK << 16) | button}`);
        await time.advance(ticks);
    };

    const stillHere = () => self().position.x === START.x && self().position.y === START.y;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 77 });
        scene.placePlayer({ at: START, skills: { magic: 20 } });
        ({ player, time } = await scene.begin());
        // The one spell takes nobody anywhere who has none
        giveHouse(self());
        await time.advance(2);
    }, 180_000);

    afterAll(async () => {
        await scene.destroy();
    });

    const within = (tiles: number, x: number, y: number) =>
        Math.max(Math.abs(self().position.x - x), Math.abs(self().position.y - y)) <= tiles;

    it('refuses a spell above the Magic level, taking nothing', async () => {
        give({ 'rs:law_rune': 1, 'rs:air_rune': 3, 'rs:fire_rune': 1 });
        await cast(VARROCK);
        expect(await chat()).toContain('Your Magic level is not high enough for this spell.');
        expect(stillHere()).toBe(true);
        expect(held('rs:law_rune')).toBe(1);
    });

    it('names the first rune missing', async () => {
        trainedTo(self(), 'magic', 99);
        give({ 'rs:law_rune': 1, 'rs:air_rune': 3 });
        await cast(VARROCK);
        expect(await chat()).toContain('You do not have enough Fire Runes to cast this spell.');
        expect(stillHere()).toBe(true);
    });

    it('lets a fire battlestaff pay the fire', async () => {
        give({ 'rs:law_rune': 1, 'rs:air_rune': 3 });
        self().equipment.set(3, { itemId: gameId('rs:fire_battlestaff'), amount: 1 });
        await cast(VARROCK);
        self().equipment.remove(3);
        expect(self().position.y).toBeGreaterThan(3400);
        expect(held('rs:law_rune')).toBe(0);
    });

    it.each([
        ['a place', VARROCK, { 'rs:law_rune': 1, 'rs:air_rune': 3, 'rs:fire_rune': 1 }, 3],
        ['the house', HOUSE, { 'rs:law_rune': 1, 'rs:air_rune': 1, 'rs:earth_rune': 1 }, 4],
    ] as [string, number, Record<string, number>, number][])(
        'arrives at %s as many ticks after the cast shows as OSRS records',
        async (_, button, runes, ticks) => {
            give(runes);
            await cast(button, 0);
            let shown = -1;
            let arrived = -1;
            for (let tick = 0; tick < 10 && arrived === -1; tick++) {
                const { observations } = await time.advance(1);
                if (observations.some(o => o.type === 'self.animation' && o.id === CAST_TELEPORT)) {
                    shown = tick;
                }
                if (shown !== -1 && observations.some(o => o.type === 'self.moved')) {
                    arrived = tick;
                }
            }
            expect(shown).not.toBe(-1);
            expect(arrived - shown).toBe(ticks);
            // Out of the house again, for the rest
            self().teleport(new Position(START.x, START.y, 0));
            await time.advance(4);
        },
    );

    it('lands on one tile and another, and gives the experience as it is cast', async () => {
        const landings = new Set<string>();
        for (let i = 0; i < 6; i++) {
            give({ 'rs:law_rune': 1, 'rs:air_rune': 3, 'rs:fire_rune': 1 });
            const before = self().skills.magic.exp;
            await cast(VARROCK, 2);
            expect(self().skills.magic.exp - before).toBeCloseTo(35);
            await time.advance(4);
            expect(within(2, 3213, 3424)).toBe(true);
            landings.add(self().position.key);
        }
        expect(landings.size).toBeGreaterThan(1);
    });

    it('says nothing to a second click while the first is cast', async () => {
        give({ 'rs:law_rune': 2, 'rs:air_rune': 6, 'rs:fire_rune': 2 });
        const said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
        await cast(VARROCK, 1);
        await player.click(`widget:${(SPELLBOOK << 16) | VARROCK}`);
        await time.advance(5);
        expect(said).not.toHaveBeenCalled();
        said.mockRestore();
        expect(held('rs:law_rune')).toBe(1);
    });

    const RUNES = { 'rs:law_rune': 2, 'rs:water_rune': 2, 'rs:fire_rune': 2, 'rs:earth_rune': 2, 'rs:banana': 1 };

    describe.each([['Watchtower', 389, 'rs:watch_tower', 'You must have completed Watch Tower to use this spell.', [2933, 4713]]] as const)(
        '%s Teleport, whose quest is not built',
        (_, button, quest, refusal, [x, y]) => {
            it('is open to the level and the runes while the server has no such quest', async () => {
                expect(findQuest(quest)).toBeNull();
                give(RUNES);
                await cast(button);
                expect(within(2, x, y)).toBe(true);
                expect(held('rs:law_rune')).toBe(0);
            });

            it('still wants the level', async () => {
                trainedTo(self(), 'magic', 50);
                give(RUNES);
                await cast(button);
                trainedTo(self(), 'magic', 99);
                expect(stillHere()).toBe(true);
                expect(held('rs:law_rune')).toBe(2);
            });

            it('locks by itself once the quest is registered, until the player has done it', async () => {
                const said = jest.spyOn(self().outgoingPackets, 'chatboxMessage');
                questMap[quest] = { id: quest } as Quest;
                try {
                    give(RUNES);
                    await cast(button);
                    expect(said.mock.calls.map(([line]) => line)).toContain(refusal);
                    expect(stillHere()).toBe(true);
                    expect(held('rs:law_rune')).toBe(2);
                    self().quests.push({ questId: quest, progress: 'complete', complete: true } as unknown as PlayerQuest);
                    await cast(button);
                    expect(within(2, x, y)).toBe(true);
                } finally {
                    said.mockRestore();
                    self().quests = self().quests.filter(({ questId }) => questId !== quest);
                    delete questMap[quest];
                }
            });
        },
    );

    it("takes to Trollheim nobody but who has done Eadgar's Ruse, whatever their level", async () => {
        questAt(self(), 'rs:eadgars_ruse', 100);
        give(RUNES);
        await cast(492);
        expect(await chat()).toContain("You must have completed Eadgar's Ruse to use this spell.");
        expect([stillHere(), held('rs:law_rune')]).toEqual([true, 2]);
        questAt(self(), 'rs:eadgars_ruse', 'complete');
        await cast(492);
        expect(within(2, 2890, 3679)).toBe(true);
        expect(held('rs:law_rune')).toBe(0);
    });

    it("locks Ardougne's until Plague City is done and Edmond's scroll is read; the tablet wants the quest alone", async () => {
        const lines = told(self());
        const tablet = async (): Promise<void> => {
            self().inventory.clear();
            self().giveItem({ itemId: gameId('rs:ardougne_teleport'), amount: 1 });
            await player.openTab(3);
            await time.advance(1);
            await player.click('item:0', 'Break');
            await time.advance(7);
        };
        questAt(self(), 'rs:plague_city', 28);
        give(RUNES);
        await cast(ARDOUGNE);
        expect(lines).toContain('You must have completed Plague City to use this spell.');
        await tablet();
        expect(lines).toContain('You need to complete Plague City to use this tablet.');
        expect(stillHere()).toBe(true);

        questAt(self(), 'rs:plague_city', 'complete');
        give(RUNES);
        await cast(ARDOUGNE);
        expect(lines).toContain("You havn't learnt how to cast this spell yet.");
        expect(stillHere()).toBe(true);
        expect(held('rs:law_rune')).toBe(2);
        await tablet();
        expect(within(2, 2661, 3302)).toBe(true);

        self().teleport(new Position(START.x, START.y, 0));
        await time.advance(2);
        questAt(self(), 'rs:plague_city', 'complete', { readScroll: true });
        // What a fight and a teleport break of Biohazard's
        give({ ...RUNES, 'rs:plague_sample': 1, 'rs:ethenea': 1, 'rs:touch_paper': 1 });
        await cast(ARDOUGNE);
        expect(within(2, 2661, 3302)).toBe(true);
        expect(lines).toContain('The plague sample is too delicate...it disintegrates in the crossing.');
        expect([held('rs:plague_sample'), held('rs:ethenea'), held('rs:touch_paper')]).toEqual([0, 0, 1]);
    });

    it.each([['Ape Atoll', 569, 'rs:recipe_for_disaster_awowogei', 'You must have completed Recipe for Disaster to use this spell.']])(
        'keeps %s locked though its quest is not built, there being no way back from it on foot',
        async (_, button, quest, refusal) => {
            expect(findQuest(quest)).toBeNull();
            give(RUNES);
            await cast(button);
            expect(await chat()).toContain(refusal);
            expect(stillHere()).toBe(true);
            expect(held('rs:law_rune')).toBe(2);
        },
    );

    it('ends what is open, the spell refused or not', async () => {
        const close = jest.spyOn(self().interfaceState, 'closeAllSlots');
        for (const runes of [{ 'rs:law_rune': 1 }, { 'rs:law_rune': 1, 'rs:air_rune': 3, 'rs:fire_rune': 1 }] as Record<string, number>[]) {
            give(runes);
            close.mockClear();
            await cast(VARROCK, 1);
            expect(close).toHaveBeenCalled();
            await time.advance(6);
        }
        close.mockRestore();
    });

    it('will not start the home teleport within ten seconds of a blow', async () => {
        delete self().savedMetadata[HOME_CAST_AT];
        // Whoever dealt it is dead and gone by then
        const goblin = await scene.world.spawnNpc('rs:goblin', self().position.copy(), 'SOUTH', 0);
        dealDamage(self(), { damage: 0, source: goblin });
        await time.advance(1);
        goblin.despawn();
        await cast(HOME, 30);
        expect(stillHere()).toBe(true);
        expect(self().savedMetadata[HOME_CAST_AT]).toBeUndefined();
    });

    it('recharges the home teleport for half an hour', async () => {
        await cast(HOME, 30);
        expect(within(1, 3221, 3218)).toBe(true);
        expect(self().savedMetadata[HOME_CAST_AT]).toBeDefined();
        await cast(HOME, 3);
        expect(await chat()).toContain('You need to wait another 30 minutes to cast this spell.');
        expect(stillHere()).toBe(true);
    });
});
