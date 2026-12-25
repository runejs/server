import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { type Thing, questOnFoot, sinceTheLastBlow } from './util/quest-on-foot';
import { walkOnFoot } from './util/walk-on-foot';

/**
 * Lost City played through the client, every leg of it walked but the teleport out of Entrana's dungeon: from Lumbridge to the
 * adventurers in the swamp, Shamus's tree and Shamus, the monks' ship to Entrana, the cave monk's ladder, the Dramen tree and its
 * spirit, two branches and two staffs, a relog, the shed in the swamp without the staff and with it, Zanaris and the scroll, its
 * market for a diamond, its mill, and home by the ring.
 */
describe('Lost City', () => {
    const QUEST_REWARD_INTERFACE = 277;
    const INVENTORY_TAB = 3;
    const LUMBRIDGE = { x: 3222, y: 3218 };
    const TO_THE_CAMP = [
        { x: 3232, y: 3229 },
        { x: 3213, y: 3237 },
        { x: 3193, y: 3236 },
        { x: 3175, y: 3220 },
        { x: 3155, y: 3216 },
        { x: 3150, y: 3209 },
    ];
    const BY_HIS_TREE = { x: 3140, y: 3210 };
    const HIS_TREE: Thing = { id: 2409, at: { x: 3138, y: 3212 } };
    const TO_PORT_SARIM = [
        { x: 3132, y: 3219 },
        { x: 3112, y: 3229 },
        { x: 3098, y: 3245 },
        { x: 3083, y: 3254 },
        { x: 3075, y: 3272 },
        { x: 3061, y: 3265 },
        { x: 3051, y: 3246 },
        { x: 3046, y: 3236 },
    ];
    const TO_THE_CAVE = [
        { x: 2844, y: 3335 },
        { x: 2859, y: 3345 },
        { x: 2858, y: 3364 },
        { x: 2840, y: 3366 },
        { x: 2821, y: 3372 },
    ];
    const TO_THE_TREE = [
        { x: 2831, y: 9772 },
        { x: 2842, y: 9762 },
        { x: 2848, y: 9752 },
        { x: 2858, y: 9750 },
        { x: 2860, y: 9737 },
    ];
    const DRAMEN_TREE: Thing = { id: 1292, at: { x: 2860, y: 9734 } };
    const TO_THE_SHED = [
        { x: 3148, y: 3202 },
        { x: 3157, y: 3194 },
        { x: 3177, y: 3190 },
        { x: 3197, y: 3173 },
    ];
    const OUTSIDE_THE_SHED = { x: 3201, y: 3169 };
    const SHED_DOOR: Thing = { id: 2406, at: { x: 3202, y: 3169 } };
    /** The same planks standing open. */
    const SHED_DOOR_OPEN = 10363;
    const RING: Thing = { id: 12094, at: { x: 2452, y: 4473 } };
    const MARKET_DOOR: Thing = { id: 12047, at: { x: 2469, y: 4437 } };
    const MILL_LADDER = { x: 2403, y: 4458 };
    const BRANCH = 'rs:dramen_branch';
    const STAFF = 'rs:dramen_staff';
    const SPIRIT = 'rs:tree_spirit:655';
    const VANISH = 3265;
    const APPEAR = 3266;
    const FAIRY_TELEPORT = 1098;
    const GHOST_DEATH = 126;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    const { server, id, quest, stage, held, at, messages, until, hear, walk, use, clickNpc, said, talkTo, journal, screen, kill } =
        questOnFoot(() => ({ scene, player, time }), { id: 'rs:lost_city', name: 'Lost City' });

    const living = (key: string) => scene.world.npcList.find(npc => npc?.key === key && npc.exists);
    const seen = async (what: { id?: number; name?: string }): Promise<Thing> => {
        const found = (await player.look(8)).entities.find(
            each => each.type === 'object' && (what.id === undefined || each.id === what.id) && (!what.name || each.name === what.name),
        )!;
        return { id: found.id!, at: { x: found.at.x, y: found.at.y } };
    };
    /** Talks to Shamus, wherever he has got to. With what is said: on how many tiles he stood while a box was up, and whether by the player. */
    const caught = async (choices: string[]): Promise<[string, [number, boolean]]> => {
        const stood = new Set<string>();
        let beside = true;
        const advance = time.advance.bind(time);
        const watched = jest.spyOn(time, 'advance').mockImplementation(async ticks => {
            const passed = await advance(ticks);
            const shamus = living('rs:shamus');
            if (shamus && server().interfaceState.getWidget('chatbox')) {
                stood.add(`${shamus.position.x},${shamus.position.y}`);
                beside &&= shamus.position.distanceBetween(server().position) <= 1;
            }
            return passed;
        });
        try {
            return [await talkTo('Shamus', choices), [stood.size, beside]];
        } finally {
            watched.mockRestore();
        }
    };
    const inPack = (key: string) => `item:${server().inventory.findIndex(id(key))}`;

    beforeAll(async () => {
        scene = await Scene.create({ seed: 163, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: { ...LUMBRIDGE, level: 0 },
            skills: { hitpoints: 99, defence: 99, attack: 99, strength: 99, crafting: 31, woodcutting: 36 },
        });
        ({ player, time } = await scene.begin());
        await time.advance(2);
        server().settings.runEnabled = true;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is had out of the Warrior in the swamp, and out of none of the others', async () => {
        expect(await journal()).toContain('I can start this quest by speaking to the Adventurers in');
        await walk(...TO_THE_CAMP);
        expect(await talkTo('Archer')).toContain("Well, that's really none of your business.");
        expect(await talkTo('Monk')).toContain('None of your business. Get lost.');
        expect(await talkTo('Wizard')).toContain("...You're an idiot.");
        const begged = await talkTo('Warrior', [
            'Do you know any good adventures I can go on?',
            "I don't think you've found a good adventure at all!",
            "What's Zanaris?",
            'Please tell me.',
        ]);
        expect(begged).toContain('PLEEEEEEEEEEEEEEEEEEEEEEASE???');
        expect(stage()).toBe(0);
        const slipped = await talkTo('Warrior', [
            'What are you camped here for?',
            "What makes you think it's out here?",
            "If it's hidden how are you planning to find it?",
            "Looks like you don't know either.",
        ]);
        expect(slipped).toContain("the stupid leprechaun's hiding in yet!");
        expect(slipped).toContain('Help? What help?');
        expect(stage()).toBe(1);
        expect(await journal()).toContain('who can tell me how to enter the');
        expect(await talkTo('Monk')).toContain("I'm not talking to you anymore.");
    }, 300_000);

    it('catches Shamus by his tree, which takes an axe', async () => {
        await walk(BY_HIS_TREE);
        await use(HIS_TREE, 'Chop');
        await hear('You need an axe to chop down this tree.');
        server().giveItem('rs:bronze_axe');
        await time.advance(1);
        await use(HIS_TREE, 'Chop');
        await until(() => !!living('rs:shamus'));
        await use(HIS_TREE, 'Chop');
        expect(await said()).toContain("Don't go choppin' down me house, now!");
        const [told, toldWhere] = await caught(["I've been in that shed, I didn't see a city."]);
        expect(told).toContain("Yer've caught me, to be sure!");
        expect(told).toContain('The leprechaun magically disappears.');
        expect(toldWhere).toEqual([1, true]);
        expect(stage()).toBe(2);
        expect(living('rs:shamus')).toBeUndefined();
        await use(HIS_TREE, 'Chop');
        await until(() => !!living('rs:shamus'));
        const [again, againWhere] = await caught(['How do I get to Zanaris again?']);
        expect(again).toContain('Now leave me alone yer great elephant!');
        expect(againWhere).toEqual([1, true]);
        expect(living('rs:shamus')).toBeUndefined();
        expect(await journal()).toContain('in a cave on');
        // He goes again by himself when nobody catches him
        await use(HIS_TREE, 'Chop');
        await until(() => !!living('rs:shamus'));
        const roamed: [number, number][] = [];
        for (let tick = 0; tick < 110 && living('rs:shamus'); tick++) {
            const { x, y } = living('rs:shamus')!.position;
            roamed.push([x, y]);
            await time.advance(1);
        }
        expect(living('rs:shamus')).toBeUndefined();
        // Off at once, and any way: not along the row he comes out on, as Lost City sends him
        expect(roamed[2]).not.toEqual([3139, 3211]);
        expect(roamed.some(([, y]) => y !== 3211)).toBe(true);
    }, 300_000);

    it('sails to Entrana without the axe, and goes down the cave', async () => {
        server().inventory.clear();
        server().giveItem('rs:knife');
        await walk(...TO_PORT_SARIM);
        await clickNpc('Monk of Entrana', 'Talk-to');
        await said(["Yes, okay, I'm ready to go."]);
        await until(() => server().position.x < 2900);
        await said();
        await use(await seen({ name: 'Gangplank' }), 'Cross');
        await until(() => server().position.level === 0);
        await time.advance(2);
        await walk(...TO_THE_CAVE);
        await use(await seen({ id: 2408 }), 'Climb-down');
        expect(await said(['Well that is a risk I will have to take.'])).toContain('The only exit from the caves below is a portal');
        await until(() => server().position.y > 9000);
        await time.advance(2);
    }, 600_000);

    it('finds the Dramen tree guarded, and beats its spirit with bare hands', async () => {
        await walk(...TO_THE_TREE);
        // The dungeon's zombies drop one
        server().giveItem('rs:bronze_axe');
        await time.advance(1);
        await use(DRAMEN_TREE, 'Chop down');
        await until(() => !!living(SPIRIT));
        const spirit = living(SPIRIT)!.id;
        const fight = await kill('Tree spirit', SPIRIT);
        // Its fall, and the box as it is gone: N1KQVyVwFyA (12 March 2013), 7:54.9 to 7:57.9
        expect(
            sinceTheLastBlow(
                fight,
                spirit,
                each => each.type === 'npc.animation' && each.id === spirit && each.animation === GHOST_DEATH,
                each => each.type === 'message.ShowChatboxWidget',
            ),
        ).toEqual([2, 5]);
        expect(await said()).toContain('With the Tree Spirit defeated you can now chop the tree.');
        expect(stage()).toBe(3);
        expect(await journal()).toContain('defeated I can cut a');
    }, 600_000);

    it('cuts branches from it, and carves them into staffs, which a relog leaves', async () => {
        for (const branches of [1, 2]) {
            await use(DRAMEN_TREE, 'Chop down');
            await hear('You cut a branch from the Dramen tree.');
            await time.advance(3);
            expect(held(BRANCH)).toBe(branches);
        }
        expect(stage()).toBe(4);
        expect(await journal()).toContain('from the tree into a');
        for (const staffs of [1, 2]) {
            await player.openTab(INVENTORY_TAB);
            await time.advance(1);
            await player.click(inPack('rs:knife'), 'Use');
            await time.advance(1);
            const row = (await player.menuFor(inPack(BRANCH))).menu.find(each => each.option.startsWith('Use'))!;
            await player.click(inPack(BRANCH), row.option);
            await hear('You carve the branch into a staff.');
            expect(held(STAFF)).toBe(staffs);
        }
        expect([stage(), held(BRANCH)]).toEqual([5, 0]);
        await scene.relog(time);
        await time.advance(2);
        server().settings.runEnabled = true;
        expect([stage(), held(STAFF)]).toEqual([5, 2]);
        expect(await journal()).toContain('I should enter');
    }, 300_000);

    it('ends up in the shed without the staff in hand, and in Zanaris with it', async () => {
        server().teleport(new Position(LUMBRIDGE.x, LUMBRIDGE.y, 0));
        await time.advance(3);
        await walk(...TO_THE_CAMP, ...TO_THE_SHED);
        await walkOnFoot(player, time, OUTSIDE_THE_SHED);
        await use(SHED_DOOR, 'Open');
        await until(() => server().position.x === SHED_DOOR.at.x);
        await time.advance(6);
        expect(at()).toEqual([SHED_DOOR.at.x, SHED_DOOR.at.y, 0]);
        await use(SHED_DOOR, 'Open');
        await until(() => server().position.x === OUTSIDE_THE_SHED.x);
        await time.advance(3);

        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(inPack(STAFF), 'Wield');
        await time.advance(2);
        // Tick by tick, as the films have it (N1KQVyVwFyA, 10:09)
        const crossing: Observation[][] = [];
        await use(SHED_DOOR, 'Open');
        for (let tick = 0; tick < 30 && !quest().complete; tick++) {
            crossing.push((await time.advance(1)).observations);
        }
        const tickOf = (sees: (seen: Observation) => boolean) => crossing.findIndex(tick => tick.some(sees));
        const shimmers = crossing.findIndex(tick => messages(tick).includes('The world starts to shimmer...'));
        const vanishes = tickOf(each => each.type === 'self.animation' && each.id === VANISH);
        expect(shimmers).toBeGreaterThanOrEqual(0);
        expect([vanishes - shimmers, tickOf(each => each.type === 'self.animation' && each.id === APPEAR) - shimmers]).toEqual([1, 2]);
        expect(tickOf(each => each.type === 'message.CreateObject' && each.id === SHED_DOOR_OPEN)).toBe(shimmers);
        expect(tickOf(each => each.type === 'self.graphic')).toBe(-1);
        expect(tickOf(each => each.type === 'message.PlaySound' && each.soundId === FAIRY_TELEPORT)).toBe(-1);
        expect(at()).toEqual([RING.at.x, RING.at.y, 0]);
        await time.advance(3);
        const scroll = await screen();
        expect(scroll.id).toBe(QUEST_REWARD_INTERFACE);
        expect(scroll.text).toEqual(
            expect.arrayContaining(['You have completed the Lost City Of Zanaris Quest!', '3 Quest Points', 'Access to Zanaris']),
        );
        expect(server().getQuestPoints()).toBe(3);
        expect(await journal()).toContain('QUEST COMPLETE!');
    }, 600_000);

    it('has a market behind two magic doors, whose keepers take a diamond', async () => {
        await walk({ x: 2452, y: 4463 }, { x: 2453, y: 4453 }, { x: 2463, y: 4443 });
        expect(await talkTo('Gate Keeper')).toContain("I've taken over the family business instead.");
        await walkOnFoot(player, time, { x: 2469, y: 4438 });
        await use(MARKET_DOOR, 'Open');
        const poor = await said(['Okay...']);
        expect(poor).toContain('...but...');
        expect(poor).toContain('No tax, no entry.');
        expect(at()).toEqual([2469, 4438, 0]);
        server().giveItem('rs:diamond');
        await time.advance(1);
        await use(MARKET_DOOR, 'Open');
        await said(['Okay...']);
        await until(() => server().position.x >= 2470);
        expect(held('rs:diamond')).toBe(0);
        await time.advance(3);
        await walk({ x: 2478, y: 4443 });
        expect((await player.look(14)).entities.some(seen => seen.name === 'Jukat')).toBe(true);
        // Out again for nothing
        await walkOnFoot(player, time, { x: 2470, y: 4437 });
        await use(MARKET_DOOR, 'Open');
        await until(() => server().position.x <= 2469);
        await time.advance(3);
    }, 600_000);

    it('has a mill with a ladder up to its hopper, and down again', async () => {
        await walk(
            { x: 2463, y: 4443 },
            { x: 2453, y: 4453 },
            { x: 2437, y: 4454 },
            { x: 2427, y: 4456 },
            { x: 2417, y: 4452 },
            { x: 2410, y: 4447 },
        );
        await walkOnFoot(player, time, { x: 2403, y: 4457 });
        await use({ id: 12112, at: MILL_LADDER }, 'Climb-up');
        await until(() => server().position.level === 1);
        await time.advance(1);
        await use({ id: 12113, at: MILL_LADDER }, 'Climb-down');
        await until(() => server().position.level === 0);
    }, 600_000);

    it('leads home by the ring, and back again by the shed', async () => {
        await walk({ x: 2410, y: 4452 }, { x: 2430, y: 4456 }, { x: 2450, y: 4456 }, { x: 2452, y: 4466 });
        await use(RING, 'Use');
        await until(() => server().position.x > 3000);
        expect(at()).toEqual([OUTSIDE_THE_SHED.x, OUTSIDE_THE_SHED.y, 0]);
        await time.advance(3);
        await use(SHED_DOOR, 'Open');
        await until(() => server().position.y > 4400);
        await time.advance(4);
        expect((await screen()).id).toBeNull();
        await use(RING, 'Use');
        await until(() => server().position.x > 3000);
        await time.advance(3);
        await walk(...[...TO_THE_SHED].reverse(), { x: 3150, y: 3207 });
        expect(await talkTo('Warrior')).toContain("I think I'll keep that to myself.");
        expect(await talkTo('Archer')).toContain('Enjoy your little camp fire.');
    }, 600_000);
});
