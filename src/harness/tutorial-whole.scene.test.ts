import { widgets } from '@engine/config/config-handler';
import { Step } from '@plugins/tutorial-island/progress';
import { serverConfig } from '@server/game/game-server';
import type { PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { clickInView } from './util/click-in-view';
import { IslandPlayer } from './util/island-player';

/**
 * Tutorial Island from the first login to Lumbridge, by one player who tries every way out before its time and logs out
 * halfway (plans: review/tutorial-island.md). Each instructor has a scene of their own for the details.
 */
const TAB = {
    combat: 0,
    skills: 1,
    quests: 2,
    inventory: 3,
    worn: 4,
    prayer: 5,
    magic: 6,
    friends: 8,
    ignores: 9,
    settings: 11,
    emotes: 12,
    music: 13,
};
const DOOR = { guide: 3014, chefIn: 3017, chefOut: 3018, quests: 3019, bank: 3024, advisor: 3025, chapel: 3026 };
const GATE = { survival: 3015, mine: 3021, ratPit: 3022 };
const LADDER = { toCaves: 3029, toBank: 3030 };
const RANGE = 3039;
const COPPER = 3042;
const TIN = 3043;
const FURNACE = 3044;
const ANVIL = 2783;
const CHEER = 8;
const RUN = 0;
const SHOW_STATS = 24;
const WIND_STRIKE = 0;
const HOME_TELEPORT = 591;
const UNDERGROUND = 6400;

const button = (widget: number, child: number): string => `widget:${(widget << 16) | child}`;

describe('Tutorial Island, from start to end', () => {
    let scene: Scene;
    let client: PlayerChannel;
    let time: Lockstep;
    let island: IslandPlayer;

    /** A way on that is shut: it says why, and the player stays where the lesson has them. */
    const refuses = async (what: number, option: string, why: string): Promise<void> => {
        const before = island.step;
        expect(await island.click(what, option, [], 25)).toContain(why);
        expect(island.step).toBe(before);
    };
    /** A way on that is open now, and what it leads to. */
    const passes = async (what: number, option: string, to: number): Promise<void> => {
        await clickInView(client, time, (await island.find(what)).ref, option);
        await island.until(() => island.step === to, 30, `step ${to}`);
        await time.advance(4);
    };
    const cast = async (at: number): Promise<void> => {
        await island.openTab(TAB.magic);
        await client.click(button(widgets.standardSpellbookTab, WIND_STRIKE));
        await clickInView(client, time, (await island.find('Chicken')).ref, 'Cast');
        await island.until(() => island.step === at, 40, 'the spell');
        await time.advance(6);
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 110, leaveOutNpcSpawns: [] });
        serverConfig.newPlayerStart = 'tutorial';
        // The world's own spawns still have him in Lumbridge
        await scene.spawnNpc('rs:runescape_guide', { x: 3094, y: 3107 }, 'SOUTH');
        scene.placePlayer({ newPlayer: true });
        ({ player: client, time } = await scene.begin());
        island = new IslandPlayer(scene, client, time);
        await time.advance(2);
    }, 240_000);

    afterAll(async () => {
        serverConfig.newPlayerStart = 'demo';
        await scene.destroy();
    });

    it("the RuneScape Guide's house", async () => {
        island.self.interfaceState.closeAllSlots();
        await time.advance(2);
        await refuses(DOOR.guide, 'Open', "You need to talk to the 'RuneScape Guide'");
        await island.talk('RuneScape Guide');
        await island.openTab(TAB.settings);
        await island.talk('RuneScape Guide');
        await passes(DOOR.guide, 'Open', Step.movingAround);
    }, 120_000);

    it('the Survival Expert', async () => {
        await island.walk([3102, 3097]);
        await island.talk('Survival Expert');
        await island.openTab(TAB.inventory);
        await island.click('Tree', 'Chop down', [], 30);
        await island.use('rs:tinderbox', { item: 'rs:logs:2511' });
        await island.until(() => island.step === Step.openSkills, 20, 'the fire');
        await island.openTab(TAB.skills);
        await island.talk('Survival Expert');
        for (const next of [Step.burntShrimp, Step.survivalDone]) {
            await clickInView(client, time, (await island.find('Fishing spot', { x: 3101, y: 3092 })).ref, 'Net');
            await island.until(() => island.held('rs:raw_shrimps') === 1, 40, 'a shrimp');
            await island.click('Tree', 'Chop down', [], 30);
            await island.use('rs:tinderbox', { item: 'rs:logs:2511' });
            await time.advance(10);
            await island.use('rs:raw_shrimps', { object: 3038 });
            await island.until(() => island.step === next, 30, 'the shrimp cooked');
            if (next === Step.burntShrimp) {
                await island.walk([3091, 3092]);
                await refuses(GATE.survival, 'Open', 'You need to talk to the Survival Guide');
                await island.walk([3102, 3095]);
            }
        }
        await island.walk([3091, 3092]);
        await passes(GATE.survival, 'Open', Step.findChef);
    }, 240_000);

    it('the Master Chef, the emotes and running', async () => {
        await island.walk([3080, 3084]);
        await passes(DOOR.chefIn, 'Open', Step.talkToChef);
        await island.talk('Master Chef');
        await island.use('rs:bucket_of_water', { item: 'rs:pot_of_flour:2516' });
        await time.advance(2);
        await island.walk([3075, 3082]);
        await island.use('rs:bread_dough', { object: RANGE });
        await island.until(() => island.step === Step.openMusic, 20, 'the bread');
        await island.walk([3073, 3090]);
        await refuses(DOOR.chefOut, 'Open', "You need to finish the Cooking Guide's tasks first.");
        await island.openTab(TAB.music);
        await passes(DOOR.chefOut, 'Open', Step.openEmotes);
        await island.openTab(TAB.emotes);
        await client.click(button(widgets.emotesTab, CHEER));
        await time.advance(2);
        await island.openTab(TAB.settings);
        await client.click(button(widgets.settingsTab, RUN));
        await time.advance(2);
        expect(island.step).toBe(Step.runToGuide);
    }, 120_000);

    it('the Quest Guide', async () => {
        await island.walk([3086, 3128]);
        await passes(DOOR.quests, 'Open', Step.findQuestGuide);
        await refuses(LADDER.toCaves, 'Climb-down', "I don't think you're ready to go down there yet.");
        await island.talk('Quest Guide');
        await island.openTab(TAB.quests);
        await island.talk('Quest Guide');
        await passes(LADDER.toCaves, 'Climb-down', Step.findMiningInstructor);
    }, 120_000);

    it('the Mining Instructor, with a logout halfway', async () => {
        await island.walk([3081, 9502]);
        await island.talk('Mining Instructor');
        await island.click(TIN, 'Prospect', [], 20);
        await island.click(COPPER, 'Prospect', [], 20);
        await island.talk('Mining Instructor');
        await island.click(TIN, 'Mine', [], 20);
        await island.click(COPPER, 'Mine', [], 20);

        const before = {
            step: island.step,
            tabs: await island.tabs(),
            lit: await island.progress(),
            says: await island.instructions(),
            held: island.self.inventory.items.map(item => (item ? [item.itemId, item.amount] : null)),
            exp: island.self.skills.mining.exp,
        };
        await scene.relog(time);
        await time.advance(2);
        expect({
            step: island.step,
            tabs: await island.tabs(),
            lit: await island.progress(),
            says: await island.instructions(),
            held: island.self.inventory.items.map(item => (item ? [item.itemId, item.amount] : null)),
            exp: island.self.skills.mining.exp,
        }).toEqual(before);
        expect(island.self.position.y).toBeGreaterThan(UNDERGROUND);

        await island.walk([3079, 9499]);
        await island.use('rs:tin_ore', { object: FURNACE });
        await island.until(() => island.step === Step.barMade, 20, 'the bar');
        await time.advance(2);
        await island.talk('Mining Instructor');
        await island.walk([3092, 9502]);
        await refuses(GATE.mine, 'Open', 'You need to finish with Mining and Smithing first.');
        await island.walk([3082, 9500]);
        await island.use('rs:bronze_bar', { object: ANVIL });
        await island.until(() => island.self.interfaceState.findWidget(widgets.anvil.widgetId) !== null, 20, 'the smithing screen');
        await time.advance(2);
        const dagger = ((await client.interfaces()).widgets.screen ?? []).find(widget => widget.items?.some(item => item.id === 1205))!;
        const row = dagger.items!.find(item => item.id === 1205)!.slot;
        await client.menuPick(dagger.x + 16, dagger.y + row * 54 + 16, 'Make');
        await island.until(() => island.step === Step.miningDone, 20, 'the dagger');
        await island.walk([3092, 9502]);
        await passes(GATE.mine, 'Open', Step.findCombatInstructor);
    }, 240_000);

    it('the Combat Instructor', async () => {
        await island.walk([3104, 9506]);
        await island.talk('Combat Instructor');
        await island.openTab(TAB.worn);
        await client.click(button(widgets.equipment.widgetId, SHOW_STATS));
        await time.advance(2);
        await island.wield('rs:bronze_dagger');
        island.self.interfaceState.closeAllSlots();
        await time.advance(2);
        await island.talk('Combat Instructor');
        await island.wield('rs:bronze_sword');
        await island.wield('rs:wooden_shield');
        await refuses(GATE.ratPit, 'Open', 'Only enter the rat cage when I say so.');
        await island.openTab(TAB.combat);
        await passes(GATE.ratPit, 'Open', Step.inRatPit);
        await clickInView(client, time, (await island.find('Giant rat')).ref, 'Attack');
        await island.until(() => island.step === Step.firstKill, 200, 'the first rat');
        await clickInView(client, time, (await island.find(GATE.ratPit)).ref, 'Open');
        await island.until(() => island.self.position.x >= 3111, 30, 'out of the pit');
        await time.advance(3);
        await island.talk('Combat Instructor');
        await island.walk([3112, 9524]);
        await refuses(LADDER.toBank, 'Climb-up', "You're not ready to continue yet.");
        await island.wield('rs:shortbow');
        await island.wield('rs:bronze_arrow');
        await island.walk([3112, 9518]);
        await clickInView(client, time, (await island.find('Giant rat')).ref, 'Attack');
        await island.until(() => island.step === Step.combatDone, 250, 'the second rat');
        await island.walk([3112, 9524]);
        await passes(LADDER.toBank, 'Climb-up', Step.findBank);
        expect(island.self.position.y).toBeLessThan(UNDERGROUND);
    }, 240_000);

    it('the bank and the Financial Advisor', async () => {
        await island.walk([3124, 3124]);
        await refuses(DOOR.bank, 'Open', 'You need to open your bank first.');
        await island.talk('Banker', ['Yes.']);
        island.self.interfaceState.closeAllSlots();
        await time.advance(2);
        await island.walk([3124, 3124]);
        await passes(DOOR.bank, 'Open', Step.findAdvisor);
        await island.walk([3129, 3124]);
        await refuses(DOOR.advisor, 'Open', 'You need to talk to the Financial Advisor');
        await island.talk('Financial Advisor');
        await island.walk([3129, 3124]);
        await passes(DOOR.advisor, 'Open', Step.findChapel);
    }, 120_000);

    it('Brother Brace', async () => {
        await island.walk([3130, 3107]);
        await island.click('Large door', 'Open', [], 6);
        await island.walk([3124, 3105]);
        await refuses(DOOR.chapel, 'Open', "You need to finish Brother Brace's tasks");
        await island.talk('Brother Brace');
        await island.openTab(TAB.prayer);
        await island.talk('Brother Brace');
        await island.openTab(TAB.friends);
        await island.openTab(TAB.ignores);
        await island.talk('Brother Brace');
        await passes(DOOR.chapel, 'Open', Step.findMagicInstructor);
    }, 120_000);

    it('the Magic Instructor, and not a step off the island before he says so', async () => {
        await island.walk([3140, 3088]);
        await island.talk('Magic Instructor');
        await island.openTab(TAB.magic);
        await island.until(() => island.step === Step.magicOpened, 5, 'the spells');
        await island.talk('Magic Instructor');
        const { x, y } = island.self.position;
        await island.openTab(TAB.magic);
        await client.click(button(widgets.standardSpellbookTab, HOME_TELEPORT));
        await time.advance(30);
        expect([island.self.position.x, island.self.position.y]).toEqual([x, y]);
        await cast(Step.spellSplashed);
        await cast(Step.spellLanded);
        await island.talk('Magic Instructor', ['No.']);
        expect(island.step).toBe(Step.spellLanded);
    }, 120_000);

    it('and Lumbridge', async () => {
        expect(await island.talk('Magic Instructor', ['Yes.'])).toContain('Welcome to Lumbridge!');
        expect(island.step).toBeUndefined();
        expect([island.self.position.x, island.self.position.y]).toEqual([3222, 3222]);
        expect(island.self.inventory.items.filter(Boolean)).toHaveLength(18);
        const levels = Object.values(island.self.skills.values).map(({ exp }) => island.self.skills.getLevelForExp(exp));
        // Hitpoints start at 10; everything else is taught to 3 and no further
        expect(levels.filter(level => level > 3)).toEqual([10]);
        await scene.relog(time);
        expect(island.step).toBeUndefined();
        expect([island.self.position.x, island.self.position.y]).toEqual([3222, 3222]);
    }, 120_000);
});
