import { findItem } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { dialogueLine, readJournal, talkThrough, talkUntil } from './talk';
import type { Lockstep } from './time';

/**
 * Sheep Shearer played through the client: Fred's start as recording 1718 has it, five balls of wool handed in, a
 * relog, The Thing (the penguin in a sheep's coat) sheared at and told to Fred, one more ball, and the last fourteen for the pay:
 * 60 coins and 150 Crafting experience.
 */
describe('Sheep Shearer', () => {
    const SEED = 59;
    /** In Fred's farmhouse yard, beside him. */
    const BESIDE_FRED = { x: 3190, y: 3272 };
    /** Fred's sheep field, east of the farmhouse. */
    const IN_THE_FIELD = { x: 3200, y: 3268 };
    const FLOCK = ['rs:sheep', 'rs:ram', 'rs:spy_penguin_sheep'];
    const QUEST = 'rs:sheep_shearer';
    /** The world map's general store and spinning wheel icons as items (Jagex's ..._icon_dummy). */
    const GENERAL_STORE_ICON = 5094;
    const CRAFTING_ICON = 7670;
    /** The Thing's the_thing_shear, and the shearing sound (shear_sheep). */
    const THE_THING_SHEAR = 3570;
    const SHEAR_ONCE_SOUND = 760;
    const ESCAPE_SOUND = 686;
    /** The pair of shears on Fred's table (Lost City 377's rework). */
    const SHEARS_ON_THE_TABLE = { x: 3192, y: 3272 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const stage = () => server().getQuest(QUEST).progress;
    const balls = () => server().inventory.findAll(id('rs:ball_of_wool')).length;
    const messages = (observations: Observation[]): string[] =>
        observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message));

    const goUpToFred = async (): Promise<void> => {
        const fred = (await player.look(6)).entities.find(entity => entity.type === 'npc' && entity.name === 'Fred the Farmer')!;
        await player.click(fred.ref, 'Talk-to');
    };
    const talkToFred = async (choices: string[] = [], maxTicks?: number): Promise<string> => {
        await goUpToFred();
        return talkThrough(player, time, choices, maxTicks);
    };
    /** Talks to him until this line is on the screen, and leaves it there. */
    const talkToFredUntil = async (line: string): Promise<void> => {
        await goUpToFred();
        await talkUntil(player, time, interfaces => dialogueLine(interfaces, line) !== undefined, ["I'm back!"]);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        // No shears yet: Fred's lesson sends the player to the pair on his table
        scene.placePlayer({ at: BESIDE_FRED, inventory: Array(5).fill(id('rs:ball_of_wool')) });
        ({ player, time } = await scene.begin());
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    describe('starting it', () => {
        let said: string;

        let boxes: Observation[];

        beforeAll(async () => {
            // Every packet the client takes while the talk goes on
            const seen: Observation[] = [];
            const advance = time.advance.bind(time);
            time.advance = async (ticks?: number) => {
                const result = await advance(ticks);
                seen.push(...result.observations);
                return result;
            };
            said = await talkToFred(
                [
                    "I'm looking for a quest.",
                    'What do you mean, The Thing?',
                    'Yes okay. I can do that.',
                    "Err. No, I don't know actually.",
                    "I don't know how to spin wool, sorry.",
                ],
                // The whole lesson, shearing and spinning
                200,
            );
            time.advance = advance;
            boxes = seen.filter(each => each.type === 'message.SetWidgetItemModel' || each.type === 'message.SetWidgetPosition');
        }, 120_000);

        it("teaches with the map's own icons, drawn at 250 and moved down 16, as Lost City 377's rework does", () => {
            // A box's wrapped lines arrive out of order (talkThrough): each box's first line
            expect(said).toContain('General Stores are marked on the map by this');
            expect(said).toContain('This icon denotes a Spinning Wheel on the world');
            expect(said).toContain('The nearest Spinning Wheel can be found on the first floor of Lumbridge Castle.');
            for (const icon of [GENERAL_STORE_ICON, CRAFTING_ICON]) {
                const drawn = boxes.find(each => each.type === 'message.SetWidgetItemModel' && Number(each.itemId) === icon);
                expect(drawn?.itemZoom).toBe(250);
                const moved = boxes.find(
                    each =>
                        each.type === 'message.SetWidgetPosition' &&
                        each.widgetId === drawn?.widgetId &&
                        each.childId === 0 &&
                        each.tick === drawn?.tick,
                );
                expect([moved?.x, moved?.y]).toEqual([0, 16]);
            }
        });

        it('tells of the sheep, the twenty balls and The Thing', () => {
            expect(said).toContain('Bring me 20 balls of wool.');
            expect(said).toContain("That's why we call it The Thing, 'cos we don't know what it is.");
            expect(said).toContain('Are you going to shear my sheep or what!');
        });

        it('starts the quest when the player agrees, and asks if they can shear and spin', () => {
            expect(said).toContain('Yes okay. I can do that.');
            expect(said).not.toContain('Yes, okay.');
            expect(said).toContain('Good! Now one more thing, do you actually know how to shear a sheep?');
            expect(said).toContain("Well, first things first, you need a pair of shears, there's a pair in the house on the table.");
            expect(stage()).toBe(1);
        });

        it('has the 2009 journal, counting the balls still to collect', async () => {
            const journal = await readJournal(player, time, 'Sheep Shearer');
            expect(journal.text).toContain('I need to collect 15 more balls of wool.');
            expect(journal.clipped).toEqual([]);
            server().interfaceState.closeAllSlots();
            await time.advance(1);
        });
    });

    describe('handing in five balls, then relogging', () => {
        let said: string;

        beforeAll(async () => {
            said = await talkToFred();
            await scene.relog(time);
            await time.advance(2);
        }, 180_000);

        it('takes all five and wants fifteen more', () => {
            expect(said).toContain('You give Fred 5 balls of wool.');
            expect(said).toContain('I need 15 more before I can pay you.');
            expect(balls()).toBe(0);
        });

        it('remembers the five after the relog', () => {
            expect(stage()).toBe(6);
        });
    });

    describe('The Thing', () => {
        let tried: string[];
        let told: string;
        let observed: Observation[];
        let stood: { tick: number; at: string }[];

        beforeAll(async () => {
            // The pair of shears on Fred's table, as he says: walked up to, and seen there by the client
            await player.walkTo(SHEARS_ON_THE_TABLE.x - 1, SHEARS_ON_THE_TABLE.y);
            await time.advance(4);
            const shears = (await player.look(3)).groundItems.find(
                each => each.id === id('rs:shears') && each.at.x === SHEARS_ON_THE_TABLE.x && each.at.y === SHEARS_ON_THE_TABLE.y,
            );
            expect(shears).toBeDefined();
            // Taken server-side: the harness aims a click at floor height, and an item on a table is drawn raised, so
            // the client's menu for it comes back empty (a harness gap, not the game's)
            const lying = scene.world.globalInstance
                .getTileModifications(new Position(SHEARS_ON_THE_TABLE.x, SHEARS_ON_THE_TABLE.y, 0))
                .mods.worldItems.find(item => item.itemId === id('rs:shears'))!;
            scene.world.globalInstance.despawnWorldItem(lying);
            server().giveItem(id('rs:shears'));
            await time.advance(1);
            expect(server().inventory.has(id('rs:shears'))).toBe(true);
            // Out in the open field east of the farmhouse, where the client can see it
            server().teleport(new Position(IN_THE_FIELD.x, IN_THE_FIELD.y));
            // Without those that graze there: one that steps into its way as it sets off costs it a tick
            const grazing = scene.world.npcList.filter(
                npc =>
                    npc?.exists &&
                    FLOCK.some(key => npc.key.startsWith(key)) &&
                    npc.position.withinInteractionDistance(server().position, 10),
            );
            grazing.forEach(npc => npc!.despawn());
            const theThing = await scene.world.spawnNpc('rs:spy_penguin_sheep', new Position(IN_THE_FIELD.x + 2, IN_THE_FIELD.y), 'WEST');
            await time.advance(3);
            const seen = (await player.look(5)).entities.find(entity => entity.type === 'npc' && entity.index === theThing.worldIndex)!;
            await player.click(seen.ref, 'Shear');
            tried = [];
            observed = [];
            stood = [];
            for (let tick = 0; tick < 14; tick++) {
                const { observations } = await time.advance(1);
                observed.push(...observations);
                tried.push(...messages(observations));
                stood.push({ tick: time.tick, at: theThing.position.key });
            }
            server().teleport(new Position(BESIDE_FRED.x, BESIDE_FRED.y));
            await time.advance(3);
            told = await talkToFred(["Fred! Fred! I've seen The Thing!"]);
        }, 180_000);

        it('gets away from the shears as OSRS recorded it: a squeak, the message, and it runs', () => {
            expect(tried).toContain('The... whatever it is... manages to get away from you!');
            expect(observed.some(each => each.type === 'npc.animation' && Number(each.animation) === THE_THING_SHEAR)).toBe(true);
            const sound = (soundId: number) =>
                observed.filter(each => each.type === 'message.PlaySound' && Number(each.soundId) === soundId).map(each => each.tick);
            const sheared = observed.find(each => each.type === 'self.animation' && each.id === 893)!.tick;
            const squirmed = observed.find(each => each.type === 'npc.animation' && Number(each.animation) === THE_THING_SHEAR)!.tick;
            const told = observed.find(each => messages([each]).some(line => line.startsWith('The... whatever it is...')))!.tick;
            // It stands still under the shears, whatever it was doing before
            const held = stood.find(each => each.tick === squirmed)!.at;
            const runs = stood.find(each => each.tick > squirmed && each.at !== held)!.tick;
            expect(sound(SHEAR_ONCE_SOUND)).toEqual([sheared]);
            expect(sound(ESCAPE_SOUND)).toEqual([sheared + 1]);
            expect([squirmed, told, runs].map(tick => tick - sheared)).toEqual([1, 3, 4]);
        });

        it('gives the player something to tell Fred, who does not believe them', () => {
            expect(told).toContain('What are you doing on my land?');
            expect(told).toContain("Well ... it's just two Penguins; Penguins disguised as a sheep.");
            expect(told).toContain('Have you been out in the sun too long?');
        });
    });

    describe('a ball dropped while Fred asks for it', () => {
        it('is neither taken nor counted', async () => {
            server().giveItem(id('rs:ball_of_wool'));
            await time.advance(1);
            const counted = stage();
            await talkToFredUntil("Give 'em here then.");
            server().removeFirstItem(id('rs:ball_of_wool'));
            expect(await talkThrough(player, time, [], 40)).not.toContain('You give Fred');
            expect(stage()).toBe(counted);
        }, 120_000);
    });

    describe('one more, then the last fourteen balls', () => {
        let one: string;
        let said: string;
        let scroll: string[];
        let coins: number;
        let craftingBefore: number;

        beforeAll(async () => {
            craftingBefore = server().skills.crafting.exp;
            server().giveItem(id('rs:ball_of_wool'));
            await time.advance(1);
            one = await talkToFred(["I'm back!"]);
            for (let i = 0; i < 14; i++) {
                server().giveItem(id('rs:ball_of_wool'));
            }
            await time.advance(1);
            said = await talkToFred(["I'm back!"]);
            scroll = ((await player.interfaces()).widgets.screen ?? []).map(widget => widget.text ?? '');
            coins = server()
                .inventory.items.filter(item => item?.itemId === id('rs:coins'))
                .reduce((sum, item) => sum + item!.amount, 0);
        }, 120_000);

        it('calls one of them "a ball"', () => {
            expect(one).toContain('You give Fred a ball of wool.');
            expect(one).toContain('I need 14 more before I can pay you.');
        });

        it('ends with the last of them and Fred paying', () => {
            expect(said).toContain("That's the last of them.");
            // No box says so for the last
            expect(said).not.toContain('You give Fred');
            expect(said).toContain("I guess I'd better pay you then.");
            expect(balls()).toBe(0);
        });

        it('completes the quest: the scroll, 60 coins and 150 Crafting experience', () => {
            expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
            expect(scroll).toContain('You have completed the Sheep Shearer Quest!');
            expect(coins).toBe(60);
            expect(server().skills.crafting.exp - craftingBefore).toBe(150);
        });
    });

    describe('a player who logs out over "That\'s the last of them."', () => {
        beforeAll(async () => {
            // The quest once more, one ball short
            server().interfaceState.closeAllSlots();
            await talkThrough(player, time, [], 30);
            Object.assign(server().getQuest(QUEST), { complete: false, progress: 20 });
            server().giveItem(id('rs:ball_of_wool'));
            await time.advance(1);
            await talkToFredUntil("That's the last of them.");
            expect(balls()).toBe(0);
            expect(server().getQuest(QUEST).complete).toBe(false);
            await scene.relog(time);
        }, 180_000);

        it('has been paid for the wool Fred has', () => {
            expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
        });
    });
});
