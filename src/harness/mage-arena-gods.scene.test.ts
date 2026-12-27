import { findItem } from '@engine/config/config-handler';
import { dropOnDeath } from '@plugins/combat/core/death-drops';
import { ArenaStage, arenaStageOf } from '@plugins/world/mage-arena/state';
import type { Observation } from './clock';
import type { Interfaces, PlayerChannel, WidgetView } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { hearsOfTeleports } from './util/put-there';

/**
 * The gods' chamber, from 2004scape's scripts and OSRS recordings: the sparkling pool only wets the boots of a
 * player who has not beaten Kolodion, and carries one who has to the chamber; a statue gives its god's cape to a
 * player with none, and nothing more after; the Chamber Guardian gives the matching staff, then sells staves; a
 * god's staff will not be wielded with another god's cape; a sacred cape dropped is reclaimed, and only one is held
 * at a time; and the chamber's pool carries the player back.
 */
const id = (key: string): number => findItem(key)!.gameId;
const BY_THE_CAVE_POOL = { x: 2540, y: 4718 };
const SHOP_SCREEN = 300;

const dialogueLine = (interfaces: Interfaces, text: string): WidgetView | undefined =>
    [...(interfaces.widgets.dialogue ?? []), ...(interfaces.widgets.chatbox ?? [])].find(widget => widget.visible && widget.text === text);
const messages = (observations: Observation[]): string[] =>
    observations
        .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
        .map(observation => String(observation.message));

