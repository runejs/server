import { findShop } from '@engine/config/config-handler';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { type Thing, questOnFoot, sinceTheLastBlow } from './util/quest-on-foot';
import { type Transcript, transcript } from './util/transcript';
import { walkOnFoot } from './util/walk-on-foot';

/**
 * Lost City played through the client, every leg of it walked but the teleport out of Entrana's dungeon: from Lumbridge to the
 * adventurers in the swamp, Shamus's tree and Shamus, the monks' ship to Entrana, the cave monk's ladder, the Dramen tree and its
 * spirit, two branches and two staffs, a relog, the shed in the swamp without the staff and with it, Zanaris and the scroll, its
 * market for a diamond, its mill, and home by the ring.
 */
describe('Lost City', () => {
    const QUEST_REWARD_INTERFACE = 277;
    const SHOP = 300;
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
    const ZOMBIE = 'rs:zombie:76';
    const AMONG_THE_FUNGI = { x: 2859, y: 9731 };
    const STUCK_AT = new Position(2859, 9733, 0);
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
    let read: Transcript;
    const { server, id, quest, stage, held, at, messages, until, hear, walk, use, rowsOf, clickNpc, said, talkTo, journal, screen, kill } =
        questOnFoot(() => ({ scene, player, time, read }), { id: 'rs:lost_city', name: 'Lost City' });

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
        read = transcript(time);
        await time.advance(2);
        server().settings.runEnabled = true;
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('is had out of the Warrior in the swamp, and out of none of the others', async () => {
        expect(await journal()).toContain('I can start this quest by speaking to the Adventurers in');
        await walk(...TO_THE_CAMP);
        const camp = (await player.look(10)).entities.map(each => each.name);
        expect(['Warrior', 'Archer', 'Monk', 'Wizard', 'Fire'].filter(each => !camp.includes(each))).toEqual([]);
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
        const refused = await talkTo('Warrior', ['Do you know any good adventures I can go on?', 'Please tell me.']);
        expect(refused).toContain('Please tell me?');
        expect(stage()).toBe(0);
        // One of the choices ends in a full stop after the first of these questions, and in an exclamation mark after the other
        for (const [question, answer] of [
            ["Who's Zanaris?", "There's no such thing."],
            ["What makes you think it's out here?", "There's no such thing!"],
        ]) {
            const told = await talkTo('Warrior', [
                'What are you camped out here for?',
                question,
                answer,
                "What's Zanaris?",
                'Oh well. Never mind.',
            ]);
            expect(told).toContain("When we've found Zanaris you'll... GAH!");
        }
        expect(stage()).toBe(0);
        const slipped = await talkTo('Warrior', [
            'What are you camped out here for?',
            "What makes you think it's out here?",
            "If it's hidden how are you planning to find it?",
            "Looks like you don't know either.",
        ]);
        expect(slipped).toContain("the stupid leprechaun's hiding in yet!");
        expect(slipped).toContain('Help? What help?');
        expect(slipped).not.toContain('Leprechaun?');
        expect(stage()).toBe(1);
        expect(await journal()).toContain('who can tell me how to enter the');
        expect(await talkTo('Monk')).toContain("I'm not talking to you anymore.");
    }, 300_000);

    it('catches Shamus by his tree, which takes an axe', async () => {
        await walk(BY_HIS_TREE);
        await use(HIS_TREE, 'Chop');
        expect(await hear('You need an axe to chop down this tree.')).toContain('You do not have an axe which you have the level to use.');
        server().giveItem('rs:bronze_axe');
        await time.advance(1);
        await use(HIS_TREE, 'Chop');
        await until(() => !!living('rs:shamus'));
        await use(HIS_TREE, 'Chop');
        expect(await said()).toContain("Don't go choppin' down me house, now!");
        const [told, toldWhere] = await caught(['How does it fit in a shed then?']);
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
        expect(await journal()).toMatch(/in a cave on .*Entrana.* somewhere/);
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
        // Off, and any way: not along the row he comes out on, as Lost City sends him. At once, but for the one in eight a tick that has him
        // choose anew: a way that is shut then holds him till he chooses again (CQ-91)
        const off = roamed.findIndex(([x, y]) => x !== 3139 || y !== 3211);
        expect(off).toBeGreaterThanOrEqual(0);
        expect(off).toBeLessThan(40);
        expect(roamed.some(([, y]) => y !== 3211)).toBe(true);
    }, 300_000);

    it('sails to Entrana without the axe, and goes down the cave', async () => {
        server().inventory.clear();
        server().giveItem('rs:knife');
        await walk(...TO_PORT_SARIM);
        server().giveItem('rs:bronze_axe');
        await clickNpc('Monk of Entrana', 'Talk-to');
        await said(["Yes, okay, I'm ready to go."]);
        expect(at()[0]).toBeGreaterThan(2900);
        server().removeFirstItem('rs:bronze_axe');
        await clickNpc('Monk of Entrana', 'Talk-to');
        await said(["Yes, okay, I'm ready to go."]);
        await until(() => server().position.x < 2900);
        await said();
        await use(await seen({ name: 'Gangplank' }), 'Cross');
        await until(() => server().position.level === 0);
        await time.advance(2);
        await walk(...TO_THE_CAVE);
        await use(await seen({ id: 2408 }), 'Climb-down');
        await said(["I don't think I'm strong enough to enter then."]);
        expect(at()[1]).toBeLessThan(9000);
        await use(await seen({ id: 2408 }), 'Climb-down');
        expect(await said(['Well that is a risk I will have to take.'])).toContain('The only exit from the caves below is a portal');
        await until(() => server().position.y > 9000);
        await time.advance(2);
    }, 600_000);

    it('finds the Dramen tree guarded, and beats its spirit with bare hands', async () => {
        // An axe of the dungeon's own zombies, who have one about two times in five
        await walk(...TO_THE_TREE.slice(0, 2));
        for (let killed = 0; killed < 12 && !held('rs:bronze_axe'); killed++) {
            await until(() => !!living(ZOMBIE), 100);
            await kill('Zombie', ZOMBIE);
            const axe = (await player.look(12)).groundItems.find(item => item.id === id('rs:bronze_axe'));
            if (axe) {
                await clickInView(player, time, axe.ref, 'Take');
                await until(() => held('rs:bronze_axe') === 1);
            }
        }
        expect(held('rs:bronze_axe')).toBe(1);
        // Two greater demons are on the way
        await walk(...TO_THE_TREE.slice(2, 4));
        expect(await rowsOf('Greater demon')).toContain('level-92');
        await walk(...TO_THE_TREE.slice(4));
        // Struck on the way, the player keeps running
        server().settings.autoRetaliateEnabled = false;
        await use(DRAMEN_TREE, 'Chop down');
        await until(() => !!living(SPIRIT));
        expect(held(BRANCH)).toBe(0);
        const spirit = living(SPIRIT)!.id;
        // Out of its reach among the fungi: ycZSArj7FPE (26 June 2013, 6:34 to 6:58) and _Vly6Ed2PlE (18 March 2013, 8:18 to 9:06)
        await walkOnFoot(player, time, AMONG_THE_FUNGI);
        await until(() => living(SPIRIT)!.position.equals(STUCK_AT));
        await time.advance(2);
        const kept = (await time.advance(20)).observations;
        expect(kept.filter(each => each.type === 'npc.animation' && each.id === spirit)).toEqual([]);
        expect([living(SPIRIT)!.position.equals(STUCK_AT), at()]).toEqual([true, [AMONG_THE_FUNGI.x, AMONG_THE_FUNGI.y, 0]]);
        expect(await rowsOf('Tree spirit')).toContain('level-101');
        server().settings.autoRetaliateEnabled = true;
        // Bare hands lose this fight one time in seventeen, and more often after the zombies: the scene is not about that luck
        server().skills.setLevel('hitpoints', 300);
        const fight = await kill('Tree spirit', SPIRIT);
        server().skills.setLevel('hitpoints', 99);
        // Its fall as every monster's, and the box as it is gone, as on N1KQVyVwFyA (12 March 2013), where its remade death lies two ticks longer
        expect(
            sinceTheLastBlow(
                fight,
                spirit,
                each => each.type === 'npc.animation' && each.id === spirit && each.animation === GHOST_DEATH,
                each => each.type === 'message.ShowChatboxWidget',
            ),
        ).toEqual([1, 3]);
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
        await walk({ x: 2484, y: 4450 });
        await clickNpc('Jukat', 'Trade');
        await until(() => server().interfaceState.getWidget('screen')?.widgetId === SHOP);
        const shop = await screen();
        expect(shop.text.join()).toContain('Jukat');
        const { container } = findShop('rs:shop/dragonswordshop')!;
        expect(['rs:dragon_dagger', 'rs:dragon_longsword'].filter(sword => !container.has(id(sword)))).toEqual([]);
        server().interfaceState.closeAllSlots();
        // The staff is out of the hand, and one of his swords in it: level 60 Attack and the quest
        server().giveItem('rs:dragon_longsword');
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(inPack('rs:dragon_longsword'), 'Wield');
        await time.advance(2);
        expect(server().isItemEquipped('rs:dragon_longsword')).toBe(true);
        await player.click(inPack(STAFF), 'Wield');
        await time.advance(2);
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

    it('has said every line the films show, word for word', () => {
        // research/QUESTS-SHOULD-BE-SO.md, 24, by its rows: iWPhF6tUUSs and HbxQzmA33hc (August 2006) and five films of 2013
        expect(
            read.lacks([
                // 3 to 6
                'Hello there traveller.',
                'What are you camped out here for? Do you know any good adventures I can go on?',
                "Well we're on an adventure right now. Mind you, this is OUR adventure and we don't want to share it - find your own!",
                "Please tell me. I don't think you've found a good adventure at all!",
                'What are you camped here for?',
                "We're looking for Zanaris...GAH! I mean we're not here for any particular reason at all.",
                "Who's Zanaris? What's Zanaris? What makes you think it's out here?",
                // 7 to 11
                "Ahahahaha! Zanaris isn't a person! It's a magical hidden city filled with treasures and rich.. uh, nothing. It's nothing.",
                "If it's hidden how are you planning to find it? There's no such thing.",
                "If it's hidden how are you planning to find it? There's no such thing!",
                "Don't you know of the legends that tell of the magical city, hidden in the swam... Uh, no, you're right, we're wasting our time here.",
                "Well, we don't want to tell anyone else about that, because we don't want anyone else sharing in all that glory and treasure.",
                "Please tell me. Looks like you don't know either.",
                "Well, it looks to me like YOU don't know EITHER seeing as you're all just sat around here.",
                "Of course we know! We just haven't found which tree the stupid leprechaun's hiding in yet!",
                "GAH! I didn't mean to tell you that! Look, just forget I said anything okay?",
                'So a leprechaun knows where Zanaris is eh?',
                "Ye.. uh, no. No, not at all. And even if he did - which he doesn't - he DEFINITELY ISN'T hiding in some tree around here. Nope, definitely not. Honestly.",
                "Help? What help? I didn't help! Please don't say I did, I'll get in trouble!",
                // 14 to 18
                "Ay yer big elephant! Yer've caught me, to be sure! What would an elephant like yer be wanting wid ol' Shamus then?",
                'I want to find Zanaris.',
                "Zanaris is it now? Well well well... Yer'll be needing to be going to that funny little shed out there in the swamp, so you will.",
                '...but... I thought... Zanaris was a city...?',
                'Aye that it is!',
                "How does it fit in a shed then? I've been in that shed, I didn't see a city.",
                "Oh, was I fergetting to say? Yer need to be carrying a Dramenwood staff to be getting there! Otherwise Yer'll just be ending up in the shed.",
                'So where would I get a staff?',
                'Dramenwood staffs are crafted from branches of the Dramen tree, so they are.',
                'Now leave me alone yer elephant!',
                "I'm not sure. How do I get to Zanaris again?",
                "Yer stupid elephant! I'll tell yer again! Yer need to be entering the shed in the middle of the swamp while holding a dramenwood staff!",
                // 19 to 23
                "NO WEAPONS OR ARMOUR are permitted on holy Entrana AT ALL. We will not allow you to travel there in breach of mighty Saradomin's edict.",
                'Do not try and deceive us again. Come back when you have laid down your Zamorakian instruments of death.',
                'After a quick search, the monk smiles at you and allows you to board.',
                'The ship arrives at Entrana.',
                'Be careful going in there! You are unarmed, and there is much evilness lurking down there! The evilness seems to block off our contact with our gods,',
                "so our prayers seem to have less effect down there. Oh, also, you won't be able to come back this way - This ladder only goes one way!",
                'The only exit from the caves below is a portal which leads only to the deepest wilderness!',
                'You climb down the ladder.',
                // 32
                'Congratulations! Quest complete!',
            ]),
        ).toEqual([]);
    });
});
