import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { talkThrough } from './talk';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';

/**
 * Alfred Grimhand's Barcrawl played through the client: the barbarian guard hands over the card, the outpost's gate
 * sends a player who has not finished back to him, all ten bars sell their drinks, each from one more choice in the
 * barkeeper's own talk or for the card used on them, a relog, the card read, the player too drunk to read it, the guard
 * taking it, and the gate open. A miniquest: no scroll on completion, no points.
 */
describe("Alfred Grimhand's Barcrawl", () => {
    const SEED = 127;
    const QUEST = 'rs:alfred_grimhands_barcrawl';
    const INVENTORY_TAB = 3;
    const SCROLL = 220;
    const BY_THE_GATE = { x: 2543, y: 3570, level: 0 };
    const THROUGH_THE_GATE = '2546,3570,0';
    const GATE = 2115;
    const BARMAN = 849;
    const STARTING_COINS = 500;
    const BARCRAWL = "I'm doing Alfred Grimhand's Barcrawl.";
    /** The barkeepers by NPC id, and where the world spawns them. */
    const BARS = {
        blueMoon: { npc: 733, at: { x: 3226, y: 3399, level: 0 } },
        jollyBoar: { npc: 731, at: { x: 3277, y: 3488, level: 0 } },
        rustyAnchor: { npc: 734, at: { x: 3045, y: 3257, level: 0 } },
        // Before the bar, with Emily behind it
        risingSun: { npc: 736, at: { x: 2956, y: 3372, level: 0 } },
        blurberry: { npc: 848, at: { x: 2480, y: 3490, level: 1 } },
        deadMansChest: { npc: 735, at: { x: 2797, y: 3155, level: 0 } },
        dragonInn: { npc: 739, at: { x: 2556, y: 3078, level: 0 } },
        flyingHorse: { npc: 738, at: { x: 2575, y: 3320, level: 0 } },
        forestersArms: { npc: 737, at: { x: 2690, y: 3493, level: 0 } },
        karamjaSpirits: { npc: 568, at: { x: 2925, y: 3143, level: 0 } },
    };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const quest = () => server().getQuest(QUEST);
    const signed = (): string[] => quest().metadata.signed ?? [];
    const held = (key: string) => server().inventory.amount(id(key));
    const where = () => `${server().position.x},${server().position.y},${server().position.level}`;
    const chat = async (): Promise<string[]> => (await player.look(0)).chat.map(line => line.text);
    const goTo = async (at: { x: number; y: number; level: number }) => {
        server().teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };
    /** An NPC by id in view and in the mouse's reach: they wander, so the camera swings round to one off screen. */
    const npcInReach = async (npcId: number, option: string) => {
        for (let tries = 0; ; tries++) {
            const npc = (await player.look(10)).entities.find(seen => seen.type === 'npc' && seen.id === npcId);
            const menu = npc ? await player.menuFor(npc.ref).catch(() => null) : null;
            const row = menu?.menu.find(each => each.option.startsWith(option));
            if (npc && row) {
                return { npc, row };
            }
            if (tries === 20) {
                throw new Error(`NPC ${npcId} never came within the player's reach for ${option}.`);
            }
            if (npc && !menu) {
                await player.camera('left', 20);
            }
            await time.advance(2);
        }
    };
    const talkTo = async (npcId: number, choices: string[] = []): Promise<string> => {
        const { npc } = await npcInReach(npcId, 'Talk-to');
        await player.click(npc.ref, 'Talk-to');
        const said = await talkThrough(player, time, choices, 300);
        await time.advance(1);
        return said;
    };
    /** What the last drink brought. */
    const drinking: Observation[] = [];
    /** How many ticks after a line of the last drink its hit came. */
    const hurtAfter = (line: string): number =>
        drinking.find(({ type }) => type === 'self.hit')!.tick -
        drinking.find(({ type, message }) => type === 'message.ReceiveChatboxMessage' && message === line)!.tick;
    /** Waits out a drink: the card signed for this bar, and the player free of the drink's delays. Returns what a box then says. */
    const drunkAt = async (bar: string): Promise<string[]> => {
        drinking.length = 0;
        for (let tick = 0; tick < 40 && (!signed().includes(bar) || server().delayManager.isDelayed()); tick++) {
            drinking.push(...(await time.advance(1)).observations);
        }
        drinking.push(...(await time.advance(2)).observations);
        const { widgets } = await player.interfaces();
        const box = [...(widgets.dialogue ?? []), ...(widgets.chatbox ?? [])]
            .filter(widget => widget.visible && widget.text)
            .map(widget => widget.text!);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        return box;
    };
    /** Uses the card on a barkeeper, as a player does. */
    const useCardOn = async (npcId: number): Promise<string> => {
        await npcInReach(npcId, 'Talk-to');
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id('rs:barcrawl_card'))}`, 'Use');
        await time.advance(1);
        const { npc, row } = await npcInReach(npcId, 'Use');
        await player.click(npc.ref, row.option);
        return talkThrough(player, time, [], 120);
    };
    /** Orders a bar's drink from its menu, and drinks it: what was said, and the last messages. */
    const orderAt = async (bar: keyof typeof BARS, choices: string[]): Promise<{ said: string; told: string[] }> => {
        await goTo(BARS[bar].at);
        const said = await talkTo(BARS[bar].npc, choices);
        await drunkAt(bar);
        return { said, told: await chat() };
    };
    const readCard = async () => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id('rs:barcrawl_card'))}`, 'Read');
        await time.advance(2);
    };
    const screenText = async (): Promise<string[]> =>
        ((await player.interfaces()).widgets.screen ?? []).filter(widget => widget.visible && widget.text).map(widget => widget.text!);
    const openGate = async () => {
        const gate = (await player.look(15)).entities.find(entity => entity.type === 'object' && entity.id === GATE)!;
        await clickInView(player, time, gate.ref, 'Open');
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: BY_THE_GATE,
            skills: { attack: 40, strength: 40, defence: 40, hitpoints: 99, smithing: 40, magic: 40 },
            inventory: [{ itemId: id('rs:coins'), amount: STARTING_COINS }],
        });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('leaves the barkeepers their own talk for everybody else', async () => {
        await goTo(BARS.risingSun.at);
        const barmaid = await talkTo(BARS.risingSun.npc, ["I don't feel like any of those."]);
        expect(barmaid).toContain('Heya! What can I get you?');
        expect(barmaid).toContain('all for only 3 coins.');
        await goTo(BARS.rustyAnchor.at);
        const bartender = await talkTo(BARS.rustyAnchor.npc, ['Have you heard any rumours here?']);
        expect(bartender).toContain('the goblins up by the mountain are arguing again');
        expect(barmaid + bartender).not.toMatch(/barcrawl/i);
        await goTo(BY_THE_GATE);
    }, 180_000);

    it('starts with the barbarian guard, who hands over a barcrawl card', async () => {
        const said = await talkTo(384, ['I want to come through this gate.', 'Looks can be deceiving, I am in fact a barbarian.']);
        expect(said).toContain('Oi, whaddya want?');
        expect(said).toContain("Barbarians only. Are you a barbarian? You don't look like one.");
        expect(said).toContain('I have the perfect challange for you... The Alfred Grimhand Barcrawl!');
        expect(said).toContain('The guard hands you a Barcrawl card');
        expect(said).toContain("When you've done all that, we'll be happy to let you in.");
        expect(quest().progress).toBe(1);
        expect(held('rs:barcrawl_card')).toBe(1);
    }, 180_000);

    it('has the gate send a player who has not finished back to the guard', async () => {
        await openGate();
        const said = await talkThrough(player, time, [], 60);
        expect(said).toContain("So, how's the Barcrawl coming along?");
        expect(said).toContain('Well come back when you have, you lightweight.');
        expect(server().position.x).toBeLessThanOrEqual(2545);
    }, 180_000);

    it("buys Uncle Humphrey's Gutrot at the Blue Moon Inn, the bartender's whole menu with it", async () => {
        await goTo(BARS.blueMoon.at);
        const attack = server().skills.attack.level;
        const said = await talkTo(BARS.blueMoon.npc, [BARCRAWL]);
        expect(said).toContain('What can I do yer for?');
        expect(said).toContain('Can you recommend where an adventurer might make his fortune?');
        expect(said).toContain('These barbarian barcrawls cause too much damage to my bar.');
        expect(said).toContain("You're going to have to pay 50 gold for the Uncle Humphrey's Gutrot.");
        await drunkAt('blueMoon');
        expect(await chat()).toEqual(
            expect.arrayContaining([
                "You drink the Uncle Humphrey's Gutrot.",
                'Your insides feel terrible.',
                'The bartender signs your card.',
            ]),
        );
        expect(held('rs:coins')).toBe(STARTING_COINS - 50);
        // stat_sub(attack, 5, 5) of 40: 5 + 2
        expect(server().skills.attack.level).toBe(attack - 7);
        expect(server().skills.hitpoints.level).toBeLessThan(99);
        // Signed: the bartender no longer offers it
        expect(await talkTo(BARS.blueMoon.npc, ['Do you know where I can get some good equipment?'])).not.toContain(BARCRAWL);
    }, 180_000);

    it('buys Olde Suspiciouse at the Jolly Boar Inn', async () => {
        await goTo(BARS.jollyBoar.at);
        const said = await talkTo(BARS.jollyBoar.npc, ["I'm doing Alfred Grimhands Barcrawl."]);
        expect(said).toContain('Can I help you?');
        expect(said).toContain('My supply of Olde Suspiciouse is starting to run low');
        await drunkAt('jollyBoar');
        expect(await chat()).toEqual(expect.arrayContaining(['Your head is spinning.', 'The bartender signs your card.']));
        expect(held('rs:coins')).toBe(STARTING_COINS - 60);
    }, 180_000);

    it('buys the Hand of Death from the Rising Sun barmaid', async () => {
        await goTo(BARS.risingSun.at);
        const said = await talkTo(BARS.risingSun.npc, [BARCRAWL]);
        expect(said).toContain("Heehee, this'll be fun!");
        expect(said).toContain('so it will cost you 70 coins.');
        await drunkAt('risingSun');
        expect(await chat()).toEqual(expect.arrayContaining(['You stumble around the room.', 'The barmaid signs your card.']));
        // In one still on film (hE2dmiDaoK4, 13 June 2013, 4:18.7)
        expect(hurtAfter('The barmaid signs your card.')).toBe(0);
        expect(held('rs:coins')).toBe(STARTING_COINS - 130);
    }, 180_000);

    it("hands the card to the Rusty Anchor's bartender for a Black Skull Ale", async () => {
        await goTo(BARS.rustyAnchor.at);
        const said = await useCardOn(BARS.rustyAnchor.npc);
        expect(said).toContain('Are you sure? You look a bit skinny for that.');
        expect(said).toContain('Ok one Black Skull Ale coming up, 8 coins please.');
        await drunkAt('rustyAnchor');
        expect(await chat()).toEqual(expect.arrayContaining(['Your vision blurs.', 'Hiccup!']));
        expect(held('rs:coins')).toBe(STARTING_COINS - 138);
    }, 180_000);

    it('keeps the card over a relog, and reads who has signed', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(signed()).toEqual(['blueMoon', 'jollyBoar', 'risingSun', 'rustyAnchor']);
        await readCard();
        expect((await player.look(0)).interfaces.screen).toBe(SCROLL);
        const card = (await screenText()).join(' | ');
        expect(card).toContain('The Official Alfred Grimhand Barcrawl!');
        expect(card).toContain('BlueMoon Inn - Completed!');
        expect(card).toContain('Rusty Anchor Inn - Completed!');
        expect(card).toContain("Blurberry's Bar - Not Completed...");
        expect(card).toContain('Karamja Spirits Bar - Not Completed...');
        server().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 180_000);

    it('is sent on to Blurberry by his barman, and hands him the card for a Fire Toad Blast', async () => {
        await goTo(BARS.blurberry.at);
        const sent = await talkTo(BARMAN, ["I'm trying to do Alfred Grimhand's barcrawl."]);
        expect(sent).toContain('Oh, another silly human come to have his mind melted?');
        expect(sent).toContain('Um... thanks?!');
        expect(signed()).not.toContain('blurberry');
        expect(await useCardOn(BARS.blurberry.npc)).toContain("I'll give you my famous Fire Toad Blast! It'll cost you 10 coins.");
        // On film nothing is said after his drink
        expect(await drunkAt('blurberry')).toEqual([]);
        expect(await chat()).toContain('Blurberry signs your card.');
        // 1.8 seconds on film (hE2dmiDaoK4, 12:00.7 to 12:02.5)
        expect(hurtAfter('Blurberry signs your card.')).toBe(3);
    }, 180_000);

    it('drinks at the other five, each from the menu', async () => {
        const deadMan = await orderAt('deadMansChest', ["I'm doing Alfred Grimhand's barcrawl."]);
        expect(deadMan.said).toContain('A bottle of rum please.');
        expect(deadMan.told).toContain('You think you see 2 bartenders signing 2 barcrawl cards.');
        const dragon = await orderAt('dragonInn', [BARCRAWL]);
        expect(dragon.said).toContain('oh and some cheap beer.');
        expect(dragon.told).toContain('You can just about make out the bartender signing your barcrawl card.');
        expect((await orderAt('flyingHorse', [BARCRAWL])).told).toContain('signing your barcrawl card');
        // In one still on film (hE2dmiDaoK4, 9:54.4)
        expect(hurtAfter('signing your barcrawl card')).toBe(0);
        expect((await orderAt('forestersArms', [BARCRAWL])).told).toContain('The bartender scrawls his signature on your card.');
        const zambo = await orderAt('karamjaSpirits', ["I'm doing Alfred Grimhand's barcrawl."]);
        expect(zambo.told).toContain('Zambo signs your card.');
        expect(signed()).toHaveLength(10);
        expect(held('rs:coins')).toBe(STARTING_COINS - 138 - (10 + 15 + 12 + 8 + 18 + 7));
        await readCard();
        expect(await chat()).toContain('You are too drunk to be able to read the barcrawl card');
        expect((await player.look(0)).interfaces.screen).toBeNull();
    }, 600_000);

    it('has the guard take the signed card, and let the player through the gate', async () => {
        await goTo(BY_THE_GATE);
        const said = await talkTo(384);
        expect(said).toContain("I tink I jusht 'bout done dem all... but I losht count...");
        expect(said).toContain('You give the card to the barbarian');
        expect(said).toContain("Yep that seems fine, you can come in now. I never learned to read, but you look like you've drunk plenty.");
        expect(quest().complete).toBe(true);
        expect(held('rs:barcrawl_card')).toBe(0);
        // A miniquest: no completion scroll, no quest points
        expect((await player.look(0)).interfaces.screen).toBeNull();
        expect(server().getQuestPoints()).toBe(0);
        expect(await talkTo(384)).toContain("'Ello friend.");
        await openGate();
        for (let tick = 0; tick < 8 && where() !== THROUGH_THE_GATE; tick++) {
            await time.advance(1);
        }
        expect(where()).toBe(THROUGH_THE_GATE);
    }, 180_000);
});
