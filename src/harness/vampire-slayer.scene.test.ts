import { findItem, findNpc } from '@engine/config/config-handler';
import { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import type { Observation } from './clock';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import { readJournal, talkThrough } from './talk';
import type { Lockstep } from './time';
import { type Heard, listen } from './util/listen';

/**
 * Vampire Slayer played through the client, the 2006 rework: Morgan, Dr Harlow sent for a beer and then given one for
 * his stake, a relog, the garlic from Morgan's upstairs cupboard, the stairs down to Draynor Manor's basement, the
 * coffin opened and Count Draynor rising out of it (the lid, the Count arising in his coffin, the Count stepping out),
 * the fight: the garlic weakens him, at no hitpoints without a hammer he regenerates, and with the hammer the stake
 * goes in and the quest is done.
 */
describe('Vampire Slayer', () => {
    const SEED = 103;
    const QUEST = 'rs:vampire_slayer';
    const BY_MORGAN = { x: 3097, y: 3268, level: 0 };
    const BY_THE_CUPBOARD = { x: 3097, y: 3270, level: 1 };
    const CUPBOARD_AT = { x: 3096, y: 3269 };
    const BY_THE_MANOR_STAIRS = { x: 3115, y: 3356, level: 0 };
    const STAIRS_AT = { x: 3115, y: 3357 };
    const BASEMENT_LANDING = { x: 3077, y: 9771 };
    const COFFIN_AT = { x: 3077, y: 9775 };
    const RUNE_SCIMITAR = 1333;
    const ATTACK_XP_REWARD = 4825;

    let scene: Scene;
    let player: PlayerChannel;
    let time: Lockstep;
    let heard: Heard[];

    const server = () => scene.world.findPlayer(scene.username)!;
    const id = (key: string) => findItem(key)!.gameId;
    const npcId = (key: string) => findNpc(key)!.gameId;
    const stage = () => server().getQuest(QUEST).progress;
    const held = (key: string) => server().inventory.amount(id(key));
    const messages = (observations: Observation[]): string[] =>
        observations
            .filter(observation => observation.type === 'message.ReceiveChatboxMessage')
            .map(observation => String(observation.message));
    /** Messages until one of them is `last`, or the ticks run out. */
    const messagesUntil = async (last: string, ticks = 60): Promise<string[]> => {
        const said: string[] = [];
        for (let tick = 0; tick < ticks && !said.includes(last); tick++) {
            said.push(...messages((await time.advance(1)).observations));
        }
        return said;
    };
    const goTo = async (to: { x: number; y: number; level: number }) => {
        server().teleport(new Position(to.x, to.y, to.level));
        await time.advance(3);
    };
    /**
     * Next to where an NPC has wandered: Dr Harlow wanders the Blue Moon Inn, and from a fixed spot the camera may not
     * have him in view.
     */
    const goToNpc = async (key: string) => {
        const npc = scene.world.npcList.find(each => each?.key === key)!;
        await goTo({ x: npc.position.x, y: npc.position.y, level: npc.position.level });
    };
    const talkToHarlow = async (choices: string[] = []): Promise<string> => {
        await goToNpc('rs:dr_harlow');
        return talkTo('Dr Harlow', choices);
    };
    const entity = async (type: 'npc' | 'object', name: string, option?: string) => {
        const found = (await player.look(8)).entities.find(
            seen => seen.type === type && seen.name === name && (!option || seen.options.includes(option)),
        );
        if (!found) {
            throw new Error(`No ${type} ${name}${option ? ` with ${option}` : ''} in view.`);
        }
        return found;
    };
    const objectAt = async (name: string, where: { x: number; y: number }, option: string) => {
        const found = (await player.look(8)).entities.find(
            seen =>
                seen.type === 'object' &&
                seen.name === name &&
                seen.at.x === where.x &&
                seen.at.y === where.y &&
                seen.options.includes(option),
        );
        if (!found) {
            throw new Error(`No ${name} to ${option} at ${where.x},${where.y}.`);
        }
        return found;
    };
    const talkTo = async (name: string, choices: string[] = []): Promise<string> => {
        await player.click((await entity('npc', name, 'Talk-to')).ref, 'Talk-to');
        const said = await talkThrough(player, time, choices, 200);
        await time.advance(1);
        return said;
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: SEED, leaveOutNpcSpawns: [] });
        scene.placePlayer({
            at: BY_MORGAN,
            skills: { attack: 70, strength: 70, defence: 70, hitpoints: 70 },
            equipment: { main_hand: RUNE_SCIMITAR },
        });
        ({ player, time } = await scene.begin());
        heard = listen(time);
    }, 240_000);

    afterAll(async () => {
        await scene.destroy();
    });

    it('starts with Morgan, who sends the player to Dr Harlow in the Blue Moon Inn', async () => {
        const said = await talkTo('Morgan', ["Ok, I'm up for an adventure."]);
        expect(said).toContain('Please please help us, bold adventurer!');
        expect(said).toContain("Okay, I'm up for an adventure.");
        expect(said).toContain('He can normally be found in the Blue Moon Inn in Varrock,');
        expect(said).toContain("I'll look him up then.");
        expect(stage()).toBe(1);
        expect(await talkTo('Morgan')).toContain('Please hurry!');
    }, 180_000);

    it('has Dr Harlow ask for a beer, and send the player to buy one', async () => {
        const said = await talkToHarlow(['Morgan needs your help!']);
        expect(said).toContain('Buy me a drrink pleassh...');
        expect(said).toContain('Morgan you shhay..?');
        expect(said).toContain('Buy ush a drink anyway...');
        expect(stage()).toBe(2);
        expect(await talkToHarlow()).toContain("I'll just go and buy one.");
        expect(stage()).toBe(2);
    }, 180_000);

    it('trades the beer for a stake and the way to kill a vampire', async () => {
        server().giveItem('rs:beer');
        await time.advance(1);
        heard.splice(0);
        const said = await talkToHarlow();
        expect(said).toContain('You give a beer to Dr Harlow.');
        expect(said).toContain('Dr Harlow appears to sober up slightly.');
        expect(said).toContain("Well you're gonna to need a stake, otherwise he'll just regenerate.");
        expect(said).toContain('Dr Harlow hands you a stake.');
        expect(said).toContain('But remember, a vampire is still a dangerous foe!');
        expect(stage()).toBe(3);
        expect([held('rs:beer'), held('rs:stake')]).toEqual([0, 1]);
        // JmlR1NcDkGI (30 September 2006) 1:01 to 1:18 has only the inn's own noises, which the client makes by itself
        expect(heard).toEqual([]);
    }, 180_000);

    it('keeps the stage over a relog, with the 2009 journal for it', async () => {
        await scene.relog(time);
        await time.advance(2);
        expect(stage()).toBe(3);
        const journal = await readJournal(player, time, 'Vampire Slayer');
        expect(journal.text).toContain('Dr Harlow gave me a stake to finish off the Vampire');
        // What is still to be fetched, and nothing the player does not have
        expect(journal.text).toMatch(/find some <?.*garlic.*in .*Morgan's.* house\..*I'll also need a .*hammer/);
        expect(journal.text).not.toContain("I've got a hammer");
        expect(journal.text).toContain("that's living in the basement.");
        expect(journal.clipped).toEqual([]);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 120_000);

    it("takes garlic from Morgan's upstairs cupboard", async () => {
        await goTo(BY_THE_CUPBOARD);
        await player.click((await objectAt('Cupboard', CUPBOARD_AT, 'Open')).ref, 'Open');
        expect(await messagesUntil('You open the cupboard.', 10)).toContain('You open the cupboard.');
        // It opens the tick after the hand goes to it
        await time.advance(1);
        await player.click((await objectAt('Cupboard', CUPBOARD_AT, 'Search')).ref, 'Search');
        const said = await messagesUntil('The cupboard contains garlic. You take a clove.', 10);
        expect(said).toContain('The cupboard contains garlic. You take a clove.');
        expect(held('rs:garlic')).toBe(1);
    }, 120_000);

    it('walks down the manor’s stairs to the basement', async () => {
        await goTo(BY_THE_MANOR_STAIRS);
        await player.click((await objectAt('Stairs', STAIRS_AT, 'Walk-Down')).ref, 'Walk-Down');
        const said = await messagesUntil('You walk down the stairs...', 10);
        await time.advance(1);
        expect(said).toContain('You walk down the stairs...');
        expect([server().position.x, server().position.y]).toEqual([BASEMENT_LANDING.x, BASEMENT_LANDING.y]);
    }, 120_000);

    it('burns the feet of a player crossing the middle of the candles, not of one at their edge', async () => {
        const overhead = jest.spyOn(Player.prototype, 'overhead');
        const crossing = async (x: number, y: number) => {
            await player.walkTo(x, y);
            return messages((await time.advance(4)).observations).filter(line => line === 'The candles burn your feet!').length;
        };
        // 3077,9772 has candles too, the outer ones (11473)
        expect(await crossing(3077, 9772)).toBe(0);
        const hitpoints = server().skills.hitpoints.level;
        expect(await crossing(3076, 9772)).toBe(1);
        expect(overhead.mock.calls).toEqual([[expect.stringMatching(/^(Ow!|Eeek!|Oooch!|Gah!)$/)]]);
        expect(server().skills.hitpoints.level).toBe(hitpoints);
        expect(await crossing(3077, 9772)).toBe(0);
        overhead.mockRestore();
    }, 120_000);

    /** What the player was told from the coffin's opening on: the garlic speaks as soon as the Count swings. */
    const fightMessages: string[] = [];

    it('raises Count Draynor from his coffin, as the client sees it', async () => {
        const coffinForms: (number | null)[] = [];
        const counts: { id: number; animation: number | null }[] = [];
        // The step out is one frame of four client cycles, gone before the next look: it is read as it arrives
        const played: { id: number; animation: number }[] = [];
        let lidHeard = false;
        await player.click((await objectAt('Coffin', COFFIN_AT, 'Open')).ref, 'Open');
        let lidLifted = -1;
        let shutAgain = -1;
        // He steps out onto the player's own tile, then off it, and strikes
        let offThePlayer = -1;
        let struck = -1;
        // Until the coffin has shut behind him, long into the fight, in which the player only stands there
        for (let tick = 0; tick < 80 && shutAgain < 0; tick++) {
            server().skills.setHitpoints(server().skills.hitpoints.levelForExp);
            const { observations } = await time.advance(1);
            fightMessages.push(...messages(observations));
            lidHeard ||= observations.some(({ type, soundId }) => type === 'message.PlaySound' && soundId === 54);
            played.push(
                ...observations
                    .filter(observation => observation.type === 'npc.animation')
                    .map(observation => ({ id: observation.id as number, animation: observation.animation as number })),
            );
            const out = scene.world.npcList.find(npc => npc?.key === 'rs:count_draynor');
            offThePlayer = offThePlayer < 0 && out && !out.position.equals(server().position) ? tick : offThePlayer;
            struck = struck < 0 && observations.some(({ type }) => type === 'self.hit') ? tick : struck;
            const seen = (await player.look(8)).entities;
            const coffin = seen.find(each => each.type === 'object' && each.at.x === COFFIN_AT.x && each.at.y === COFFIN_AT.y);
            const form = coffin?.id ?? null;
            if (coffinForms[coffinForms.length - 1] !== form) {
                coffinForms.push(form);
                lidLifted = form === 11208 ? tick : lidLifted;
                shutAgain = form === 2614 && lidLifted >= 0 ? tick : shutAgain;
            }
            counts.push(
                ...seen
                    .filter(each => each.type === 'npc' && each.name === 'Count Draynor')
                    .map(each => ({ id: each.id!, animation: each.animation ?? null })),
            );
        }
        // The lid lifts, the coffin goes while he rises in it (his own model has one), stands open as he steps out, never
        // shut in between, and shuts some 55 ticks after the lid lifted, as on two videos of 2006
        expect(coffinForms).toEqual([2614, 11208, null, 2615, 2614]);
        expect(shutAgain - lidLifted).toBe(55);
        expect(lidHeard).toBe(true);
        expect(counts).toContainEqual({ id: npcId('rs:count_draynor:3154'), animation: 3114 });
        expect(counts.map(seen => seen.id)).toContain(npcId('rs:count_draynor'));
        expect(played).toContainEqual({ id: npcId('rs:count_draynor'), animation: 3115 });
        // He rose for this player alone
        const count = scene.world.npcList.find(npc => npc?.key === 'rs:count_draynor');
        expect(count?.instance.instanceId).toBe(server().personalInstance.instanceId);
        // On the tile he always steps out to, where this player stood, and off it to fight
        expect(count?.initialPosition).toMatchObject({ x: 3077, y: 9774 });
        expect(count?.position.equals(server().position)).toBe(false);
        // On film (67aR5-_INcU, 1:16.2 and 1:16.8) his blow comes the tick after that step
        expect(struck - offThePlayer).toBe(1);
    }, 120_000);

    it('is weakened by the garlic and, with a stake but no hammer, regenerates at no hitpoints', async () => {
        await player.click((await entity('npc', 'Count Draynor', 'Attack')).ref, 'Attack');
        fightMessages.push(...(await messagesUntil('The vampire seems to regenerate!', 150)));
        expect(fightMessages).toContain('The vampire seems to weaken.');
        expect(fightMessages).toContain("You're unable to push the stake far enough in!");
        expect(fightMessages).toContain('The vampire seems to regenerate!');
        expect(stage()).toBe(3);
        expect(held('rs:stake')).toBe(1);
    }, 240_000);

    it('takes the stake, driven in with a hammer, and completes the quest', async () => {
        const attackXp = server().skills.attack.exp;
        server().giveItem('rs:hammer');
        const staked = "You hammer the stake into the vampire's chest!";
        const seen: Observation[] = [];
        for (let tick = 0; tick < 150 && !messages(seen).includes(staked); tick++) {
            seen.push(...(await time.advance(1)).observations);
        }
        expect(messages(seen)).toContain(staked);
        // The player drives it in as he falls, in the tick of the message; the quest ends two ticks later
        const stakedAt = seen.find(observation => messages([observation]).includes(staked))!.tick;
        const scroll = await time.until({ observation: 'message.ShowScreenWidget', maxTicks: 6 });
        seen.push(...scroll.observations);
        expect(seen).toContainEqual(expect.objectContaining({ type: 'self.animation', id: 806, tick: stakedAt }));
        expect(seen).toContainEqual(
            expect.objectContaining({ type: 'npc.animation', id: npcId('rs:count_draynor'), animation: 836, tick: stakedAt }),
        );
        const completedAt = scroll.observations.find(observation => observation.type === 'message.ShowScreenWidget')!.tick;
        expect(completedAt - stakedAt).toBe(2);
        expect(server().getQuest(QUEST)).toMatchObject({ progress: 'complete', complete: true });
        await time.advance(1);
        expect([held('rs:stake'), held('rs:hammer'), held('rs:garlic')]).toEqual([0, 1, 1]);
        expect(server().getQuestPoints()).toBe(3);
        // The fight's own experience comes on top of the reward
        expect(server().skills.attack.exp - attackXp).toBeGreaterThanOrEqual(ATTACK_XP_REWARD);
        expect((await player.look(8)).entities.some(each => each.type === 'npc' && each.name === 'Count Draynor')).toBe(false);
        server().interfaceState.closeAllSlots();
        await time.advance(1);
        const journal = await readJournal(player, time, 'Vampire Slayer');
        expect(journal.text).toContain('I have killed the Vampire, Count Draynor. Draynor Village is now safe!');
        expect(journal.text).toContain('QUEST COMPLETE!');
        server().interfaceState.closeAllSlots();
        await time.advance(1);
    }, 240_000);

    it('has Morgan’s and Harlow’s lines for after, and the coffin holds only a pillow', async () => {
        await player.click((await objectAt('Coffin', COFFIN_AT, 'Open')).ref, 'Open');
        await time.advance(4);
        // Still open after longer than the film's fourteen seconds
        await time.advance(25);
        await player.click((await objectAt('Coffin', COFFIN_AT, 'Search')).ref, 'Search');
        expect(await talkThrough(player, time, [], 20)).toContain("There's only a pillow in here...");
        await goTo(BY_MORGAN);
        expect(await talkTo('Morgan')).toContain('You will always be a hero in our village!');
        expect(await talkToHarlow()).toContain("I think you've had enough.");
    }, 180_000);
});
