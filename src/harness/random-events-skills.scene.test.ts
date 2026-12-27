import type { SkillTurn } from '@engine/action/pipe/skill-turn.action';
import { gameId } from '@engine/config/config-handler';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { attackRefused } from '@plugins/combat/core/attack-rules';
import { combatStateOf, setHitpoints } from '@plugins/combat/core/combat-state';
import { bringEvent } from '@plugins/random-events/core/events';
import type { LandscapeObject } from '@runejs/filestore';
import type { Observation } from './clock';
import { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';

/**
 * The random events of mining and woodcutting (plans/server/review/random-events.md, part 2): the rock that smokes, the golem, the
 * tree spirit, the Ent and the heads that fly off, with Bob's and Nurmof's mending. Each that ends badly costs what it should and no
 * more: a broken tool is mended for its price, and a head lies where it can be fetched.
 */
const FIELD = new Position(3222, 3218, 0);
const COPPER_ROCK = 2090;
const SMOKING_COPPER_ROCK = 2119;
const TREE = 1276;
const ENT = 'rs:tree:1719';

describe('a random event of a skill', () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let rock: LandscapeObject;
    let tree: LandscapeObject;

    const me = (): Player => scene.world.findPlayer(scene.username)!;
    const visitor = (prefix: string): Npc | undefined =>
        scene.world.npcList.find(npc => npc?.exists && npc.scripted && npc.key.startsWith(prefix)) ?? undefined;
    const held = (key: string): number => me().inventory.amount(gameId(key));
    const wielded = (): number | undefined => me().getEquippedItem('main_hand')?.itemId;
    const said = (seen: Observation[]): string[] =>
        seen.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));
    const objectThere = (id: number, at: LandscapeObject): boolean =>
        scene.world.findObjectAtLocation(me(), id, new Position(at.x, at.y, at.level)).object !== null;
    const mining = (): SkillTurn => ({ work: 'mining', object: rock });
    const cutting = (): SkillTurn => ({ work: 'woodcutting', object: tree });
    /** Everything the head of a tool lies on, near the player. */
    const lying = (key: string): Position[] => {
        const { x, y, level } = me().position;
        return Array.from(
            { length: 15 * 15 },
            (_, index) => new Position(x - 7 + (index % 15), y - 7 + Math.floor(index / 15), level),
        ).filter(tile =>
            me()
                .instance.getTileModifications(tile)
                .mods.worldItems.some(item => item.itemId === gameId(key) && !item.removed),
        );
    };
    const useOn = async (from: string, onto: string): Promise<void> => {
        // What has just been given is on the client a tick later
        await time.advance(1);
        await player.click(from, 'Use');
        const use = (await player.menuFor(onto)).menu.find(each => each.option.startsWith('Use'))!;
        await player.click(onto, use.option);
        await time.advance(3);
    };
    const slotOf = (key: string): string => `item:${me().inventory.findIndex(gameId(key))}`;
    const mender = async (name: string): Promise<string> => {
        const found = PlayerChannel.find(await player.look(8), name);
        expect(found).not.toBeNull();
        return found!.ref;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 2213 });
        scene.placePlayer({
            at: FIELD,
            skills: { hitpoints: 99, attack: 40, strength: 40, defence: 40, mining: 50, woodcutting: 50 },
            settings: { autoRetaliateEnabled: false },
        });
        rock = scene.spawnObject({ id: COPPER_ROCK, at: { x: FIELD.x, y: FIELD.y + 1 } });
        tree = scene.spawnObject({ id: TREE, at: { x: FIELD.x + 1, y: FIELD.y } });
        await scene.spawnNpc('rs:lumbridge_bob', { x: FIELD.x - 1, y: FIELD.y });
        await scene.spawnNpc('rs:nurmof', { x: FIELD.x, y: FIELD.y - 1 });
        ({ player, time } = await scene.begin());
        await player.openTab(3);
    }, 300_000);

    beforeEach(async () => {
        me().interfaceState.closeAllSlots();
        me().teleport(FIELD.copy());
        me().inventory.clear();
        me().equipment.clear();
        me().equipmentChanged();
        setHitpoints(me(), 99);
        await time.advance(3);
    });

    afterAll(async () => {
        await scene.destroy();
    });

    it('comes only of its own skill', () => {
        for (const key of ['smoking rock', 'ent']) {
            expect(bringEvent(me(), key, { work: 'cooking' })).toBe(false);
        }
        // Nothing to fly off: they have no tool
        expect(bringEvent(me(), 'pickaxe head', mining())).toBe(false);
        expect(bringEvent(me(), 'axe head', cutting())).toBe(false);
    });

    it('is a rock that smokes, bursts under a pickaxe, and is itself again', async () => {
        me().equipment.set(3, { itemId: gameId('rs:rune_pickaxe'), amount: 1 });
        me().equipmentChanged();
        me().giveItem({ itemId: gameId('rs:coins'), amount: 1500 });
        const before = me().skills.getLevel('hitpoints');
        expect(bringEvent(me(), 'smoking rock', mining())).toBe(true);
        await time.advance(2);
        expect(objectThere(SMOKING_COPPER_ROCK, rock)).toBe(true);
        const { observations } = await time.advance(18);
        expect(said(observations)).toEqual(
            expect.arrayContaining(['A spark from your pickaxe ignites the gas!', 'The blast damages your pickaxe!']),
        );
        const lost = before - me().skills.getLevel('hitpoints');
        expect(lost).toBeGreaterThanOrEqual(1);
        expect(lost).toBeLessThanOrEqual(10);
        // Rune, in the hand, and its broken self in its place there
        expect(wielded()).toBe(gameId('rs:broken_pickaxe:478'));
        expect(held('rs:copper_ore')).toBe(0);

        await time.advance(45);
        expect(objectThere(SMOKING_COPPER_ROCK, rock)).toBe(false);
        expect(objectThere(COPPER_ROCK, rock)).toBe(true);

        // Taken off and handed to Nurmof
        expect(me().unequipItem('main_hand')).toBe(true);
        await time.advance(1);
        await useOn(slotOf('rs:broken_pickaxe:478'), await mender('Nurmof'));
        const talk = new Conversation(player, time);
        const price = await talk.through(['Yes, please.']);
        expect(price.join(' ')).toContain('Would you like me to repair it for 1100gp?');
        expect([held('rs:rune_pickaxe'), held('rs:broken_pickaxe:478'), held('rs:coins')]).toEqual([1, 0, 400]);
    }, 180_000);

    it('is not set off by one who stops', async () => {
        me().giveItem(gameId('rs:bronze_pickaxe'));
        expect(bringEvent(me(), 'smoking rock', mining())).toBe(true);
        await time.advance(6);
        me().interrupt('movement');
        const { observations } = await time.advance(60);
        expect(said(observations)).not.toContain('The blast damages your pickaxe!');
        expect(held('rs:bronze_pickaxe')).toBe(1);
        expect(objectThere(COPPER_ROCK, rock)).toBe(true);
    }, 120_000);

    it('is a pickaxe head that flies off, and goes back on its handle', async () => {
        me().giveItem(gameId('rs:iron_pickaxe'));
        expect(bringEvent(me(), 'pickaxe head', mining())).toBe(true);
        const { observations } = await time.advance(4);
        expect(observations.some(o => o.type === 'message.CreateProjectile' && o.gfxId === 309)).toBe(true);
        expect([held('rs:iron_pickaxe'), held('rs:pickaxe_handle')]).toEqual([0, 1]);
        const [at] = lying('rs:iron_pick_head');
        expect(at).toBeDefined();
        const far = Math.max(Math.abs(at.x - FIELD.x), Math.abs(at.y - FIELD.y));
        expect(far).toBeGreaterThanOrEqual(1);
        expect(far).toBeLessThanOrEqual(7);

        // They can walk to it, and take it
        const head = (await player.look(10)).groundItems.find(item => item.id === gameId('rs:iron_pick_head'))!;
        await player.click(head.ref, 'Take');
        await time.advance(12);
        expect(held('rs:iron_pick_head')).toBe(1);
        await useOn(slotOf('rs:iron_pick_head'), slotOf('rs:pickaxe_handle'));
        expect([held('rs:iron_pickaxe'), held('rs:pickaxe_handle'), held('rs:iron_pick_head')]).toEqual([1, 0, 0]);
    }, 120_000);

    it('is an axe head that flies off out of the hand, and is not lost to one who logs out on it', async () => {
        me().equipment.set(3, { itemId: gameId('rs:mithril_axe'), amount: 1 });
        me().equipmentChanged();
        expect(bringEvent(me(), 'axe head', cutting())).toBe(true);
        expect(wielded()).toBe(gameId('rs:axe_handle'));
        await scene.relog(time);
        expect(wielded()).toBe(gameId('rs:mithril_axe'));
        expect(lying('rs:mithril_axe_head')).toEqual([]);

        expect(bringEvent(me(), 'axe head', cutting())).toBe(true);
        await time.advance(4);
        expect(wielded()).toBe(gameId('rs:axe_handle'));
        expect(lying('rs:mithril_axe_head')).toHaveLength(1);
        await player.openTab(3);
    }, 180_000);

    it('is an Ent in the place of the tree, which breaks the axe', async () => {
        me().giveItem(gameId('rs:steel_axe'));
        expect(bringEvent(me(), 'ent', cutting())).toBe(true);
        const begun = (await time.advance(2)).observations;
        expect(objectThere(TREE, tree)).toBe(false);
        const ent = visitor(ENT)!;
        expect([ent.position.x, ent.position.y]).toEqual([tree.x, tree.y]);
        const { observations } = await time.advance(30);
        expect(said([...begun, ...observations])).toEqual(
            expect.arrayContaining(['You swing your axe at the tree.', "That's not a tree, it's an Ent!", 'The Ent damages your axe!']),
        );
        expect([held('rs:steel_axe'), held('rs:broken_axe:498'), held('rs:logs')]).toEqual([0, 1, 0]);
        await time.advance(35);
        expect(visitor(ENT)).toBeUndefined();
        expect(objectThere(TREE, tree)).toBe(true);

        // Bob mends a steel one for nothing
        await useOn(slotOf('rs:broken_axe:498'), await mender('Bob'));
        const talk = (await new Conversation(player, time).through(['Yes, please.'])).join(' ');
        expect(talk).toContain('Would you like me to repair it for free?');
        expect([held('rs:steel_axe'), held('rs:broken_axe:498')]).toEqual([1, 0]);
    }, 180_000);

    it('is not mended for one who cannot pay', async () => {
        me().giveItem(gameId('rs:broken_axe:506'));
        me().giveItem({ itemId: gameId('rs:coins'), amount: 426 });
        await useOn(slotOf('rs:broken_axe:506'), await mender('Bob'));
        expect((await new Conversation(player, time).through([])).join(' ')).toContain("I'll need 427gp to repair that.");
        expect([held('rs:broken_axe:506'), held('rs:coins')]).toEqual([1, 426]);
    });

    it.each([
        ['rock golem', 'rs:rock_golem', 'Rrrraaarrrrggghhhh, flee human!', mining],
        ['tree spirit', 'rs:tree_spirit', 'Leave these woods and never return!', cutting],
    ])(
        "is a %s of the player's own strength, theirs alone, that lets them run",
        async (key, prefix, cry, turn) => {
            expect(bringEvent(me(), key, turn())).toBe(true);
            const { observations } = await time.advance(20);
            expect(observations.filter(o => o.type === 'npc.chat').map(o => o.text)).toContain(cry);
            const guardian = visitor(prefix)!;
            // 40 all round and 99 hitpoints is level 56 or so: the one for 41 to 60
            expect(guardian.combatLevel).toBe(79);
            expect(combatStateOf(guardian).target).toBe(me());
            expect(attackRefused(me(), guardian, 'other', 'unasked')).toBe(false);
            // Somebody else, who stands where they stand
            const stranger: Player = Object.create(me(), { sendMessage: { value: () => undefined } });
            expect(attackRefused(stranger, guardian, 'other', 'unasked')).toBe(true);

            me().teleport(new Position(FIELD.x + 20, FIELD.y, 0));
            await time.advance(25);
            expect(visitor(prefix)).toBeUndefined();
        },
        120_000,
    );

    it('is a guardian that dies, once, and leaves something', async () => {
        expect(bringEvent(me(), 'rock golem', mining())).toBe(true);
        await time.advance(6);
        const golem = visitor('rs:rock_golem')!;
        setHitpoints(golem, 1);
        me().equipment.set(3, { itemId: gameId('rs:rune_scimitar'), amount: 1 });
        me().equipmentChanged();
        const found = PlayerChannel.find(await player.look(8), 'Rock Golem', 'Attack')!;
        await player.click(found.ref, 'Attack');
        for (let tick = 0; tick < 60 && golem.exists; tick++) {
            await time.advance(1);
        }
        expect(golem.exists).toBe(false);
        expect(me().inventory.items.filter(Boolean)).toEqual([]);
        await time.advance(110);
        // It does not come back by itself
        expect(visitor('rs:rock_golem')).toBeUndefined();
    }, 180_000);
});
