import { gameId } from '@engine/config/item-keys';
import { SeededRandomSource } from '@engine/util/rng';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { addFavour, cleanupOf } from '@plugins/minigames/tai-bwo-cleanup/favour';
import { Glide } from '@plugins/skills/agility/obstacles';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { Conversation } from './util/conversation';
import { SentToPlayer } from './util/sent';

/**
 * Tai Bwo Wannai's cleanup (minigames/tai-bwo-cleanup): from Murcaily's word through the jungle and the fence to his trading sticks and
 * the hardwood grove, by the ticks and lines recorded (OSRS, captures 1858 and 1102) and on film (BnpIKA5_dXQ, 13 March 2007).
 */
type Tile = [x: number, y: number];
const FAVOUR = 377;
const BUSH: Tile = [2807, 3075];
const FENCE: Tile = [2806, 3074];
const SPARS = ['rs:thatch_spar_light', 'rs:thatch_spar_med', 'rs:thatch_spar_dense'].map(key => gameId(key));

describe("Tai Bwo Wannai's cleanup", () => {
    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let talk: Conversation;
    let dice: jest.SpyInstance;
    const said: string[] = [];
    /** TBCU_tribesman and TBCU_mosquito */
    const TRIBESMAN_CRIES = 1281;
    const MOSQUITO_STRIKES = 1271;
    const self = () => scene.world.findPlayer(scene.username)!;
    const at = (): Tile => [self().position.x, self().position.y];
    const amountOf = (key: string): number =>
        self()
            .inventory.items.filter(item => item?.itemId === gameId(key))
            .reduce((sum, item) => sum + item!.amount, 0);
    const until = async (what: string, so: () => boolean, atMost = 80): Promise<Observation[]> => {
        const seen: Observation[] = [];
        for (let ticks = 0; ticks <= atMost; ticks++) {
            if (so()) {
                return seen;
            }
            seen.push(...(await time.advance(1)).observations);
        }
        throw new Error(`waited ${atMost} ticks for ${what}: at ${at()}, told ${JSON.stringify(said.slice(-4))}`);
    };
    const stands = async (id: number, [x, y]: Tile) =>
        (await player.look(12)).entities.find(e => e.type === 'object' && e.id === id && e.at.x === x && e.at.y === y);
    const click = async (id: number, tile: Tile, option: string) => {
        const thing = await stands(id, tile);
        if (!thing) {
            throw new Error(`no ${id} at ${tile} in sight of ${at()}`);
        }
        await player.click(thing.ref, option).catch(() => clickInView(player, time, thing.ref, option));
    };
    const talkTo = async (name: string, ...choices: string[]) => {
        const { entities } = await player.look(10);
        const villager = entities.find(({ type, name: called }) => type === 'npc' && called === name);
        if (!villager) {
            throw new Error(`no ${name} in sight of ${at()}`);
        }
        await clickInView(player, time, villager.ref, 'Talk-to');
        return (await talk.through(choices)).join(' ');
    };
    const goTo = async (x: number, y: number) => {
        self().teleport(new Position(x, y, 0));
        await time.advance(3);
        said.length = 0;
    };
    const equip = async (key: string) => {
        self().inventory.clear();
        self().giveItem(key);
        await time.advance(1);
        await player.click('item:0', 'Wield');
        await time.advance(2);
    };

    const listen = () => {
        const me = self();
        const { sendMessage } = me;
        me.sendMessage = ((line: string, ...rest: []) => {
            said.push(String(line));
            return sendMessage.call(me, line, ...rest);
        }) as never;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 9010 });
        scene.placePlayer({
            at: { x: 2815, y: 3081 },
            skills: {
                woodcutting: 85,
                crafting: 40,
                magic: 40,
                hitpoints: 99,
                attack: 99,
                strength: 99,
                defence: 99,
                mining: 60,
                agility: 50,
            },
            quests: { 'rs:jungle_potion': 'complete' },
            settings: { runEnabled: false },
        });
        await scene.spawnNpc('rs:unnamed_2528', { x: 2815, y: 3083 });
        await scene.spawnNpc('rs:unnamed_2516', { x: 2812, y: 3081 });
        ({ player, time } = await scene.begin());
        talk = new Conversation(player, time);
        listen();
        await time.advance(2);
    }, 180_000);

    beforeEach(() => {
        dice = jest.spyOn(SeededRandomSource.prototype, 'next').mockReturnValue(0.99);
    });

    afterEach(() => {
        dice.mockRestore();
    });

    afterAll(async () => {
        await scene?.destroy();
    });

    it('is begun by asking Murcaily, with a machete in hand', async () => {
        await goTo(2808, 3076);
        await click(9010, BUSH, 'Hack');
        expect((await talk.through([])).join(' ')).toContain('Perhaps you should check with the local villagers');
        await goTo(2815, 3081);
        expect(await talkTo('Murcaily', 'Is there anything interesting to do here?', 'Ok, thanks.')).toContain(
            'good with da machete Bwana',
        );
        await goTo(2808, 3076);
        await click(9010, BUSH, 'Hack');
        await until('the line', () => said.length > 0);
        expect(said).toEqual(['You need to be holding a machete to cut away this jungle.']);
    });

    it('has a bush cut down in four sections, a spar for each, nine ticks apart at level 85', async () => {
        await equip('rs:machete');
        await goTo(2808, 3076);
        // Every blow tells, and nothing comes of it
        dice.mockImplementation(() => 0.99);
        const roll = jest.requireActual<typeof import('@engine/world/skill-util/stat-random')>('@engine/world/skill-util/stat-random');
        jest.spyOn(roll, 'statRandom').mockReturnValue(true);
        const sent = new SentToPlayer(self(), scene.world);
        const { exp } = self().skills.woodcutting;
        await click(9010, BUSH, 'Hack');
        const seen = await until('the ground', () => said.length > 0);
        jest.restoreAllMocks();
        expect(said).toEqual(['This jungle has been cut back to the ground.']);
        expect([amountOf('rs:thatch_spar_light'), self().skills.woodcutting.exp - exp, cleanupOf(self()).points]).toEqual([4, 128, 12]);
        const cuts = seen.filter(({ type, soundId }) => type === 'message.PlaySound' && soundId === 1288).map(({ tick }) => Number(tick));
        expect(cuts.slice(1).map((tick, i) => tick - cuts[i])).toEqual([9, 9, 9]);
        expect(!!(await stands(9014, BUSH))).toBe(true);
        expect((await player.look(0)).interfaces.walkable).toBe(FAVOUR);
        // Down for 149 ticks before the bush is whole again (OSRS, twenty stumps in 1858 and 1102)
        const shown = (id: number) =>
            sent.locs.find(({ kind, id: loc, x, y }) => kind === 'set' && loc === id && x === BUSH[0] && y === BUSH[1]);
        for (let tick = 0; tick < 160 && !shown(9010); tick++) {
            await time.advance(1);
        }
        expect(shown(9010)!.tick - shown(9014)!.tick).toBe(149);
    });

    it('has the fence mended with them, a stage each, and Murcaily pays for it', async () => {
        await goTo(2806, 3075);
        await click(9025, FENCE, 'Repair');
        await until('the box', () => cleanupOf(self()).points === 16);
        expect((await talk.through([])).join(' ')).toContain('You have fixed this fence now, click on it again to reinforce it');
        expect(!!(await stands(9029, FENCE))).toBe(true);
        expect(amountOf('rs:thatch_spar_light')).toBe(0);
        addFavour(self(), 1000);
        expect(said).toEqual([
            'Your Favour total is now full, you cannot gain any more.',
            'Talk to the villagers to get favour converted to trading sticks.',
        ]);
        await goTo(2815, 3081);
        const heard = await talkTo('Murcaily');
        expect(heard).toContain('Great, I saw you were fixing the fence earlier');
        const sticks = amountOf('rs:trading_sticks');
        expect(sticks).toBeGreaterThan(50);
        expect(heard).toContain(`You get ${sticks} trading sticks. Your remaining favour totals ${1000 - sticks}.`);
        expect(await talkTo('Murcaily', "I've been doing some work around the village.")).toContain(
            "I've already given you some trading sticks",
        );
    });

    it('keeps favour and sticks over a logout, and doubles neither', async () => {
        const kept = () => [cleanupOf(self()).points, amountOf('rs:trading_sticks'), cleanupOf(self()).spent.murcaily! > 0];
        const before = kept();
        expect([before[0] as number, before[2]]).toEqual([1000 - (before[1] as number), true]);
        await scene.relog(time);
        listen();
        await time.advance(3);
        expect(kept()).toEqual(before);
        await goTo(2815, 3081);
        expect(await talkTo('Murcaily', "I've been doing some work around the village.")).toContain(
            "I've already given you some trading sticks",
        );
        expect(kept()).toEqual(before);
    });

    it('has a tribesman burst out of a bush, set on whoever hacked at it, and the village grateful for his death', async () => {
        await goTo(2809, 3075);
        const before = cleanupOf(self()).points;
        // The surprise as likely as can be, and then the tribesman
        dice.mockReturnValue(0);
        const { surprise } = jest.requireActual<typeof import('@plugins/minigames/tai-bwo-cleanup/surprises')>(
            '@plugins/minigames/tai-bwo-cleanup/surprises',
        );
        const { object } = scene.world.findObjectAtLocation(self(), 9010, new Position(2808, 3075, 0));
        dice.mockReturnValueOnce(0.5).mockReturnValueOnce(0.3);
        const glides = jest.spyOn(self(), 'exactMove');
        const placed = jest.spyOn(self().outgoingPackets, 'playSoundAtPosition');
        const cries = (): unknown[] => placed.mock.calls.filter(([id]) => id === TRIBESMAN_CRIES);
        void surprise(self(), object!);
        await until('the line', () => said.length > 0);
        expect(said).toEqual(['You disturb a tribesman hiding in the jungle.']);
        // Straight back from the bush, still facing it: OSRS 1858 t19380, at this very bush
        expect(glides.mock.calls).toEqual([[expect.objectContaining({ x: 2810, y: 3075 }), 49, Glide.WEST, false, 34]]);
        glides.mockRestore();
        // TBCU_tribesman as he sets upon the player, two ticks after the line
        await time.advance(1);
        expect(cries()).toHaveLength(0);
        await time.advance(1);
        expect(cries()).toHaveLength(1);
        placed.mockRestore();
        await time.advance(2);
        const [tribesman] = scene.world.findNpcsByKey('rs:tribesman:2497');
        expect(tribesman?.exists).toBe(true);
        dealDamage(tribesman, { source: self(), damage: 99 });
        await until('thanks', () => said.length > 1);
        expect(said[1]).toBe('You get favour for killing a threat to the village.');
        expect(cleanupOf(self()).points).toBeGreaterThan(before);
    });

    it('has mosquitoes heard as they strike', async () => {
        await goTo(2809, 3075);
        const { surprise } = jest.requireActual<typeof import('@plugins/minigames/tai-bwo-cleanup/surprises')>(
            '@plugins/minigames/tai-bwo-cleanup/surprises',
        );
        const { object } = scene.world.findObjectAtLocation(self(), 9010, new Position(2808, 3075, 0));
        dice.mockReturnValueOnce(0.5).mockReturnValueOnce(0.68);
        const own = jest.spyOn(self().outgoingPackets, 'playSound');
        void surprise(self(), object!);
        await until('the line', () => said.length > 0);
        expect(said).toEqual(['You disturb a giant mosquito nest.']);
        const buzzes = (): unknown[] => own.mock.calls.filter(([id]) => id === MOSQUITO_STRIKES);
        await time.advance(1);
        expect(buzzes()).toHaveLength(0);
        await time.advance(1);
        expect(buzzes()).toHaveLength(1);
        own.mockRestore();
        ['rs:large_mosquito', 'rs:mosquito_swarm', 'rs:mosquito_swarm:2495']
            .flatMap(key => scene.world.findNpcsByKey(key))
            .forEach(npc => npc.despawn());
    });

    it('lets one who has helped into the grove for a hundred sticks, and out again for nothing', async () => {
        await goTo(2816, 3084);
        self().giveItem({ itemId: gameId('rs:trading_sticks'), amount: 100 });
        const before = amountOf('rs:trading_sticks');
        await click(9039, [2817, 3084], 'Quick-Pay(100)');
        await until('the grove', () => at()[0] === 2817);
        expect(before - amountOf('rs:trading_sticks')).toBe(100);
        await time.advance(4);
        // Among its trees and back, on foot
        await player.walkTo(2820, 3082);
        await until('the trees', () => at()[0] === 2820);
        await player.walkTo(2818, 3084);
        await until('the gate', () => at()[0] === 2818);
        // Without a log they are asked whether they mean it, and with one they are not
        await click(9039, [2817, 3084], 'Open');
        expect((await talk.through(['Erk! No, I want to stay in the grove.'])).join(' ')).toContain(
            `You don't seem to have any Teak or Mahogany logs. Are you sure you wish to leave?`,
        );
        await time.advance(3);
        expect(at()[0]).toBeGreaterThanOrEqual(2817);
        await click(9039, [2817, 3084], 'Open');
        await talk.through(['Yes, I wanna get out of here!']);
        await until('the village', () => at()[0] === 2816);
        self().teleport(new Position(2817, 3084, 0));
        self().giveItem('rs:teak_logs');
        await time.advance(2);
        await click(9039, [2817, 3084], 'Open');
        await until('the village again', () => at()[0] === 2816);
        expect(before - amountOf('rs:trading_sticks')).toBe(100);
    });

    it('has a skewer made of a spar, and a spider put on it', async () => {
        self().inventory.clear();
        for (const key of ['rs:machete', 'rs:thatch_spar_light', 'rs:spider_carcass']) {
            self().giveItem(key);
        }
        await time.advance(1);
        const use = async (key: string, on: string) => {
            const slot = (item: string) => `item:${self().inventory.findIndex(gameId(item))}`;
            await player.click(slot(key), 'Use');
            const row = (await player.menuFor(slot(on))).menu.find(({ option }) => option.startsWith('Use'))!;
            await player.click(slot(on), row.option);
            await time.advance(2);
        };
        said.length = 0;
        await use('rs:machete', 'rs:thatch_spar_light');
        expect(said).toEqual(['You hack the spar into skewers.']);
        const skewers = amountOf('rs:skewer_stick');
        expect(skewers).toBeGreaterThanOrEqual(3);
        await use('rs:skewer_stick', 'rs:spider_carcass');
        expect([amountOf('rs:skewer_stick'), amountOf('rs:spider_on_stick')]).toEqual([skewers - 1, 1]);
    });

    it('has a shield made of a mask, that lowers what strikes its bearer, a spell at a time', async () => {
        self().inventory.clear();
        for (const key of ['rs:tribal_mask:6339', 'rs:hammer', 'rs:snakeskin', 'rs:snakeskin']) {
            self().giveItem(key);
        }
        self().giveItem({ itemId: gameId('rs:steel_nails'), amount: 10 });
        await time.advance(1);
        await player.click(`item:${self().inventory.findIndex(gameId('rs:hammer'))}`, 'Use');
        const mask = `item:${self().inventory.findIndex(gameId('rs:tribal_mask:6339'))}`;
        await player.click(mask, (await player.menuFor(mask)).menu.find(({ option }) => option.startsWith('Use'))!.option);
        await time.advance(2);
        const shield = gameId('rs:broodoo_shield_10:6259');
        expect([self().inventory.has(shield), amountOf('rs:steel_nails'), amountOf('rs:snakeskin')]).toEqual([true, 2, 0]);
        await player.click(`item:${self().inventory.findIndex(shield)}`, 'Wield');
        await time.advance(2);
        await goTo(2809, 3079);
        const enemy = await scene.world.spawnNpc('rs:tribesman:2497', new Position(2810, 3079, 0), 'WEST', 0, null, { respawn: false });
        const attack = enemy.skills.get('attack').level;
        dice.mockReturnValue(0);
        dealDamage(self(), { source: enemy, damage: 1 });
        await until('the spell', () => enemy.skills.get('attack').level < attack, 5);
        expect(enemy.skills.get('attack').level).toBe(attack - 1 - Math.floor((attack * 5) / 100));
        expect(self().getEquippedItem('off_hand')?.itemId).toBe(gameId('rs:broodoo_shield_9:6261'));
        enemy.despawn();
    });

    it("has a Broodoo's victim that balm hurts and food does not, and a pale one that food does", async () => {
        await goTo(2809, 3079);
        const victim = await scene.world.spawnNpc('rs:broodoo_victim:2501', new Position(2811, 3079, 0), 'WEST', 0, null, {
            respawn: false,
        });
        self().inventory.clear();
        self().giveItem('rs:relicym_s_balm_2');
        self().giveItem('rs:cabbage');
        await time.advance(2);
        const offer = async (slot: number, to = victim) => {
            await player.click(`item:${slot}`, 'Use');
            const { ref } = (await player.look(8)).entities.find(({ type, index }) => type === 'npc' && index === to.worldIndex)!;
            const row = (await player.menuFor(ref)).menu.find(({ option }) => option.startsWith('Use'))!;
            await player.click(ref, row.option);
            await until('an answer', () => said.some(line => !line.startsWith('You feel')));
        };
        await offer(1);
        expect(said).toContain('Nothing interesting happens.');
        said.length = 0;
        await offer(0);
        // Its own spell may fall between
        expect(said.filter(line => !line.startsWith('You feel')).slice(0, 2)).toEqual([
            'You offer the disease cure to the Broodoo Victim...',
            'The entity snatches the potion and drinks some.',
        ]);
        expect(self().inventory.has(gameId('rs:relicym_s_balm_1'))).toBe(true);
        victim.despawn();

        const pale = await scene.world.spawnNpc('rs:broodoo_victim:2503', new Position(2811, 3079, 0), 'WEST', 0, null, { respawn: false });
        await time.advance(2);
        said.length = 0;
        await offer(1, pale);
        expect(said.filter(line => !line.startsWith('You feel')).slice(0, 2)).toEqual([
            'You offer the food to the Broodoo Victim...',
            'The entity snatches the food and eats it.',
        ]);
        expect(self().inventory.has(gameId('rs:cabbage'))).toBe(false);
        pale.despawn();
    });

    it('has the spar and the favour of a section cut saved with a player who leaves the world in that very tick', async () => {
        await equip('rs:machete');
        await goTo(2808, 3076);
        const me = self();
        cleanupOf(me).points = 0;
        const { exp } = me.skills.woodcutting;
        const roll = jest.requireActual<typeof import('@engine/world/skill-util/stat-random')>('@engine/world/skill-util/stat-random');
        jest.spyOn(roll, 'statRandom').mockReturnValue(true);
        // Any of the light jungle that is not cut to the ground, for the first bush may still be
        const standing = (await player.look(6)).entities.find(({ type, id }) => type === 'object' && !!id && id >= 9010 && id < 9014);
        await click(standing!.id!, [standing!.at.x, standing!.at.y], 'Hack');
        await until('the cut', () => me.skills.woodcutting.exp > exp);
        const spars = (): number => me.inventory.items.filter(item => item && SPARS.includes(item.itemId)).length;
        expect([spars(), cleanupOf(me).points]).toEqual([0, 0]);
        me.logout();
        expect([spars(), cleanupOf(me).points]).toEqual([1, 3]);
    });
});
