import { findNpc } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { combatStateOf } from '@plugins/combat/core/combat-state';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { Fighter, VARROCK, teleportRunes } from './util/cut-short';

/**
 * What Prince Ali Rescue, Pirate's Treasure, Shield of Arrav, The Knight's Sword, Black Knights' Fortress and Rune Mysteries do by
 * themselves, cut short in the middle: a window shut, a teleport, a death, something dropped behind an open box, and a second player.
 * Whatever happens, nothing is got twice or for nothing, nothing is lost, the quest can go on, and nobody else's is held up.
 */
describe('six quests, cut short', () => {
    const PRINCE_ALI = 'rs:prince_ali_rescue';
    const PIRATE = 'rs:pirates_treasure';
    const ARRAV = 'rs:shield_of_arrav';
    const SWORD = 'rs:the_knights_sword';
    const FORTRESS = 'rs:black_knights_fortress';
    const RUNES = 'rs:rune_mysteries';
    const CONTINUE = 'Click here to continue';
    const INVENTORY_TAB = 3;
    type Tile = [number, number, number?];

    let scene: Scene;
    let time: Lockstep;
    let other: PlayerChannel;
    let hero: Fighter;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const held = (key: string, who = hero.player) => who.inventory.amount(gameId(key));
    const stage = (quest: string, who = hero.player) => {
        const { complete, progress } = who.getQuest(quest);
        return complete ? 'complete' : progress;
    };
    const set = (quest: string, progress: number, metadata: Record<string, unknown> = {}, who = hero.player) =>
        Object.assign(who.getQuest(quest), { progress, complete: false, metadata });
    const carry = (items: (string | [string, number])[], who = hero.player) => {
        who.inventory.clear();
        for (const item of items) {
            const [key, amount] = typeof item === 'string' ? [item, 1] : item;
            for (let each = 0; each < amount; each++) {
                who.giveItem(key);
            }
        }
    };
    const puts = async (who: Player, [x, y, level = 0]: Tile) => {
        who.teleport(new Position(x, y, level));
        await time.advance(3);
    };
    const npcOf = (key: string, level = 0): Npc | undefined =>
        scene.world.npcList.find((npc): npc is Npc => !!npc?.exists && npc.key === key && npc.position.level === level) ?? undefined;
    /** A tile one can step to from where somebody stands. */
    const nextTo = ({ position, pathfinding }: Player | Npc): Position =>
        [
            [0, -1],
            [1, 0],
            [-1, 0],
            [0, 1],
        ]
            .map(([dx, dy]) => new Position(position.x + dx, position.y + dy, position.level))
            .find(to => pathfinding.canMoveTo(position, to))!;
    /** Puts somebody beside an NPC, who stays where they are. */
    const besides = async (who: Player, npc: Npc) => {
        npc.haltRandomMovement();
        npc.walkingQueue.clear();
        const { x, y, level } = nextTo(npc);
        await puts(who, [x, y, level]);
    };
    const walksOff = async () => {
        const { x, y } = nextTo(hero.player);
        await hero.channel.walkTo(x, y);
        await time.advance(3);
        expect([hero.player.position.x, hero.player.position.y]).toEqual([x, y]);
    };
    /** Reads on, picking each choice as it is offered, until the box says this. */
    const readsTo = async (text: string, choices: string[] = [], channel = hero.channel) => {
        const talk = new Conversation(channel, time);
        const left = [...choices];
        for (let step = 0; step < 90; step++) {
            const shown = await talk.text();
            if (shown.join(' ').includes(text)) {
                return;
            }
            const next = left.length > 0 && shown.includes(left[0]) ? left.shift()! : shown.includes(CONTINUE) ? CONTINUE : null;
            if (next) {
                await talk.click(next).catch(() => time.advance(1));
            } else {
                await time.advance(1);
            }
        }
        throw new Error(`never got to "${text}"; the box says ${JSON.stringify(await talk.text())}`);
    };
    const goesOn = async (channel = hero.channel) => new Conversation(channel, time).click(CONTINUE);
    const box = async (channel = hero.channel) => (await new Conversation(channel, time).text()).join(' ');
    const talksTo = async (name: string) => hero.clicks('Talk-to', each => each.type === 'npc' && each.name === name);
    const slotOf = (key: string) => hero.player.inventory.findIndex(gameId(key));
    const picks = async (key: string, option: string) => {
        await hero.channel.openTab(INVENTORY_TAB);
        await time.advance(1);
        await hero.channel.click(`item:${slotOf(key)}`, option);
        await time.advance(1);
    };
    const uses = async (key: string, on: (each: EntityView) => boolean) => {
        await hero.inReach('', on);
        await picks(key, 'Use');
        const ref = await hero.inReach('Use', on);
        const row = (await hero.channel.menuFor(ref)).menu.find(each => each.option.startsWith('Use'))!;
        await hero.channel.click(ref, row.option);
    };
    /** Every line the server tells somebody from now on. */
    const listensTo = (who: Player): string[] => {
        const told: string[] = [];
        const { sendMessage } = who;
        who.sendMessage = ((line: string, ...rest: []) => {
            told.push(String(line));
            return sendMessage.call(who, line, ...rest);
        }) as never;
        return told;
    };
    /** Reads on through whatever boxes are left, however the talk ends. */
    const readsOut = async (boxes = 5) => {
        for (let box = 0; box < boxes; box++) {
            await goesOn().catch(() => undefined);
            await time.advance(1);
        }
    };
    const until = async (what: string, so: () => boolean, atMost = 40) => {
        for (let tick = 0; tick < atMost; tick++) {
            if (so()) {
                return;
            }
            await time.advance(1);
        }
        throw new Error(`waited ${atMost} ticks for ${what}`);
    };
    const leavesAndComesBack = async () => {
        await hero.shutsTheWindow();
        await hero.untilGone();
        await hero.comesBack();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2512, leaveOutNpcSpawns: [] });
        const skills = { attack: 99, strength: 99, defence: 99, hitpoints: 99, magic: 50 };
        const settings = { autoRetaliateEnabled: false };
        scene.placePlayer({ at: { x: 3222, y: 3218 }, skills, settings });
        scene.placeSecondPlayer({ at: { x: 3222, y: 3219 }, skills, settings });
        const begun = await scene.begin();
        ({ time, player: other } = begun);
        hero = new Fighter(scene, time, begun.second!);
        await time.advance(2);
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    describe('Prince Ali Rescue', () => {
        const KIT = ['rs:bronze_key', 'rs:wig', 'rs:pink_skirt', 'rs:paste'];
        const IN_THE_CELL: Tile = [3123, 3242];
        /** The prince where he stands, as himself or in Keli's clothes: the same NPC under another number. */
        const prince = (key = 'rs:prince_ali') => {
            const he = npcOf('rs:prince_ali');
            return he?.id === findNpc(key).gameId ? he : undefined;
        };
        const keli = () => npcOf('rs:lady_keli');

        it('leaves Keli and the rope to whoever walks off from the box, or teleports from it', async () => {
            set(PRINCE_ALI, 40);
            carry(['rs:rope']);
            await besides(hero.player, keli()!);
            await uses('rs:rope', each => each.type === 'npc' && each.name === 'Lady Keli');
            await readsTo('You overpower Keli');
            await walksOff();
            expect([held('rs:rope'), stage(PRINCE_ALI), !!keli(), await box()]).toEqual([1, 40, true, '']);

            teleportRunes().forEach(rune => hero.player.giveItem(rune));
            await besides(hero.player, keli()!);
            await uses('rs:rope', each => each.type === 'npc' && each.name === 'Lady Keli');
            await readsTo('You overpower Keli');
            await hero.teleports();
            expect(Math.abs(hero.player.position.x - VARROCK.x)).toBeLessThan(8);
            expect([held('rs:rope'), stage(PRINCE_ALI), !!keli(), await box()]).toEqual([1, 40, true, '']);
        }, 240_000);

        it('has the prince himself again soon after his rescuer shuts the window, for the next one to find', async () => {
            set(PRINCE_ALI, 50);
            carry(KIT);
            await puts(hero.player, IN_THE_CELL);
            await talksTo('Prince Ali');
            await readsTo('Thank you my friend');
            expect([!!prince('rs:prince_ali:921'), stage(PRINCE_ALI)]).toEqual([true, 100]);
            await hero.shutsTheWindow();
            await hero.untilGone();
            await until('the prince himself', () => !!prince(), 210);
            await hero.comesBack();
            expect([stage(PRINCE_ALI), ...KIT.map(key => held(key))]).toEqual([100, 0, 0, 0, 0]);
        }, 300_000);

        it('does not keep the prince for as long as somebody leaves his thanks on the screen', async () => {
            set(PRINCE_ALI, 50);
            carry(KIT);
            await puts(hero.player, IN_THE_CELL);
            await talksTo('Prince Ali');
            await readsTo('Thank you my friend');
            await until('the prince himself', () => !!prince(), 110);
            await goesOn();
            await readsTo('The prince has escaped, well done!');
            await goesOn();
        }, 240_000);

        it('has Hassan pay once, whenever the window is shut', async () => {
            set(PRINCE_ALI, 100);
            carry([]);
            await besides(hero.player, npcOf('rs:hassan')!);
            await talksTo('Hassan');
            await readsTo('I am authorised to pay you 700 coins.');
            await leavesAndComesBack();
            expect([held('rs:coins'), stage(PRINCE_ALI)]).toEqual([0, 100]);
            for (let talk = 0; talk < 2; talk++) {
                await besides(hero.player, npcOf('rs:hassan')!);
                await talksTo('Hassan');
                await readsTo(CONTINUE);
                await readsOut();
                expect([held('rs:coins'), stage(PRINCE_ALI)]).toEqual([700, 'complete']);
                hero.player.interfaceState.closeAllSlots();
                await time.advance(1);
            }
        }, 300_000);
    });

    describe('Shield of Arrav', () => {
        const HALVES = ['rs:broken_shield', 'rs:broken_shield:765'];
        const drops = async (key: string) => picks(key, 'Drop');

        it('gets nobody two certificates for halves dropped behind the box', async () => {
            set(ARRAV, 300);
            carry(HALVES);
            await besides(hero.player, npcOf('rs:curator')!);
            await talksTo('Curator');
            await readsTo('Please hand over the shield.');
            for (const half of HALVES) {
                await drops(half);
            }
            expect(HALVES.map(key => held(key))).toEqual([0, 0]);
            for (let box = 0; box < 5; box++) {
                await goesOn().catch(() => undefined);
                await time.advance(1);
            }
            expect(held('rs:certificate')).toBe(0);
        }, 180_000);

        it('has the king pay nobody for a certificate they have dropped', async () => {
            set(ARRAV, 300);
            carry(['rs:certificate']);
            await besides(hero.player, npcOf('rs:king_roald', 0)!);
            await talksTo('King Roald');
            await readsTo('That comes to exactly 600 gold coins!');
            await drops('rs:certificate');
            for (let box = 0; box < 5; box++) {
                await goesOn().catch(() => undefined);
                await time.advance(1);
            }
            expect([held('rs:coins'), stage(ARRAV)]).toEqual([0, 300]);
        }, 180_000);

        it('lets nobody into either gang for what they have dropped', async () => {
            set(ARRAV, 200);
            carry([['rs:phoenix_crossbow', 2]]);
            await besides(hero.player, npcOf('rs:katrine')!);
            await talksTo('Katrine');
            await readsTo('Yes, I have.');
            await drops('rs:phoenix_crossbow');
            await drops('rs:phoenix_crossbow');
            for (let box = 0; box < 4; box++) {
                await goesOn().catch(() => undefined);
                await time.advance(1);
            }
            expect(stage(ARRAV)).toBe(200);
        }, 180_000);

        it('buys no more furs than it pays for when the window is shut in the middle', async () => {
            carry([['rs:grey_wolf_fur', 8]]);
            await besides(hero.player, npcOf('rs:varrock_baraek')!);
            await talksTo('Baraek');
            await readsTo('Yep, sounds fine.', ['Would you like to buy my grey wolf fur?']);
            const talk = new Conversation(hero.channel, time);
            await talk.click('Yep, sounds fine.');
            await readsTo(CONTINUE);
            await goesOn();
            await until('the first of them sold', () => held('rs:grey_wolf_fur') < 8);
            await leavesAndComesBack();
            expect(held('rs:coins')).toBe(120 * (8 - held('rs:grey_wolf_fur')));
        }, 240_000);

        it('leaves the hideout door shut behind two who go through together', async () => {
            const DOOR = { x: 3247, y: 9779 };
            for (const who of [hero.player, them()]) {
                set(ARRAV, 9, {}, who);
            }
            await puts(hero.player, [3248, 9779]);
            await puts(them(), [3246, 9779]);
            const door = `object:2397@${DOOR.x},${DOOR.y}`;
            await hero.channel.click(door, 'Open');
            await time.advance(1);
            await other.click(door, 'Open').catch(() => undefined);
            await time.advance(12);
            const seen = (await hero.channel.look(6)).entities.filter(each => each.type === 'object' && [2397, 1532].includes(each.id!));
            expect(seen.map(({ id, at }) => [id, at.x, at.y])).toEqual([[2397, DOOR.x, DOOR.y]]);
            // Shut for one who is no Phoenix
            set(ARRAV, 0, {}, hero.player);
            await puts(hero.player, [3247, 9781]);
            await hero.channel.walkTo(3247, 9778);
            await time.advance(6);
            expect(hero.player.position.y).toBeGreaterThan(9779);
        }, 180_000);
    });

    describe("Pirate's Treasure", () => {
        const CHEST = { x: 3218, y: 3396 };
        const isChest = (each: EntityView) => each.type === 'object' && each.at?.x === CHEST.x && each.at?.y === CHEST.y;
        const unlocks = async (): Promise<string[]> => {
            set(PIRATE, 2);
            carry(['rs:chest_key']);
            await puts(hero.player, [3219, 3395, 1]);
            const told = listensTo(hero.player);
            await uses('rs:chest_key', isChest);
            await until('the lid', () => told.includes('You unlock the chest.'));
            await time.advance(2);
            return told;
        };

        it("leaves the key to whoever shuts the window before Hector's message is out of the chest", async () => {
            await unlocks();
            await leavesAndComesBack();
            const saved = [held('rs:chest_key'), held('rs:pirate_message')];
            expect(saved.reduce((sum, amount) => sum + amount)).toBe(1);
            if (saved[0] === 1) {
                const told = await unlocks();
                await until('the message', () => told.includes('You take the message from the chest.'));
                expect([held('rs:chest_key'), held('rs:pirate_message')]).toEqual([0, 1]);
            }
        }, 300_000);

        it('hands no message out of the chest to one who has died before it', async () => {
            const told = await unlocks();
            await hero.dies();
            await time.advance(6);
            expect(told).not.toContain('You take the message from the chest.');
            expect(held('rs:chest_key') + held('rs:pirate_message')).toBeLessThanOrEqual(1);
        }, 180_000);

        it("opens Hector's chest to two at once, each to their own message", async () => {
            const both = [hero.player, them()];
            both.forEach(who => {
                set(PIRATE, 2, {}, who);
                carry(['rs:chest_key'], who);
            });
            await puts(hero.player, [3219, 3395, 1]);
            await puts(them(), [3218, 3395, 1]);
            await other.openTab(INVENTORY_TAB);
            await time.advance(1);
            await other.click(`item:${them().inventory.findIndex(gameId('rs:chest_key'))}`, 'Use');
            await time.advance(1);
            const theirs = (await other.look(6)).entities.find(isChest)!;
            const row = (await other.menuFor(theirs.ref)).menu.find(each => each.option.startsWith('Use'))!;
            await uses('rs:chest_key', isChest);
            await other.click(theirs.ref, row.option);
            // The one of them has a step to walk to it first
            await until('both messages', () => both.every(who => held('rs:pirate_message', who) > 0), 20);
            expect(both.map(who => [held('rs:chest_key', who), held('rs:pirate_message', who)])).toEqual([
                [0, 1],
                [0, 1],
            ]);
        }, 180_000);

        it('has Luthas pay for a crate once, whenever the window is shut', async () => {
            set(PIRATE, 1, { employed: 1, crateBananas: 10, crateRum: 1 });
            carry([]);
            await besides(hero.player, npcOf('rs:luthas')!);
            await talksTo('Luthas');
            await readsTo("Well done, here's your payment.");
            await leavesAndComesBack();
            expect([held('rs:coins'), hero.player.getQuest(PIRATE).metadata.crateBananas]).toEqual([0, 10]);
            await besides(hero.player, npcOf('rs:luthas')!);
            await talksTo('Luthas');
            await readsTo("Well done, here's your payment.");
            await goesOn();
            await until('the coins', () => held('rs:coins') > 0);
            await leavesAndComesBack();
            const { crateBananas, crateRum } = hero.player.getQuest(PIRATE).metadata;
            expect([held('rs:coins'), crateBananas, crateRum]).toEqual([30, 0, 2]);
            await besides(hero.player, npcOf('rs:luthas')!);
            await talksTo('Luthas');
            await readsTo("Hello I'm Luthas");
            expect(held('rs:coins')).toBe(30);
        }, 300_000);

        it('has the treasure still in the ground for one who shuts the window over the hole', async () => {
            const digs = async () => {
                await puts(hero.player, [2999, 3383]);
                const told = listensTo(hero.player);
                await picks('rs:spade', 'Dig');
                await until('the hole', () => told.includes('You dig a hole in the ground...'));
            };
            set(PIRATE, 3, { gardenerCame: true });
            carry(['rs:spade']);
            await digs();
            await leavesAndComesBack();
            const done = stage(PIRATE) === 'complete';
            expect(held('rs:casket:7956')).toBe(done ? 1 : 0);
            if (!done) {
                await digs();
                await until('the treasure', () => stage(PIRATE) === 'complete');
                expect(held('rs:casket:7956')).toBe(1);
            }
        }, 300_000);

        it('takes the gardener away from one who teleports, or dies', async () => {
            const gardener = () =>
                scene.world.npcList.find(npc => npc?.exists && npc.key === 'rs:gardener' && npc.instance === hero.player.personalInstance);
            for (const goes of [() => hero.teleports(), () => hero.dies()]) {
                set(PIRATE, 3, {});
                carry(['rs:spade']);
                teleportRunes().forEach(rune => hero.player.giveItem(rune));
                await puts(hero.player, [2999, 3383]);
                await picks('rs:spade', 'Dig');
                await until('the gardener', () => !!gardener());
                const arrow = jest.spyOn(hero.player.outgoingPackets, 'hideHintIcon');
                await goes();
                await time.advance(3);
                expect([gardener() ?? null, arrow.mock.calls.length, hero.stands().foes]).toEqual([null, 1, []]);
                arrow.mockRestore();
                hero.heal();
            }
        }, 240_000);

        it("has the rum in Wydin's crate once, whenever the window is shut", async () => {
            set(PIRATE, 1, { employed: 2, crateRum: 2 });
            carry([]);
            await puts(hero.player, [3009, 3206]);
            const told = listensTo(hero.player);
            await hero.clicks('Search', each => each.type === 'object' && each.id === 2071);
            await until('the search', () => told.includes('There are a lot of bananas in the crate.'));
            await leavesAndComesBack();
            const inCrate = hero.player.getQuest(PIRATE).metadata.crateRum === 2 ? 1 : 0;
            expect(held('rs:karamjan_rum') + inCrate).toBe(1);
        }, 240_000);
    });

    describe("The Knight's Sword", () => {
        it('has Thurgo neither fed by a pie nor working with iron that is no longer there', async () => {
            const thurgo = () => npcOf('rs:thurgo')!;
            set(SWORD, 2);
            carry(['rs:redberry_pie:0']);
            await besides(hero.player, thurgo());
            await talksTo('Thurgo');
            await readsTo('You hand over the pie.', ['Would you like some redberry pie?']);
            await picks('rs:redberry_pie:0', 'Drop');
            await readsOut();
            expect([held('rs:redberry_pie:0'), stage(SWORD)]).toEqual([0, 2]);

            set(SWORD, 6);
            carry(['rs:blurite_ore', ['rs:iron_bar', 2]]);
            await besides(hero.player, thurgo());
            await talksTo('Thurgo');
            await readsTo('Thurgo starts to make the sword.');
            await picks('rs:iron_bar', 'Drop');
            await readsOut();
            expect(['rs:blurite_sword', 'rs:blurite_ore', 'rs:iron_bar'].map(key => held(key))).toEqual([0, 1, 1]);
        }, 240_000);

        it('hands the squire the sword once, whenever the window is shut', async () => {
            const smithing = () => hero.player.skills.smithing.exp;
            set(SWORD, 6);
            carry(['rs:blurite_sword']);
            const before = smithing();
            const gives = async () => {
                await besides(hero.player, npcOf('rs:squire')!);
                await talksTo('Squire');
                await readsTo('You give the sword to the squire.');
            };
            await gives();
            await leavesAndComesBack();
            expect([held('rs:blurite_sword'), stage(SWORD), smithing()]).toEqual([1, 6, before]);
            await gives();
            await goesOn();
            await until('the scroll', () => stage(SWORD) === 'complete');
            const earned = smithing();
            expect([held('rs:blurite_sword'), earned > before]).toEqual([0, true]);
            await leavesAndComesBack();
            expect([held('rs:blurite_sword'), stage(SWORD), smithing()]).toEqual([0, 'complete', earned]);
        }, 300_000);

        it('has Sir Vyvin look the other way while a friend talks to him, and back once they have done', async () => {
            const vyvin = npcOf('rs:sir_vyvin', 2)!;
            vyvin.haltRandomMovement();
            // Beside whoever searches the cupboard
            vyvin.teleport(new Position(2983, 3334, 2));
            await besides(them(), vyvin);
            set(SWORD, 5);
            carry([]);
            await puts(hero.player, [2984, 3335, 2]);
            const cupboard = (each: EntityView) => each.type === 'object' && each.at?.x === 2984 && each.at?.y === 3336;
            await hero.clicks('Open', cupboard);
            await time.advance(3);
            await hero.clicks('Search', cupboard);
            await readsTo('HEY! Just WHAT do you THINK you are DOING???');
            await readsOut();
            expect([held('rs:portrait'), await box()]).toEqual([0, '']);
            await clickInView(other, time, `npc:${vyvin.worldIndex}`, 'Talk-to');
            await readsTo('Greetings traveller.', [], other);
            await hero.clicks('Search', cupboard);
            await readsTo('You find a small portrait');
            await readsOut();
            expect(held('rs:portrait')).toBe(1);
            // The friend has walked off from it, or shut the window
            them().interfaceState.closeAllSlots();
            await readsOut();
            carry([]);
            await hero.clicks('Search', cupboard);
            await readsTo('HEY! Just WHAT do you THINK you are DOING???');
            await readsOut();
            expect(held('rs:portrait')).toBe(0);
            vyvin.resumeWandering();
        }, 240_000);
    });

    describe("Black Knights' Fortress", () => {
        const DOSSIER_BOX = 216;
        const reads = async () => {
            set(FORTRESS, 1);
            carry(['rs:dossier']);
            teleportRunes().forEach(rune => hero.player.giveItem(rune));
            await puts(hero.player, [2958, 3337, 2]);
            await picks('rs:dossier', 'Read');
            await until('the box', () => hero.player.interfaceState.chatboxWidget?.widgetId === DOSSIER_BOX, 6);
        };

        it('leaves the dossier to one who walks off, teleports or shuts the window before it explodes', async () => {
            await reads();
            await walksOff();
            await time.advance(9);
            expect([held('rs:dossier'), await box()]).toEqual([1, '']);
            await reads();
            await hero.teleports();
            await time.advance(6);
            // Varrock's square is Romeo's, who goes up to strangers: a box of his may be open, and no longer the dossier's
            expect([held('rs:dossier'), hero.player.interfaceState.chatboxWidget?.widgetId === DOSSIER_BOX]).toEqual([1, false]);
            hero.player.interfaceState.closeAllSlots();
            await reads();
            await hero.shutsTheWindow();
            await hero.comesBack();
            await time.advance(10);
            expect([held('rs:dossier'), stage(FORTRESS)]).toEqual([1, 1]);
        }, 300_000);

        it('hears the plan out again after the window is shut in the middle of it, and stands straight', async () => {
            set(FORTRESS, 1);
            await puts(hero.player, [3026, 3507]);
            await hero.clicks('Listen-at', each => each.type === 'object' && each.id === 2342);
            await readsTo('ingredient for me.');
            await leavesAndComesBack();
            expect([stage(FORTRESS), hero.stands().held]).toEqual([1, false]);
            await hero.clicks('Listen-at', each => each.type === 'object' && each.id === 2342);
            await readsTo('Yeth, Mithtreth.');
            await goesOn();
            expect(stage(FORTRESS)).toBe(2);
        }, 300_000);
    });

    describe("The Black Knights' secret ways", () => {
        /** Into the meeting past the guard's warning, and the knights set on them. */
        const breaksIn = async () => {
            set(FORTRESS, 1);
            carry([]);
            teleportRunes().forEach(rune => hero.player.giveItem(rune));
            hero.heal();
            await puts(hero.player, [3019, 3515]);
            await hero.clicks('Open', each => each.type === 'object' && each.id === 2338 && each.at?.x === 3020);
            const GOES_IN = "I don't care. I'm going in anyway.";
            await readsTo(GOES_IN);
            // The client draws the options once before they can be clicked, and the player then says it in a box of their own
            await time.advance(1);
            await new Conversation(hero.channel, time).click(GOES_IN);
            await readsTo(CONTINUE);
            await time.advance(1);
            await goesOn();
            await until('the knights', () => hero.stands().foes.length > 0);
        };

        it('has the knights leave off whoever teleports out of the meeting, or is gone from the world', async () => {
            await breaksIn();
            await hero.teleports();
            await time.advance(3);
            expect([Math.abs(hero.player.position.x - VARROCK.x) < 8, hero.stands().foes]).toEqual([true, []]);

            await breaksIn();
            const gone = hero.player;
            await hero.shutsTheWindow();
            await hero.untilGone();
            await time.advance(3);
            expect(scene.world.npcList.filter(npc => npc?.exists && combatStateOf(npc).target === gone).length).toBe(0);
            await hero.comesBack();
            expect(hero.stands().held).toBe(false);
        }, 360_000);

        it('lets one of two through the secret wall when they push it at once, shuts it behind them, and then the other', async () => {
            const WALL = { x: 3030, y: 3510 };
            await puts(hero.player, [WALL.x, 3510, 1]);
            await puts(them(), [WALL.x, 3509, 1]);
            const wall = `object:2341@${WALL.x},${WALL.y}`;
            const wallNow = async () =>
                (await hero.channel.look(6)).entities
                    .filter(each => each.type === 'object' && [2341, 17142].includes(each.id!))
                    .map(({ id, at }) => [id, at.x, at.y]);
            const sides = () => [hero.player.position.y, them().position.y];
            await hero.channel.click(wall, 'Push');
            await other.click(wall, 'Push');
            await time.advance(12);
            // The first to push has it swung away from the other's hands for two ticks: Lost City 377's loc_change does the same
            const passed = sides();
            expect([
                [3509, 3509],
                [3510, 3510],
            ]).toContainEqual(passed);
            expect(await wallNow()).toEqual([[2341, WALL.x, WALL.y]]);
            const [left, channel] = passed[0] === 3510 ? [hero.player, hero.channel] : [them(), other];
            const stood = left.position.y;
            await channel.click(wall, 'Push');
            await time.advance(12);
            expect(left.position.y).not.toBe(stood);
            expect(await wallNow()).toEqual([[2341, WALL.x, WALL.y]]);
        }, 180_000);
    });

    describe('Rune Mysteries', () => {
        it('has Sedridor cast again for one who shuts the window while he casts, and give one package', async () => {
            const sedridor = npcOf('rs:sedridor')!;
            set(RUNES, 3);
            carry([]);
            await besides(hero.player, sedridor);
            const casts = jest.spyOn(sedridor, 'playAnimation');
            await talksTo('Sedridor');
            await readsTo('will be able to teleport it back here');
            await goesOn();
            await until('the cast', () => casts.mock.calls.flat().includes(1818));
            await leavesAndComesBack();
            const first = held('rs:research_package');
            expect(first).toBeLessThanOrEqual(1);
            if (first === 0) {
                await besides(hero.player, sedridor);
                await talksTo('Sedridor');
                await readsTo('Ok, I have retrieved it.');
                await goesOn();
            }
            expect(held('rs:research_package')).toBe(1);
            casts.mockRestore();
        }, 300_000);

        it('takes the talisman or goes no further', async () => {
            const sedridor = npcOf('rs:sedridor')!;
            set(RUNES, 1);
            carry(['rs:air_talisman']);
            await besides(hero.player, sedridor);
            await talksTo('Sedridor');
            await readsTo('Ok, here you are.', ["I'm looking for the head wizard."]);
            await picks('rs:air_talisman', 'Drop');
            const talk = new Conversation(hero.channel, time);
            await talk.click('Ok, here you are.').catch(() => undefined);
            for (let box = 0; box < 4; box++) {
                await goesOn().catch(() => undefined);
                await time.advance(1);
            }
            expect(stage(RUNES)).toBe(1);
        }, 180_000);
    });
});
