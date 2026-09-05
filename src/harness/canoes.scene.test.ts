import type { Player } from '@engine/world/actor/player/player';
import { Skills } from '@engine/world/actor/skills';
import { AXE_ITEM } from '@plugins/skills/woodcutting/woodcutting.constants';
import {
    CANOE_STATIONS,
    CANOE_TYPES,
    PADDLE_ANIMATION,
    PUSH_ANIMATION,
    RIDE,
    SHAPE_WIDGET,
} from '@plugins/skills/woodcutting/canoes/canoes.constants';
import type { Clock, Observation, Until } from './clock';
import { type Look, PlayerChannel, type WidgetView } from './player';
import { Scene } from './scene';

/**
 * Canoes through the client, at the real Lumbridge station: the tree is felled, the canoe shaped and floated
 * from the interfaces as a person would, a destination chosen on the river map, and the player lands on the far
 * bank. The station is one map object whose stage the server sets per player, so every step also checks that
 * the client really draws the stage it was sent.
 */
describe('canoes', () => {
    const SEED = 1337;
    const LUMBRIDGE = CANOE_STATIONS[0];
    const CHAMPIONS_GUILD = CANOE_STATIONS[1];
    const BARBARIAN_VILLAGE = CANOE_STATIONS[2];
    // On the east bank beside the fallen trunk. The tiles south of the station are the River Lum: standing there
    // only ever worked because nothing checked that the player could reach the station.
    const BESIDE_THE_STATION = { x: LUMBRIDGE.at.x + 2, y: LUMBRIDGE.at.y };
    /**
     * The client names the station by the stage it currently draws (a standing tree, a shaped canoe, ...), so it
     * is found by where it stands rather than by one id.
     */
    const station = (look: Look) =>
        look.entities.find(entity => entity.type === 'object' && entity.at.x === LUMBRIDGE.at.x && entity.at.y === LUMBRIDGE.at.y);
    const stationRef = async (player: PlayerChannel): Promise<string> => {
        const found = station(await player.look());
        if (!found) {
            throw new Error('The canoe station is not in view');
        }
        return found.ref;
    };
    const dugout = CANOE_TYPES.find(type => type.name === 'dugout')!;
    const log = CANOE_TYPES.find(type => type.name === 'log')!;
    const expForLevel = (level: number): number => new Skills(null as never).getExpForLevel(level);
    const ofType = (observations: Observation[], type: string): Observation[] => observations.filter(o => o.type === type);
    const messages = (observations: Observation[]): string[] =>
        observations.filter(o => o.type === 'message.ReceiveChatboxMessage').map(o => String(o.message));

    const stationOptions = (look: Look): string[] => station(look)?.options ?? [];

    /**
     * The client names a widget child as `widget:<id << 16 | child>`; the shaping buttons carry no label of their
     * own, so they are found by that reference, the travel buttons by their label.
     */
    const widgetRef = (widgetId: number, child: number): string => `widget:${(widgetId << 16) | child}`;

    /**
     * Waits, a tick at a time, for a button to be on screen and clickable, then clicks it. An interface opens
     * only once the player has walked to the station and the action has run, which takes a few ticks.
     */
    const pressWhenShown = async (
        player: PlayerChannel,
        time: Clock,
        matches: (widget: WidgetView) => boolean,
        describe: string,
        maxTicks = 10,
    ): Promise<void> => {
        for (let tick = 0; tick < maxTicks; tick++) {
            const button = Object.values((await player.interfaces()).widgets)
                .flat()
                .find(widget => widget !== undefined && widget.visible && widget.buttonType === 1 && matches(widget));
            if (button) {
                await player.click(button.ref);
                return;
            }
            await time.advance(1);
        }
        throw new Error(`${describe} never appeared as a button on screen`);
    };

    const pressButton = (player: PlayerChannel, time: Clock, widgetId: number, child: number): Promise<void> =>
        pressWhenShown(player, time, widget => widget.ref === widgetRef(widgetId, child), widgetRef(widgetId, child));

    const pressLabelled = (player: PlayerChannel, time: Clock, option: string): Promise<void> =>
        pressWhenShown(player, time, widget => widget.option === option, `"${option}"`);

    /**
     * Chooses a canoe on the shaping interface. The log has a text button of its own and is clicked as a person
     * would. Every other canoe's lit layer overlays the dim layer's text button, which is the row the client
     * files at that spot: a real click sends that button, but the harness cannot yet attribute it (the layer's
     * row belongs to a hidden parent's child). Those are pressed through the server's button pipeline once the
     * lit layer is shown; everything else in the journey stays in the client.
     */
    const chooseCanoe = async (scene: Scene, player: PlayerChannel, time: Clock, type: (typeof CANOE_TYPES)[number]): Promise<void> => {
        const lit = widgetRef(SHAPE_WIDGET, type.litLayer);
        for (let tick = 0; tick < 10; tick++) {
            const shown = Object.values((await player.interfaces()).widgets)
                .flat()
                .find(widget => widget !== undefined && widget.ref === lit && widget.visible);
            if (shown) {
                if (type.dimLayer === null) {
                    await player.click(widgetRef(SHAPE_WIDGET, type.shapeButtons[1]));
                } else {
                    const server = (scene as unknown as { serverPlayer(): Player }).serverPlayer();
                    server.actionPipeline.call('button', server, SHAPE_WIDGET, type.shapeButtons[1]);
                }
                return;
            }
            await time.advance(1);
        }
        throw new Error(`The lit layer for the ${type.name} never appeared`);
    };

    describe('a dugout from Lumbridge to the Champions’ Guild', () => {
        let scene: Scene;
        let standing: string[];
        let felled: Until;
        let readyToShape: string[];
        let shaped: Until;
        let afloat: string[];
        let pushed: Until;
        let paddleable: string[];
        let arrived: Until;
        let seen: Look;
        let truth: ReturnType<Scene['truth']>;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ at: BESIDE_THE_STATION, skills: { woodcutting: dugout.level }, inventory: [AXE_ITEM.steel] });
            const { player, time } = await scene.begin();

            standing = stationOptions(await player.look());
            await player.click(await stationRef(player), 'Chop-down');
            felled = await time.until({
                observation: 'message.ReceiveChatboxMessage',
                where: { message: 'You fell the tree.' },
                maxTicks: 80,
            });
            await time.advance(3);
            readyToShape = stationOptions(await player.look());

            await player.click(await stationRef(player), 'Shape-Canoe');
            await chooseCanoe(scene, player, time, dugout);
            shaped = await time.until({
                observation: 'message.ReceiveChatboxMessage',
                where: { message: `You make a ${dugout.name} canoe.` },
                maxTicks: 10,
            });
            await time.advance(1);
            afloat = stationOptions(await player.look());

            await player.click(await stationRef(player), 'Float Canoe');
            pushed = await time.until({ observation: 'message.ReceiveChatboxMessage', maxTicks: 8 });
            await time.advance(1);
            paddleable = stationOptions(await player.look());

            await player.click(await stationRef(player), 'Paddle Canoe');
            await pressLabelled(player, time, 'Travel to the Champions Guild.');
            // Once aboard and the channel's region has loaded, a walk click, which a delayed player must ignore.
            // Everything observed from the travel click to the landing is kept together as the ride.
            const ride: Observation[] = [];
            for (let tick = 0; tick < 12; tick++) {
                const seen = (await player.look()).self.position;
                if (seen.x === RIDE.river.boat.x && seen.y === RIDE.river.boat.y) {
                    break;
                }
                ride.push(...(await time.advance(1)).observations);
            }
            ride.push(...(await time.advance(2)).observations);
            await player.clickTile(RIDE.river.boat.x, RIDE.river.boat.y + 2);
            const landing = await time.until({
                observation: 'message.ReceiveChatboxMessage',
                where: { message: `You arrive at ${CHAMPIONS_GUILD.name}. Your canoe sinks.` },
                maxTicks: 40,
            });
            arrived = { ...landing, observations: [...ride, ...landing.observations] };
            // The landing is in another map region, which the client must load before it can place the player
            // there; a few ticks cover that.
            await time.advance(4);
            seen = await player.look();
            truth = scene.truth();
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('starts as a standing tree offering Chop-down', () => {
            expect(standing).toEqual(['Chop-down']);
        });

        it('is felled', () => {
            expect(felled.matched).toBe(true);
        });

        it('is then drawn ready to shape', () => {
            expect(readyToShape).toEqual(['Shape-Canoe']);
        });

        it('is shaped into a dugout for the experience', () => {
            expect(shaped.matched).toBe(true);
        });

        it('is then drawn as a canoe to float', () => {
            expect(afloat).toEqual(['Float Canoe']);
        });

        it('is pushed into the water with the push animation', () => {
            expect(ofType(pushed.observations, 'self.animation').map(o => o.id)).toContain(PUSH_ANIMATION);
        });

        it('floats into a canoe to paddle', () => {
            expect(paddleable).toEqual(['Paddle Canoe']);
        });

        it('rides sitting in the canoe on the hidden channel, paddling', () => {
            expect(ofType(arrived.observations, 'self.animation').map(o => o.id)).toContain(PADDLE_ANIMATION);
        });

        it('ignores a walk click during the ride and only moves again to land', () => {
            const moves = ofType(arrived.observations, 'self.moved').map(o => JSON.stringify(o.to));
            expect(moves).toEqual([JSON.stringify(RIDE.river.boat), JSON.stringify(CHAMPIONS_GUILD.arrive)]);
        });

        it('blacks out the minimap for the ride and restores it on landing', () => {
            const states = ofType(arrived.observations, 'message.SetMinimapState').map(o => o.state);
            expect(states[0]).toBe(2);
            expect(states[states.length - 1]).toBe(0);
        });

        it('blanks the side tabs for the ride and restores them on landing', () => {
            const tabs = ofType(arrived.observations, 'message.ReplaceTabWidget');
            const inventoryTab = tabs.filter(o => o.tabIndex === 3).map(o => Number(o.widgetId));
            expect(inventoryTab[0]).toBe(-1);
            expect(inventoryTab[inventoryTab.length - 1]).toBe(149);
        });

        it('sees the banks drift past', () => {
            const rushes = ofType(arrived.observations, 'message.UpdateNPCs');
            expect(rushes.length).toBeGreaterThan(0);
            expect(
                arrived.observations.some(o => o.type === 'self.moved' && JSON.stringify(o.to) === JSON.stringify(CHAMPIONS_GUILD.arrive)),
            ).toBe(true);
        });

        it("really lands on the bank at the Champions' Guild", () => {
            expect(arrived.matched).toBe(true);
            expect(truth.player.position).toEqual({ ...CHAMPIONS_GUILD.arrive, level: 0 });
        });

        it('sees itself there once the region has loaded', () => {
            expect(seen.self.position).toEqual(CHAMPIONS_GUILD.arrive);
        });

        it('says so, and the canoe is gone', () => {
            expect(messages(arrived.observations)).toContain(`You arrive at ${CHAMPIONS_GUILD.name}. Your canoe sinks.`);
        });

        it('really gave the experience for the dugout', () => {
            expect(truth.player.skills.woodcutting.exp).toBeCloseTo(expForLevel(dugout.level) + dugout.experience, 5);
        });
    });

    describe('a log canoe asked to go two stations', () => {
        let scene: Scene;
        let refused: Until;
        let seen: Look;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ at: BESIDE_THE_STATION, skills: { woodcutting: log.level }, inventory: [AXE_ITEM.steel] });
            const { player, time } = await scene.begin();
            await player.click(await stationRef(player), 'Chop-down');
            await time.until({ observation: 'message.ReceiveChatboxMessage', where: { message: 'You fell the tree.' }, maxTicks: 80 });
            await time.advance(3);
            await player.click(await stationRef(player), 'Shape-Canoe');
            await chooseCanoe(scene, player, time, log);
            await time.until({
                observation: 'message.ReceiveChatboxMessage',
                where: { message: `You make a ${log.name} canoe.` },
                maxTicks: 10,
            });
            await time.advance(1);
            await player.click(await stationRef(player), 'Float Log');
            await time.until({ observation: 'message.ReceiveChatboxMessage', maxTicks: 6 });
            await time.advance(1);
            await player.click(await stationRef(player), 'Paddle Log');
            await pressLabelled(player, time, 'Travel to Barbarian Village.');
            refused = await time.until({ observation: 'message.ReceiveChatboxMessage', maxTicks: 6 });
            seen = await player.look();
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('is told the log cannot get that far', () => {
            expect(messages(refused.observations)).toContain(`Your ${log.name} canoe can't get you as far as ${BARBARIAN_VILLAGE.name}.`);
        });

        it('stays put with the canoe still afloat', () => {
            expect(seen.self.position).toEqual(BESIDE_THE_STATION);
            expect(stationOptions(seen)).toEqual(['Paddle Log']);
        });
    });

    describe('the shaping choice at level 12', () => {
        let scene: Scene;
        let layers: WidgetView[];

        const layer = (child: number): WidgetView | undefined => layers.find(widget => widget.ref === widgetRef(SHAPE_WIDGET, child));

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ at: BESIDE_THE_STATION, skills: { woodcutting: log.level }, inventory: [AXE_ITEM.steel] });
            const { player, time } = await scene.begin();
            await player.click(await stationRef(player), 'Chop-down');
            await time.until({ observation: 'message.ReceiveChatboxMessage', where: { message: 'You fell the tree.' }, maxTicks: 80 });
            await time.advance(3);
            await player.click(await stationRef(player), 'Shape-Canoe');
            await time.until({ observation: 'message.ShowScreenWidget', where: { widgetId: SHAPE_WIDGET }, maxTicks: 8 });
            await time.advance(1);
            layers = Object.values((await player.interfaces()).widgets)
                .flat()
                .filter((widget): widget is WidgetView => widget !== undefined);
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('lights only the log', () => {
            expect(layer(log.litLayer)?.visible).toBe(true);
            expect(layer(log.litLayer)?.option).toBe('Make Log Canoe');
        });

        it('keeps the dugout, stable dugout and waka dim and unclickable', () => {
            for (const type of CANOE_TYPES.filter(candidate => candidate.level > log.level)) {
                expect(layer(type.litLayer)?.visible ?? false).toBe(false);
                expect(layer(type.dimLayer!)?.visible).toBe(true);
            }
        });
    });

    describe('felling a station below level 12', () => {
        let scene: Scene;
        let refused: Until;

        beforeAll(async () => {
            scene = await Scene.create({ seed: SEED });
            scene.placePlayer({ at: BESIDE_THE_STATION, skills: { woodcutting: 11 }, inventory: [AXE_ITEM.steel] });
            const { player, time } = await scene.begin();
            await player.click(await stationRef(player), 'Chop-down');
            refused = await time.until({ observation: 'message.ReceiveChatboxMessage', maxTicks: 6 });
        });

        afterAll(async () => {
            await scene.destroy();
        });

        it('is refused by level', () => {
            expect(messages(refused.observations)).toEqual(['You need a Woodcutting level of 12 to make a canoe.']);
        });
    });
});