describe("the gods' chamber", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = () => scene.truth().player.position;
    const said: string[] = [];

    /** Plays a conversation through, choosing the given options, and keeps every line it shows and every message. */
    const talkThrough = async (choices: string[] = [], maxTicks = 40): Promise<string> => {
        const seen: string[] = [];
        let previous = '';
        for (let tick = 0; tick < maxTicks; tick++) {
            said.push(...messages((await time.advance(1)).observations));
            const interfaces = await player.interfaces();
            const lines = [...(interfaces.widgets.dialogue ?? []), ...(interfaces.widgets.chatbox ?? [])].filter(
                widget => widget.visible && widget.text,
            );
            const current = JSON.stringify(lines.map(line => line.text));
            seen.push(...lines.map(line => line.text!).filter(text => !seen.includes(text)));
            if (current !== previous) {
                previous = current;
                continue;
            }
            const choice = choices.map(text => dialogueLine(interfaces, text)).find(Boolean);
            const next = dialogueLine(interfaces, 'Click here to continue');
            if (choice) {
                await player.click(choice.ref);
                choices.splice(choices.indexOf(choice.text!), 1);
                previous = '';
            } else if (next) {
                await player.click(next.ref);
                previous = '';
            } else if (seen.length > 0 && interfaces.interfaces.dialogue === null && interfaces.interfaces.chatbox === null) {
                break;
            }
        }
        return seen.join(' ');
    };

    const click = async (type: 'npc' | 'object', name: string, option: string, x?: number, y?: number): Promise<void> => {
        const target = (await player.look(12)).entities.find(
            entity => entity.type === type && entity.name === name && (x === undefined || (entity.at.x === x && entity.at.y === y)),
        )!;
        if (type === 'npc') {
            // He strolls about, and may stand beyond the edge of the picture
            await clickInView(player, time, target.ref, option);
            return;
        }
        await player.click(target.ref, option);
    };

    const slotOf = (key: string): number => self().inventory.items.findIndex(item => item?.itemId === id(key));

    beforeAll(async () => {
        scene = await Scene.create({ seed: 101 });
        scene.placePlayer({ at: BY_THE_CAVE_POOL, skills: { magic: 99 }, inventory: [{ itemId: id('rs:coins'), amount: 100_000 }] });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('only wets the boots of a player who has not beaten Kolodion', async () => {
        await click('object', 'Sparkling pool', 'Step-into');
        said.push(...messages((await time.advance(9)).observations));
        expect(said).toContain('Your boots get wet.');
        // Out of the water again, on the side they came from
        expect(at()).toMatchObject({ x: 2542, y: 4718 });
    });

    it('carries one who has to the chamber: a box, a step to its side, the leap, the splash and there', async () => {
        self().savedMetadata.mageArena = { stage: ArenaStage.Complete, casts: {} };
        // Where the recorded player was as they clicked
        await player.walkTo(2541, 4718);
        await time.advance(4);
        await click('object', 'Sparkling pool', 'Step-into');
        const next = async () => dialogueLine(await player.interfaces(), 'Click here to continue');
        for (let tick = 0; tick < 12 && !(await next()); tick++) {
            await time.advance(1);
        }
        const { widgets } = await player.interfaces();
        const box = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])].filter(({ visible }) => visible).map(({ text }) => text);
        expect(box.join(' ')).toContain('You step into the pool of sparkling water. You feel energy rush');
        const { told, stop } = hearsOfTeleports(self());
        await player.click((await next())!.ref);
        const seen: Observation[] = [];
        let steps: number | undefined;
        const tickOf = (type: string, what?: number) =>
            seen.find(each => each.type === type && (what === undefined || each.id === what))?.tick;
        const isThere = () => tickOf('message.LoadStandardRegion') !== undefined;
        for (let tick = 0; tick < 14 && !isThere(); tick++) {
            seen.push(...(await time.advance(1)).observations);
            steps ??= at().x === 2542 ? time.tick : undefined;
        }
        // As the client is told of them: OSRS 3344 t3891, 3893, 3895 and 3897; 4155 t1695 to t1701 alike
        const ticks = [tickOf('self.animation', 741), tickOf('self.animation', 804), tickOf('message.LoadStandardRegion')];
        expect(ticks.map(tick => tick! - steps!)).toEqual([2, 4, 6]);
        // The leap is no step: the client has them in the middle at once
        expect(told).toEqual(['appears on 2542,4720,0', 'appears on 2509,4689,0']);
        stop();
        expect(at()).toEqual({ x: 2509, y: 4689, level: 0 });
    });

    it('is sent on to the statues by the Chamber Guardian, who will not trade yet', async () => {
        await click('npc', 'Chamber guardian', 'Talk-to');
        expect(await talkThrough()).toContain('Sssshhh... the gods are talking. I can hear their whispers.');
        await click('npc', 'Chamber guardian', 'Trade');
        // As long as the way to him is: he strolls on meanwhile
        const REFUSES = 'The guardian is deep in concentration.';
        for (let tick = 0; tick < 25 && !said.includes(REFUSES); tick++) {
            said.push(...messages((await time.advance(1)).observations));
        }
        expect(said).toContain(REFUSES);
    });

    it("is given Saradomin's cape at his statue, before them on the ground", async () => {
        // Past the Guardian, into the statues' room
        await player.walkTo(2505, 4717);
        await time.advance(25);
        await click('object', 'Statue of Saradomin', 'Pray at');
        const lines = await talkThrough([], 40);
        expect(lines).toContain('You kneel and begin to chant to Saradomin...');
        expect(lines).toContain('Suddenly a cape appears before you.');
        expect(arenaStageOf(self())).toBe(ArenaStage.PrayedAtStatue);
        const cape = (await player.look(6)).groundItems.find(item => item.id === id('rs:saradomin_cape'))!;
        expect([cape.at.x, cape.at.y]).toEqual([2500, 4720]);
        await player.click(cape.ref, 'Take');
        await time.advance(6);
        expect(slotOf('rs:saradomin_cape')).not.toBe(-1);
    });

    it('gets no answer from a statue while holding a sacred cape', async () => {
        await player.walkTo(2507, 4721);
        await time.advance(10);
        await click('object', 'Statue of Guthix', 'Pray at');
        expect(await talkThrough([], 30)).toContain('... but there is no response.');
        expect((await player.look(6)).groundItems.some(item => item.id === id('rs:guthix_cape'))).toBe(false);
    });

    it('is handed the matching staff by the Guardian, who then sells more', async () => {
        await player.walkTo(2508, 4700);
        await time.advance(25);
        // He wanders: up to him, north of him where the camera shows him, wherever he has got to
        const guardian = scene.world.npcList.find(npc => npc?.name === 'Chamber guardian')!;
        await player.walkTo(guardian.position.x, guardian.position.y + 2);
        await time.advance(10);
        await click('npc', 'Chamber guardian', 'Talk-to');
        const lines = await talkThrough();
        expect(lines).toContain('The guardian hands you an ornate magic staff.');
        expect(slotOf('rs:saradomin_staff')).not.toBe(-1);
        expect(arenaStageOf(self())).toBe(ArenaStage.StaffGiven);
        await click('npc', 'Chamber guardian', 'Trade');
        await time.advance(4);
        expect((await player.interfaces()).interfaces.screen).toBe(SHOP_SCREEN);
        expect(self().metadata.lastOpenedShopKey).toBe('rs:mage_arena_staffs');
        self().interfaceState.closeAllSlots();
        await time.advance(1);
    });

    it("will not wield another god's staff under the cape", async () => {
        await player.click(`item:${slotOf('rs:saradomin_cape')}`, 'Wear');
        await time.advance(2);
        self().inventory.add({ itemId: id('rs:guthix_staff'), amount: 1 });
        await time.advance(2);
        await player.click(`item:${slotOf('rs:guthix_staff')}`, 'Wield');
        said.push(...messages((await time.advance(2)).observations));
        expect(said).toContain('You may not wield this staff whilst wearing the cape of another god.');
        expect(self().getEquippedItem('main_hand')).toBeNull();
    });

    it('holds only one sacred cape', async () => {
        self().instance.spawnWorldItem(id('rs:zamorak_cape'), self().position, { owner: self(), expires: 50 });
        await time.advance(2);
        const cape = (await player.look(3)).groundItems.find(item => item.id === id('rs:zamorak_cape'))!;
        await player.click(cape.ref, 'Take');
        said.push(...messages((await time.advance(4)).observations));
        expect(said).toContain('You may only possess one sacred cape at a time.');
        expect(slotOf('rs:zamorak_cape')).toBe(-1);
    });

    it('loses a sacred cape dropped, reclaimed by its god', async () => {
        self().unequipItem('back');
        await time.advance(2);
        await player.click(`item:${slotOf('rs:saradomin_cape')}`, 'Drop');
        said.push(...messages((await time.advance(3)).observations));
        expect(said).toContain('Saradomin reclaims the cape as it touches the ground.');
        expect(slotOf('rs:saradomin_cape')).toBe(-1);
        expect((await player.look(3)).groundItems.some(item => item.id === id('rs:saradomin_cape'))).toBe(false);
    });

    it('is told of its god as well when the cape is lost in death, and not when it is kept', async () => {
        const lines = async (things: string[]): Promise<string[]> => {
            const { inventory, equipment } = self();
            const held = [inventory.items.map(item => item && { ...item }), equipment.items.map(item => item && { ...item })];
            inventory.clear();
            equipment.clear();
            things.forEach(key => inventory.add({ itemId: id(key), amount: 1 }));
            dropOnDeath(self(), self().position.copy());
            const told = messages((await time.advance(2)).observations);
            [inventory, equipment].forEach((container, index) => {
                container.clear();
                held[index].forEach((item, slot) => item && container.set(slot, item));
            });
            return told;
        };
        const line = 'Guthix reclaims the cape as it touches the ground.';
        expect(await lines(['rs:rune_platebody', 'rs:rune_platelegs', 'rs:rune_kiteshield', 'rs:guthix_cape'])).toContain(line);
        expect(await lines(['rs:guthix_cape'])).not.toContain(line);
    });

    it("is carried back to the cave by the chamber's pool", async () => {
        await player.walkTo(2509, 4690);
        await time.advance(15);
        await click('object', 'Sparkling pool', 'Step-into', 2508, 4686);
        expect(await talkThrough([], 8)).toContain('You step into the pool of sparkling water.');
        await time.advance(8);
        expect(at()).toEqual({ x: 2542, y: 4718, level: 0 });
    });
});
