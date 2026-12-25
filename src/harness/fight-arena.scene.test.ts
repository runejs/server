import { findItem } from '@engine/config/config-handler';
import { activeWorld } from '@engine/world';
import type { Npc } from '@engine/world/actor/npc';
import { Position } from '@engine/world/position';
import { combatStateOf, isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import type { CutsceneCameraView, PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { type Heard, listen } from './util/listen';

/**
 * Fight Arena played through the client: Lady Servil's plea, the Khazard armour from the guard's chest, the prison's
 * door opened by a guard fooled by it, Jeremy talked to through his cell's bars, the guard by the stairs and the
 * barman's Khali brew for his keys, a relog, Jeremy let out (his cell, the arena's entrance with its camera,
 * the ogre let out on his father), the ogre, the General's bargain and the cells, Hengrad and the guard who takes the
 * player out, the scorpion, Bouncer, the General himself, and Lady Servil's reward.
 *
 * The fights are with the world's own creatures, out of their cages, and its General; the scene brings each to nothing as
 * an author would, and the kill is the player's. A level-75 fighter would win them anyway (the quest asks for a
 * level-137 foe beaten).
 */
describe('Fight Arena', () => {
    const SEED = 105;
    const QUEST = 'rs:fight_arena';
    const QUEST_NAME = 'Fight Arena';
    const INVENTORY_TAB = 3;

    const BY_LADY_SERVIL = { x: 2566, y: 3197, level: 0 };
    /** In the house, north of the chest: a wall runs along its south side. */
    const BY_THE_CHEST = { x: 2613, y: 3191, level: 0 };
    const CHEST_AT = '2613,3189';
    /** Outside the prison's north-east door (377's fightarena_door1, a north wall). */
    const OUTSIDE_THE_PRISON = { x: 2617, y: 3172, level: 0 };
    const PRISON_DOOR = 'object:81@2617,3171';
    const BY_JEREMYS_CELL = { x: 2617, y: 3168, level: 0 };
    const BY_THE_STAIRS = { x: 2615, y: 3142, level: 0 };
    const IN_THE_BAR = { x: 2566, y: 3141, level: 0 };

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let heard: Heard[];
    /** The doors and gates heard of late: door_open 62, grate_open 69, iron_door_open 71. */
    const doorsHeard = (): number[] =>
        heard
            .splice(0)
            .map(({ id }) => id)
            .filter(id => [62, 69, 71].includes(id));
    const seen: Record<string, unknown> = {};

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const quest = () => server().getQuest(QUEST);
    const stage = () => (quest().complete ? 'complete' : quest().progress);
    const held = (key: string) => server().inventory.amount(id(key));
    const goTo = async (at: { x: number; y: number; level: number }) => {
        server().teleport(new Position(at.x, at.y, at.level));
        await time.advance(3);
    };
    /** Everyone of a key there is, in the world and in the player's own instance: a copy made for the player would be one too many. */
    const all = (key: string): Npc[] =>
        activeWorld.npcList.filter(
            (npc): npc is Npc =>
                !!npc && npc.key === key && npc.exists && npc.visibleTo(server()) && npc.position.level === 0 && !isDying(npc),
        );
    /** The one who fights the player, once the scene that lets it out is over. */
    const fighter = (key: string): Npc | undefined => all(key).find(npc => combatStateOf(npc).target === server());
    const fighting = (key: string): boolean => !server().lock.has('cutscene') && fighter(key) !== undefined;
    /** The nearest NPC of a key the player sees, in the mouse's reach: the camera swings round when it is off screen. */
    const npcInReach = async (key: string, option: string): Promise<string> => {
        for (let tries = 0; ; tries++) {
            const here = server().position;
            const npc = activeWorld.npcList
                .filter((each): each is Npc => !!each && each.key === key && each.exists && each.visibleTo(server()))
                .sort((a, b) => a.position.distanceBetween(here) - b.position.distanceBetween(here))[0];
            const ref = npc ? `npc:${npc.worldIndex}` : null;
            const menu = ref
                ? await player
                      .menuFor(ref)
                      .then(found => found.menu)
                      .catch(() => null)
                : null;
            if (ref && menu?.some(row => row.option.startsWith(option))) {
                return ref;
            }
            if (tries === 20) {
                throw new Error(`${key} never came within the player's reach for ${option}.`);
            }
            if (ref) {
                await player.camera('left', 20);
            }
            await time.advance(2);
        }
    };
    const talkTo = async (key: string, choices: string[] = []): Promise<string> => {
        await player.click(await npcInReach(key, 'Talk-to'), 'Talk-to');
        const said = await talkThrough(player, time, choices, 300);
        await time.advance(1);
        return said;
    };
    const inventoryOption = async (key: string, option: string) => {
        await player.openTab(INVENTORY_TAB);
        await time.advance(1);
        await player.click(`item:${server().inventory.findIndex(id(key))}`, option);
        await time.advance(2);
    };
    /**
     * Clicks through whatever the chatbox shows (the cutscenes' lines too) until `done` holds, noting every line and
     * each change of the cutscene camera's targets; a chatbox that has just changed is clicked only once drawn again.
     */
    const readThrough = async (done: () => boolean, read: string[], cameras: string[] = [], maxTicks = 300): Promise<void> => {
        const chat = new Conversation(player, time);
        let previous = '';
        for (let tick = 0; tick < maxTicks && !done(); tick++) {
            const camera = await player.cutsceneCamera();
            if (camera?.active) {
                const pair = `${target(camera.moveTo)} ${target(camera.lookAt)}`;
                if (cameras[cameras.length - 1] !== pair) {
                    cameras.push(pair);
                }
            }
            const shown = await chat.text();
            read.push(...shown.filter(text => !read.includes(text)));
            const current = JSON.stringify(shown);
            if (current === previous && shown.includes('Click here to continue')) {
                await chat.click('Click here to continue');
                previous = '';
                continue;
            }
            previous = current;
            await time.advance(1);
        }
        if (!done()) {
            throw new Error(`never got there; the chatbox shows ${JSON.stringify(await chat.text())}`);
        }
    };
    /** Brings one of the player's fights to nothing, as the player's own kill. */
    /** Whether the player hears the sound within the ticks that a few blows take, kept whole meanwhile. */
    const hears = async (sound: number): Promise<boolean> => {
        for (let tick = 0; tick < 30; tick++) {
            server().skills.setHitpoints(server().skills.hitpoints.levelForExp);
            const { observations } = await time.advance(1);
            if (observations.some(({ type, soundId }) => type === 'message.PlaySound' && soundId === sound)) {
                return true;
            }
        }
        return false;
    };
    const beat = async (key: string): Promise<void> => {
        for (let tick = 0; tick < 20 && !fighting(key); tick++) {
            await time.advance(1);
        }
        const npc = fighter(key);
        if (!npc) {
            throw new Error(`no ${key} fights the player`);
        }
        dealDamage(npc, { damage: 500, source: server() });
        await time.advance(1);
    };
    const journal = async (): Promise<string> => {
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        let { text } = await readJournal(player, time, QUEST_NAME);
        // A blow that lands as it opens shuts it. The General's come every fourth tick, as long as opening it takes: a tick later, then
        for (let again = 0; again < 2 && text === ''; again++) {
            await time.advance(1);
            ({ text } = await readJournal(player, time, QUEST_NAME));
        }
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        return text;
    };
    /** A camera target as the scene compares it: the tile and the height above its floor. */
    const target = (tile: CutsceneCameraView['moveTo']): string => `${tile.x},${tile.y}@${tile.heightAboveFloor}`;

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: BY_LADY_SERVIL,
            skills: { attack: 75, strength: 75, defence: 75, hitpoints: 90 },
            settings: { autoRetaliateEnabled: false },
            inventory: [{ itemId: id('rs:coins'), amount: 10 }],
        });
        ({ player, time } = await scene.begin());
        heard = listen(time);
    }, 240_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it("starts with Lady Servil's plea", async () => {
        expect(await journal()).toContain('Lady Servil just North-West of the Khazard Port.');
        const said = await talkTo('rs:lady_servil', ['Can I help you?']);
        expect(said).toContain("Oh I wish this broken cart was my only problem. sob.. I've got to find my family.. sob.");
        expect(said).toContain("He's been after me ever since I declined his hand in marriage.");
        expect(said).toContain("I'll be waiting here for you.");
        expect(stage()).toBe(1);
        expect(await talkTo('rs:lady_servil')).toContain('Brave traveller, please... bring back my family.');
    }, 240_000);

    it("finds the Khazard armour in the guard's chest and puts it on", async () => {
        await goTo(BY_THE_CHEST);
        await player.click(`object:75@${CHEST_AT}`, 'Open');
        for (let tick = 0; tick < 10; tick++) {
            await time.advance(1);
            if ((await player.look(3)).entities.some(seen => seen.ref === `object:76@${CHEST_AT}`)) {
                break;
            }
        }
        await player.click(`object:76@${CHEST_AT}`, 'Search');
        expect(await talkThrough(player, time, [], 30)).toContain(
            'You search the chest, and find the helmet and armour of a Khazard guard.',
        );
        expect([held('rs:khazard_helmet'), held('rs:khazard_armour'), stage()]).toEqual([1, 1, 2]);
        expect(await journal()).toContain('Luckily I found some Khazard armour in a chest');
        await inventoryOption('rs:khazard_helmet', 'Wear');
        await inventoryOption('rs:khazard_armour', 'Wear');
        expect([server().isItemEquipped('rs:khazard_helmet'), server().isItemEquipped('rs:khazard_armour')]).toEqual([true, true]);
    }, 180_000);

    it('gets into the prison past a guard, and finds Jeremy in his cell', async () => {
        await goTo(OUTSIDE_THE_PRISON);
        await player.click(PRISON_DOOR, 'Open');
        const said = await talkThrough(player, time, [], 60);
        expect(said).toContain('This door appears to be locked.');
        expect(said).toContain('Nice observation guard. You could have just asked to be let in like a normal person.');
        await time.advance(2);
        expect(server().position.y).toBeLessThan(OUTSIDE_THE_PRISON.y);

        await goTo(BY_JEREMYS_CELL);
        const jeremy = await talkTo('rs:jeremy_servil');
        expect(jeremy).toContain("Please Sir, don't hurt me.");
        expect(jeremy).toContain("Sshh. This uniform is a disguise, I'm here to help. Where do they keep the keys?");
        expect(jeremy).toContain('The guard always keeps hold of them.');
    }, 180_000);

    it('has the guard by the stairs want Khali brew, buys it from the barman, and trades it for the keys', async () => {
        await goTo(BY_THE_STAIRS);
        expect(await talkTo('rs:khazard_guard:254')).toContain('Now I just want a decent drink. Mind you, too much Khali brew');
        expect(stage()).toBe(3);

        await goTo(IN_THE_BAR);
        const bought = await talkTo('rs:khazard_barman', ["I'd like a Khali brew please."]);
        expect(bought).toContain("There you go, that's five gold coins.");
        expect(bought).not.toContain("That'll be");
        expect(bought).toContain('I suggest lying down before you drink it.');
        expect([held('rs:khali_brew'), held('rs:coins')]).toEqual([1, 5]);

        await goTo(BY_THE_STAIRS);
        const moves = jest.spyOn(all('rs:khazard_guard:254')[0], 'playAnimation');
        const drunk = await talkTo('rs:khazard_guard:254');
        // He drinks the once, as he finishes the bottle: Oltfw1gvWjQ (17 March 2013) 5:02.6
        expect(moves.mock.calls).toEqual([[829]]);
        moves.mockRestore();
        expect(drunk).toContain('You hand a bottle of Khali brew to the guard.');
        expect(drunk).toContain("Here, 'hiccup', take the keysch.");
        expect([held('rs:khali_brew'), held('rs:khazard_cell_keys'), stage()]).toEqual([0, 1, 5]);
    }, 240_000);

    it('keeps the stage over a relog, with the journal for it', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(5);
        const text = await journal();
        expect(text).toContain('After plying one of the guards with some Khali Brew I was able to steal his keys.');
        expect(text).toContain("Now I've got the keys I should try to rescue Lady Servil's family.");
    }, 120_000);

    it('lets Jeremy out, follows him into the arena under the filmed camera, and sees the ogre let out on his father', async () => {
        await goTo(BY_JEREMYS_CELL);
        await player.click(await npcInReach('rs:jeremy_servil', 'Talk-to'), 'Talk-to');
        const read: string[] = [];
        const cameras: string[] = [];
        const most = { jeremy: 0, justin: 0, ogre: 0 };
        await readThrough(
            () => {
                most.jeremy = Math.max(most.jeremy, all('rs:jeremy_servil').length);
                most.justin = Math.max(most.justin, all('rs:justin_servil').length);
                most.ogre = Math.max(most.ogre, all('rs:khazard_ogre').length);
                return stage() === 6 && !server().lock.has('cutscene') && all('rs:khazard_ogre').some(ogre => ogre.position.y > 3167);
            },
            read,
            cameras,
        );
        // The world's own three, never a second of any, and the ogre out of its cage with him it was let out on
        expect(most).toEqual({ jeremy: 1, justin: 1, ogre: 1 });
        seen.cameras = cameras;
        expect(read.join(' ')).toContain('Jeremy look, I have the keys.');
        expect(read.join(' ')).toContain("Quick, help him! That beast will kill him. He's too old to fight.");
        expect(stage()).toBe(6);
        // arena_enter's two camera calls, in order, then the ogre's opening shot
        expect(cameras.slice(0, 3)).toEqual(['2605,3160@350 2603,3153@200', '2603,3162@350 2603,3151@270', '2600,3161@400 2605,3165@200']);
        expect(server().position).toMatchObject({ x: 2603, y: 3155, level: 0 });
        expect(await journal()).toContain('I need to protect Jeremy and his father from a huge Ogre.');
    }, 300_000);

    it('beats the ogre, who stands over Justin until attacked, and is locked up for it by the General', async () => {
        const [ogre] = all('rs:khazard_ogre');
        const stood = `${ogre.position.x},${ogre.position.y}`;
        expect(stood).toBe('2602,3168');
        for (let tick = 0; tick < 18; tick++) {
            await time.advance(1);
            expect([`${ogre.position.x},${ogre.position.y}`, fighting('rs:khazard_ogre')]).toEqual([stood, false]);
        }
        await player.click(await npcInReach('rs:khazard_ogre', 'Attack'), 'Attack');
        for (let tick = 0; tick < 30 && !fighting('rs:khazard_ogre'); tick++) {
            await time.advance(1);
        }
        expect(fighter('rs:khazard_ogre')?.respawns).toBe(true);
        await beat('rs:khazard_ogre');
        const read: string[] = [];
        await readThrough(() => stage() === 9 && !server().lock.has('cutscene'), read);
        const said = read.join(' ');
        expect(said).toContain("You saved my life and my son's, I am eternally in your debt brave traveller.");
        expect(said).toContain("I am the great General Khazard, and the two men you just 'saved' are my property.");
        expect(said).toContain('Guards! Take him to the cells.');
        expect(said).toContain('The General seems to have taken a liking to you.');
        expect(server().position).toMatchObject({ x: 2600, y: 3142, level: 0 });
        // The guard stands on before the cell with his box clicked away, and is gone 30 ticks after he came (Oltfw1gvWjQ 7:41 to 7:48)
        const [guard] = all('rs:khazard_guard:257');
        expect(guard.position).toMatchObject({ x: 2600, y: 3141 });
        for (let tick = 0; tick < 30 && guard.exists; tick++) {
            await time.advance(1);
            expect(guard.position).toMatchObject({ x: 2600, y: 3141 });
        }
        expect(all('rs:khazard_guard:257')).toEqual([]);
        expect(await journal()).toContain("I'm going to have to fight in the Arena!");
    }, 300_000);

    it('is taken out of the cell after Hengrad, and fights the scorpion and Bouncer', async () => {
        const hengrad = await talkTo('rs:hengrad');
        expect(hengrad).toContain('Wait.. sshh, the guard is coming.');
        const read: string[] = [];
        doorsHeard();
        await readThrough(() => fighting('rs:khazard_scorpion'), read);
        // The cell, the arena's door, and the scorpion's cage in silence: Oltfw1gvWjQ (17 March 2013) 8:11.9 and 8:24.0
        expect(doorsHeard()).toEqual([71, 62]);
        expect(read.join(' ')).toContain("everyone's favourite scorpion commence.");
        // Out of the cell and through the arena's door
        expect(server().position).toMatchObject({ x: 2603, y: 3155, level: 0 });
        expect([all('rs:khazard_scorpion').length, fighter('rs:khazard_scorpion')!.respawns]).toEqual([1, true]);
        // insect_attack, every scorpion's in Lost City 377. That film has 3611 scorpion_attack, which came with the new
        // scorpion of May 2007 and is not in the 435's cache
        expect(await hears(537)).toBe(true);
        await beat('rs:khazard_scorpion');
        await readThrough(() => fighting('rs:bouncer'), read);
        // His cage, sent twice in one tick: 10:03.15, twice as loud as the cells' doors
        expect(doorsHeard()).toEqual([71, 71]);
        expect(stage()).toBe(10);
        expect(read.join(' ')).toContain('Time for my puppy. Guards! Guards! Bring on Bouncer!');
        expect(read.join(' ')).toContain("Today's second round of battle is between the outsider and Bouncer.");
        expect([all('rs:bouncer').length, fighter('rs:bouncer')!.respawns]).toEqual([1, true]);
        await beat('rs:bouncer');
        await readThrough(() => stage() === 12, read);
        expect(read.join(' ')).toContain('Nooooo! Bouncer! How dare you?');
        expect(read.join(' ')).toContain('You must remain here so that I may at least have the pleasure of killing you myself.');
        // He who stands in the arena, and no second one
        expect([all('rs:general_khazard').length, fighter('rs:general_khazard')?.respawns]).toEqual([1, true]);
        expect(await journal()).toContain('I can stay to fight him, or I can run away.');
    }, 400_000);

    it('kills the General, and has Lady Servil reward the player', async () => {
        // Struck, his armour rings (blade2_mail), on the same film
        await player.click(await npcInReach('rs:general_khazard', 'Attack'), 'Attack');
        expect(await hears(28)).toBe(true);
        await beat('rs:general_khazard');
        for (let tick = 0; tick < 10 && stage() !== 13; tick++) {
            await time.advance(1);
        }
        expect(stage()).toBe(13);
        const attackBefore = server().skills.attack.exp;
        await goTo(BY_LADY_SERVIL);
        const said = await talkTo('rs:lady_servil');
        expect(said).toContain("You're alive, I thought Khazard's men had taken you.");
        expect(said).toContain('Please take these coins as a sign of my gratitude.');
        await time.advance(2);
        expect(quest()).toMatchObject({ progress: 'complete', complete: true, metadata: { defeatedGeneral: true } });
        expect(server().getQuestPoints()).toBe(2);
        expect(held('rs:coins')).toBe(1005);
        expect(server().skills.attack.exp).toBeGreaterThan(attackBefore);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        const text = await journal();
        expect(text).toContain('General Khazard was a tough foe, but I eventually killed him.');
        expect(text).toContain('QUEST COMPLETE!');
        expect(await talkTo('rs:lady_servil')).toContain('I wait for the cart fixer.');
    }, 300_000);
});
