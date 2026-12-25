import { findItem } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { startCombat } from '@plugins/combat/core/combat-loop';
import { queueHit } from '@plugins/combat/core/hits';
import { npcStrategy } from '@plugins/combat/core/strategies/npc';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';

/**
 * Dragon Slayer's other ways: Wormbrain killed and his piece of the map fetched through the bars, as every guide of 2005-06
 * has it for a player with Telekinetic Grab; and dying on Crandor, which costs the ship another three planks and Ned another
 * asking (nomadgaming.com, November 2005). plans/server/review/quests-f2p.md, DS-14 and DS-15.
 */
describe('Dragon Slayer, the other ways', () => {
    const QUEST = 'rs:dragon_slayer';
    const INVENTORY_TAB = 3;
    const MAGIC_TAB = 6;
    const TELEKINETIC_GRAB = (192 << 16) | 16;
    const OUTSIDE_WORMBRAINS_CELL = { x: 3011, y: 3186, level: 0 };
    const CRANDOR_LANDING = { x: 2851, y: 3235, level: 0 };
    const BY_KLARENSE = { x: 3047, y: 3203, level: 0 };
    const ON_DECK = { x: 3047, y: 3207, level: 1 };
    const HATCH_AT = { x: 3049, y: 3208 };
    const HOLE_AT = { x: 3047, y: 9639 };
    const BY_NED = { x: 3099, y: 3257, level: 0 };
    const BY_THE_SAILORS = { x: 3028, y: 3218, level: 0 };
    const LUMBRIDGE = { x: 3222, y: 3218 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const quest = () => server().getQuest(QUEST);
    const held = (key: string) => server().inventory.amount(id(key));
    const at = () => [server().position.x, server().position.y, server().position.level];
    const inventorySlot = (key: string) => `item:${server().inventory.findIndex(id(key))}`;
    const messages = (observations: Observation[]): string[] =>
        observations.filter(each => each.type === 'message.ReceiveChatboxMessage').map(each => String(each.message));
    const give = (key: string, amount = 1) => {
        if (findItem(key)!.stackable) {
            server().giveItem({ itemId: id(key), amount });
            return;
        }
        for (let each = 0; each < amount; each++) {
            server().giveItem(key);
        }
    };
    const messagesUntil = async (last: string, ticks = 30): Promise<string[]> => {
        const said: string[] = [];
        for (let tick = 0; tick < ticks && !said.includes(last); tick++) {
            said.push(...messages((await time.advance(1)).observations));
        }
        return said;
    };
    const goTo = async (where: { x: number; y: number; level: number }) => {
        server().teleport(new Position(where.x, where.y, where.level));
        await time.advance(3);
    };
    const npcInReach = async (name: string, option: string) => {
        for (let tries = 0; ; tries++) {
            const npc = (await player.look(10)).entities.find(seen => seen.type === 'npc' && seen.name === name);
            const menu = npc ? await player.menuFor(npc.ref).catch(() => null) : null;
            const row = menu?.menu.find(each => each.option.startsWith(option));
            if (npc && row) {
                return { npc, row };
            }
            if (tries === 20) {
                throw new Error(`${name} never came within the player's reach for ${option}.`);
            }
            // In view but off the screen's edge, or behind something: the camera swings round, as a player turns it
            if (npc && !menu) {
                await player.camera('left', 20);
            }
            await time.advance(2);
        }
    };
    const talkTo = async (name: string, choices: string[] = [], option = 'Talk-to'): Promise<string> => {
        const { npc } = await npcInReach(name, option);
        await player.click(npc.ref, option);
        const said = await talkThrough(player, time, choices, 300);
        await time.advance(1);
        return said;
    };
    const objectAt = async (name: string, where: { x: number; y: number }, option: string) => {
        for (let tries = 0; ; tries++) {
            const found = (await player.look(10)).entities.find(
                seen =>
                    seen.type === 'object' &&
                    seen.name === name &&
                    seen.at.x === where.x &&
                    seen.at.y === where.y &&
                    seen.options.includes(option),
            );
            const menu = found ? await player.menuFor(found.ref).catch(() => null) : null;
            if (found && menu) {
                return found;
            }
            if (tries === 10) {
                throw new Error(`No ${name} to ${option} at ${where.x},${where.y}.`);
            }
            await player.camera('left', 20);
            await time.advance(2);
        }
    };
    const clickObject = async (name: string, where: { x: number; y: number }, option: string) => {
        await player.click((await objectAt(name, where, option)).ref, option);
    };
    const use = async (key: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(inventorySlot(key), 'Use');
        await time.advance(1);
    };
    const useOnObject = async (key: string, name: string, where: { x: number; y: number }, option: string): Promise<void> => {
        await objectAt(name, where, option);
        await use(key);
        const object = await objectAt(name, where, option);
        const row = (await player.menuFor(object.ref)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(object.ref, row.option);
    };
    const intoTheHold = async () => {
        await goTo(ON_DECK);
        await clickObject('Ladder', HATCH_AT, 'Climb-down');
        for (let tick = 0; tick < 8 && server().position.y < 6400; tick++) {
            await time.advance(1);
        }
        return server().position.level;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 97, leaveOutNpcSpawns: [] });
        scene.placePlayer({ at: OUTSIDE_WORMBRAINS_CELL, skills: { magic: 40, defence: 40, ranged: 40, hitpoints: 60 } });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('will not have Wormbrain attacked for nothing', async () => {
        const { npc } = await npcInReach('Wormbrain', 'Attack');
        await player.click(npc.ref, 'Attack');
        const refusal = 'The goblin is already in prison. You have no reason to attack him.';
        expect(await messagesUntil(refusal, 10)).toContain(refusal);
    }, 120_000);

    it('leaves his piece in the cell when he is killed, and Telekinetic Grab fetches it through the bars', async () => {
        server().setQuestProgress(QUEST, 2);
        Object.assign(quest().metadata, { oracle: 1, knowsAboutShield: true, knowsAboutGoblin: true });
        const wormbrain = scene.world.npcList.find((npc): npc is Npc => npc?.key === 'rs:wormbrain')!;
        queueHit(wormbrain, { source: server(), damage: 200, kind: 'hit', delay: 0 });
        await time.advance(8);
        give('rs:air_rune');
        give('rs:law_rune');
        await player.openTab(MAGIC_TAB);
        await time.advance(1);
        await player.click(`widget:${TELEKINETIC_GRAB}`);
        await time.advance(1);
        const piece = (await player.look(8)).groundItems.find(item => item.id === id('rs:map_part:1536'))!;
        expect(piece).toBeDefined();
        await player.click(piece.ref, (await player.menuFor(piece.ref)).menu.find(row => row.option.startsWith('Cast'))!.option);
        await time.advance(10);
        expect([held('rs:map_part:1536'), held('rs:law_rune')]).toEqual([1, 0]);
        expect(at()).toEqual([OUTSIDE_WORMBRAINS_CELL.x, OUTSIDE_WORMBRAINS_CELL.y, 0]);
    }, 180_000);

    it("says once that a broken ladder in Melzar's Maze cannot be climbed", async () => {
        const broken = "The ladder is broken, I can't climb it.";
        await goTo({ x: 2937, y: 3246, level: 1 });
        await clickObject('Ladder', { x: 2937, y: 3247 }, 'Climb-up');
        const said = [...(await messagesUntil(broken)), ...messages((await time.advance(3)).observations)];
        expect(said.filter(line => line === broken)).toHaveLength(1);
        expect(server().position.level).toBe(1);
    }, 180_000);

    it('has Melzar rave nearly all the while he fights', async () => {
        await goTo({ x: 2930, y: 9649, level: 0 });
        const melzar = scene.world.npcList.find((npc): npc is Npc => npc?.key === 'rs:melzar_the_mad')!;
        startCombat(melzar, server(), npcStrategy(melzar));
        const shouts: number[] = [];
        for (let tick = 0; tick < 100; tick++) {
            server().skills.setHitpoints(server().skills.hitpoints.levelForExp);
            const { observations } = await time.advance(1);
            shouts.push(...observations.filter(each => each.type === 'npc.chat' && each.id === melzar.id).map(each => each.tick));
        }
        // One tick in five; a shout stands some five ticks, so one is over him about two thirds of the time
        expect(shouts.length).toBeGreaterThanOrEqual(12);
        expect(shouts.length).toBeLessThanOrEqual(30);
    }, 180_000);

    it('has the sailors to Karamja hear of Crandor, and none of them go', async () => {
        await goTo(BY_THE_SAILORS);
        const said = await talkTo('Captain Tobias', ["I'd rather go to Crandor Isle."]);
        expect(said).toContain('No I need to stay alive,');
    }, 120_000);

    it('comes back to Lumbridge from a death on Crandor, the voyage to be made again', async () => {
        server().setQuestProgress(QUEST, 9);
        Object.assign(quest().metadata, { planks: 0, nedHired: false });
        await goTo(CRANDOR_LANDING);
        queueHit(server(), { source: null, damage: 200, kind: 'hit', delay: 0 });
        for (let tick = 0; tick < 20 && server().position.x < 3000; tick++) {
            await time.advance(1);
        }
        await time.advance(3);
        expect(at()).toEqual([LUMBRIDGE.x, LUMBRIDGE.y, 0]);
        expect(quest().progress).toBe(9);
        await goTo(BY_KLARENSE);
        const washedUp = await talkTo('Klarense', ['So; what needs fixing on this ship?']);
        expect(washedUp).toContain('Seems the Lady Lumbridge just washed right up into the dock by herself!');
        expect(washedUp).toContain('Well, the big gaping hole in the hold is the problem.');
    }, 180_000);

    it('mends her again, and Ned will steer a little better this time', async () => {
        expect(await intoTheHold()).toBe(1);
        give('rs:plank', 3);
        give('rs:steel_nails', 90);
        give('rs:hammer');
        await time.advance(1);
        await useOnObject('rs:hammer', 'Hole', HOLE_AT, 'Repair');
        expect(await talkThrough(player, time, [], 30)).toContain("That won't help get the ship seaworthy.");
        expect(quest().metadata.planks).toBe(0);
        for (let plank = 0; plank < 3; plank++) {
            await useOnObject('rs:plank', 'Hole', HOLE_AT, 'Repair');
            await talkThrough(player, time, [], 30);
        }
        // Mended, but with nobody to sail her
        expect([quest().progress, quest().metadata.planks, server().position.level]).toEqual([9, 3, 2]);
        await goTo(BY_NED);
        const again = await talkTo('Ned', ['Can you take me to Crandor again?']);
        expect(again).toContain('I got towed back by a passing friendly whale.');
        expect(again).toContain("I'll try to steer a little better this time!");
    }, 300_000);

    it('sails, and is wrecked, once more', async () => {
        expect(await intoTheHold()).toBe(3);
        const said = await talkTo('Ned', ['Yep, lets go!']);
        expect(said).toContain('Ah! There you are! Ready to go?');
        expect(said + (await talkThrough(player, time, [], 60))).toContain('Gee... you think?');
        expect(at()).toEqual([CRANDOR_LANDING.x, CRANDOR_LANDING.y, 0]);
        expect([quest().progress, quest().metadata.planks, quest().metadata.nedHired]).toEqual([9, 0, false]);
    }, 180_000);
});
