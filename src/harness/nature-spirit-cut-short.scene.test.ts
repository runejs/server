import { gameId } from '@engine/config/item-keys';
import type { QuestKey } from '@engine/config/quest-config';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { dealDamage } from '@plugins/combat/core/hits';
import { NATURE_SPIRIT, QUEST_ID, Stage, stageOf, stateOf, update } from '@plugins/quests/nature-spirit/stages';
import type { EntityView, PlayerChannel } from './player';
import { Scene } from './scene';
import type { Lockstep } from './time';
import { Conversation } from './util/conversation';
import { Fighter } from './util/cut-short';
import { atFeet, fillPack } from './util/full-pack';
import { told } from './util/told';

/**
 * Nature Spirit cut short: gone at every stage, and in the middle of the blessing, the spell over the stones, Filliman's change, the sickle's
 * blessing and the end, each of which is had again; a pack without room; the ghast that nobody strikes, and the one two have struck; two
 * players in the grotto, each with a spirit of their own. plans/server/review/nature-should-be-so.md, 9, 21, 25, 29, 30, 32, 38 and 41.
 */
describe('Nature Spirit, cut short', () => {
    const PLAY = 900_000;
    const CONTINUE = 'Click here to continue';
    const AMULET = 'rs:ghostspeak_amulet';
    const BY_DREZEL = new Position(3440, 9894, 0);
    const BEFORE_THE_GROTTO = new Position(3440, 3337, 0);
    const FAITH = new Position(3440, 3335, 0);
    const BELOW = new Position(3442, 9737, 0);
    const PUZZLE = "I think I've solved the puzzle!";

    let scene: Scene;
    let time: Lockstep;
    let other: PlayerChannel;
    let hero: Fighter;

    const them = (): Player => scene.world.findPlayer(scene.username)!;
    const stage = (who = hero.player) => stageOf(who);
    const held = (key: string, who = hero.player) => who.inventory.amount(gameId(key));
    const set = (progress: QuestKey, who = hero.player) => {
        Object.assign(who.getQuest(QUEST_ID), { progress, complete: progress === 'complete' });
        update(who, { onNatureStone: false, onSpiritStone: false });
    };
    const carries = (...keys: string[]) => {
        hero.player.inventory.clear();
        keys.forEach(key => hero.player.giveItem({ itemId: gameId(key), amount: 1 }));
    };
    const until = async (done: () => boolean, most = 60) => {
        for (let wait = 0; wait < most && !done(); wait++) {
            await time.advance(1);
        }
        expect(done()).toBe(true);
    };
    const put = async (at: Position, who = hero.player) => {
        who.interfaceState.closeAllSlots();
        who.teleport(at.copy());
        await time.advance(3);
    };
    const named =
        (pattern: RegExp, option: string) =>
        ({ name, options }: EntityView) =>
            pattern.test(name ?? '') && options.includes(option);
    const enters = () => hero.clicks('Enter', named(/^grotto$/i, 'Enter'));
    const searches = () => hero.clicks('Search', named(/^grotto$/i, 'Search'));
    const spirits = () => scene.world.npcList.filter(npc => npc?.exists && npc.key === NATURE_SPIRIT);
    /** Clicks a talk on, picking each choice as it is offered, until something is so. */
    const talksUntil = async (done: () => boolean, choices: string[] = []) => {
        const talk = new Conversation(hero.channel, time);
        const left = [...choices];
        for (let step = 0; step < 160 && !done(); step++) {
            const shown = await talk.text();
            const next = left.find(each => shown.includes(each)) ?? (shown.includes(CONTINUE) ? CONTINUE : undefined);
            if (next) {
                await talk.click(next).catch(() => time.advance(1));
                if (next !== CONTINUE) {
                    left.splice(left.indexOf(next), 1);
                }
            } else {
                await time.advance(1);
            }
        }
        expect(done()).toBe(true);
    };
    const isHeld = () => hero.stands().held;
    const isTalking = () => !!hero.player.interfaceState.widgetOpen('chatbox');
    const isHeldOrDone = () => isHeld() || stage() === Stage.stonesWorked;
    const leavesAndComesBack = async () => {
        await hero.isTakenOut();
        await hero.comesBack();
    };

    beforeAll(async () => {
        scene = await Scene.create({ seed: 308, leaveOutNpcSpawns: [], leaveOutItemSpawns: [] });
        const skills = { hitpoints: 99, attack: 80, strength: 80, defence: 80, prayer: 50, crafting: 18 };
        const quests = { 'rs:priest_in_peril': 'complete', 'rs:the_restless_ghost': 'complete' } as const;
        const settings = { autoRetaliateEnabled: false };
        const equipment = { main_hand: { itemId: gameId('rs:wolfbane'), amount: 1 }, neck: { itemId: gameId(AMULET), amount: 1 } };
        const at = { x: BY_DREZEL.x, y: BY_DREZEL.y, level: 0 };
        scene.placePlayer({ at: { ...at, y: 9892 }, skills, quests, settings, equipment });
        scene.placeSecondPlayer({ at, skills, quests, settings, equipment });
        const begun = await scene.begin();
        ({ time, player: other } = begun);
        hero = new Fighter(scene, time, begun.second!);
        for (const who of [them(), hero.player]) {
            who.getQuest('rs:priest_in_peril').metadata.warned = true;
        }
        // The camp's own stay away: a blow shuts whatever is open
        for (const ghast of scene.world.npcList.filter(npc => npc?.key === 'rs:ghast')) {
            if (ghast.position.distanceBetween(BEFORE_THE_GROTTO) <= 25) {
                ghast.kill(false);
            }
        }
    }, 300_000);

    afterAll(async () => {
        await scene?.destroy();
    });

    it(
        'is kept at every stage, and what lies on the stones',
        async () => {
            for (const at of Object.values(Stage)) {
                set(at);
                update(hero.player, { onNatureStone: at === Stage.shownFungus, onSpiritStone: at >= Stage.shownFungus });
                await leavesAndComesBack();
                expect([stage(), stateOf(hero.player)]).toEqual([
                    at,
                    { onNatureStone: at === Stage.shownFungus, onSpiritStone: at >= Stage.shownFungus },
                ]);
            }
        },
        PLAY,
    );

    it(
        'is not begun by who goes before Drezel has handed over the food, nor twice',
        async () => {
            set(Stage.notStarted);
            fillPack(hero.player);
            await put(BY_DREZEL);
            const CHOICES = [
                'Is there anything else interesting to do around here?',
                'Well, what is it, I may be able to help?',
                "Yes, I'll go and look for him.",
                "Yes, I'm sure.",
            ];
            await hero.clicks('Talk-to', named(/drezel/i, 'Talk-to'));
            const talk = new Conversation(hero.channel, time);
            const isSure = async () => (await talk.text()).join(' ').includes("That's great! Many thanks!");
            const left = [...CHOICES];
            for (let step = 0; step < 60 && !(await isSure()); step++) {
                const shown = await talk.text();
                const next = left.find(each => shown.includes(each)) ?? CONTINUE;
                await talk.click(next).catch(() => time.advance(1));
                if (next !== CONTINUE) {
                    left.splice(left.indexOf(next), 1);
                }
            }
            expect(await isSure()).toBe(true);
            await leavesAndComesBack();
            expect([stage(), held('rs:meat_pie:0')]).toEqual([Stage.notStarted, 0]);

            // Without room the pies lie at the feet
            await put(BY_DREZEL);
            await hero.clicks('Talk-to', named(/drezel/i, 'Talk-to'));
            await talksUntil(() => stage() === Stage.started, CHOICES);
            await time.advance(1);
            expect([atFeet(hero.player, 'rs:meat_pie:0'), atFeet(hero.player, 'rs:apple_pie:0')]).toEqual([3, 3]);
        },
        PLAY,
    );

    it(
        'is blessed by Drezel at the second try, the first cut short',
        async () => {
            set(Stage.hasSpell);
            carries('rs:druidic_spell');
            await put(BY_DREZEL);
            let hasPrayed = false;
            const plays = hero.player.playAnimation.bind(hero.player);
            hero.player.playAnimation = ((animation: number | { id: number }) => {
                hasPrayed ||= (typeof animation === 'object' ? animation.id : animation) === 645;
                return plays(animation);
            }) as typeof hero.player.playAnimation;
            await hero.clicks('Talk-to', named(/drezel/i, 'Talk-to'));
            await talksUntil(() => hasPrayed);
            await leavesAndComesBack();
            expect(stage()).toBe(Stage.hasSpell);
            await put(BY_DREZEL);
            await hero.clicks('Talk-to', named(/drezel/i, 'Talk-to'));
            await talksUntil(() => stage() === Stage.blessed);
        },
        PLAY,
    );

    it(
        'has the stones keep what they hold when the spell is cut short, and works it anew',
        async () => {
            set(Stage.shownFungus);
            update(hero.player, { onNatureStone: true, onSpiritStone: true });
            await put(BEFORE_THE_GROTTO);
            await enters();
            await until(isTalking);
            await put(FAITH);
            await hero.clicks('Talk-to', named(/filliman/i, 'Talk-to'));
            await talksUntil(isHeldOrDone, [PUZZLE]);
            await leavesAndComesBack();
            expect(stateOf(hero.player)).toEqual({ onNatureStone: true, onSpiritStone: true });
            if (stage() === Stage.shownFungus) {
                await put(BEFORE_THE_GROTTO);
                await enters();
                await until(isTalking);
                await put(FAITH);
                await hero.clicks('Talk-to', named(/filliman/i, 'Talk-to'));
                await talksUntil(() => stage() === Stage.stonesWorked, [PUZZLE]);
            }
            expect(stage()).toBe(Stage.stonesWorked);
        },
        PLAY,
    );

    it(
        'sees Filliman changed again after going in the middle of it',
        async () => {
            set(Stage.enteredGrotto);
            await put(BELOW);
            await searches();
            await talksUntil(isHeld);
            await leavesAndComesBack();
            expect(stage()).toBe(Stage.enteredGrotto);
            await put(BELOW);
            await searches();
            await talksUntil(() => stage() === Stage.transformed);
        },
        PLAY,
    );

    it(
        'never loses the sickle to a blessing cut short',
        async () => {
            set(Stage.transformed);
            carries('rs:silver_sickle');
            await put(BELOW);
            await searches();
            await talksUntil(isHeld);
            await leavesAndComesBack();
            expect([stage(), held('rs:silver_sickle'), held('rs:silver_sickle_b')]).toEqual([Stage.transformed, 1, 0]);
            await put(BELOW);
            await searches();
            // And gone in the tick in which it is his: all of it is there
            await talksUntil(() => stage() === Stage.sickleBlessed);
            await leavesAndComesBack();
            expect(['rs:silver_sickle', 'rs:silver_sickle_b', 'rs:druid_pouch'].map(key => held(key))).toEqual([0, 1, 1]);
        },
        PLAY,
    );

    it(
        'has another pouch from the Nature Spirit once theirs is lost, and only then',
        async () => {
            set(Stage.sickleBlessed);
            carries('rs:druid_pouch');
            const asks = async (): Promise<void> => {
                await put(BELOW);
                await searches();
                await talksUntil(
                    () => !hero.player.interfaceState.widgetOpen('chatbox') && hasAsked,
                    ["What's this pouch for?", 'Ok, thanks.'],
                );
            };
            let hasAsked = false;
            const { player } = hero;
            const lines = player.outgoingPackets.updateWidgetString.bind(player.outgoingPackets);
            player.outgoingPackets.updateWidgetString = ((...sent: Parameters<typeof lines>) => {
                hasAsked ||= String(sent[2]).includes('Ok thanks.');
                return lines(...sent);
            }) as typeof lines;
            await asks();
            expect(held('rs:druid_pouch')).toBe(1);
            carries();
            hasAsked = false;
            await asks();
            expect(held('rs:druid_pouch')).toBe(1);
        },
        PLAY,
    );

    it(
        'has two in the grotto at once see each a spirit of their own',
        async () => {
            set(Stage.sickleBlessed);
            set(Stage.sickleBlessed, them());
            await put(BELOW);
            await put(new Position(3440, 9737, 0), them());
            await searches();
            await until(() => spirits().length === 1);
            const near = async (channel: PlayerChannel) =>
                (await channel.look(14)).entities.filter(({ type, name }) => type === 'npc' && name === 'Nature Spirit').length;
            await time.advance(2);
            expect([await near(hero.channel), await near(other)]).toEqual([1, 0]);
            const water = (await other.look(12)).entities.find(named(/^grotto$/i, 'Search'))!;
            await other.click(water.ref, 'Search');
            await until(() => spirits().length === 2);
            await time.advance(2);
            expect([await near(hero.channel), await near(other)]).toEqual([1, 1]);
            them().interfaceState.closeAllSlots();
            hero.player.interfaceState.closeAllSlots();
        },
        PLAY,
    );

    it(
        'has a ghast drawn out let everybody be until it is struck, and fall for whoever did the most of it',
        async () => {
            set(Stage.filledPouch);
            set(Stage.filledPouch, them());
            const ghast = await scene.world.spawnNpc('rs:ghast', new Position(3426, 3338, 0), 'SOUTH', 0, null, { respawn: false });
            carries('rs:druid_pouch:2958');
            const lines = told(hero.player);
            await put(new Position(3424, 3338, 0));
            const isSeen = (npc: { key: string }) => npc.key === 'rs:ghast:1053';
            await until(() => isSeen(ghast), 120);
            // The last harvest leaves the empty pouch
            expect([held('rs:druid_pouch:2958'), held('rs:druid_pouch')]).toEqual([0, 1]);
            expect(lines).toContain('You have nothing left in your druid pouch!');
            const { hitpoints } = hero.player.skills;
            const before = hitpoints.level;
            await time.advance(12);
            expect(hitpoints.level).toBeGreaterThanOrEqual(before);
            // The other has the last blow, the player the most
            dealDamage(ghast, { damage: 40, source: hero.player });
            await time.advance(2);
            dealDamage(ghast, { damage: 60, source: them() });
            await until(() => !ghast.exists, 20);
            // Nobody's: Lost City wants both of one and the same
            expect([stage(), stage(them())]).toEqual([Stage.filledPouch, Stage.filledPouch]);

            const another = await scene.world.spawnNpc('rs:ghast', new Position(3426, 3338, 0), 'SOUTH', 0, null, { respawn: false });
            carries('rs:druid_pouch:2958');
            await until(() => isSeen(another), 120);
            dealDamage(another, { damage: 60, source: hero.player });
            await until(() => stage() === Stage.killedOne, 20);
            expect(stage(them())).toBe(Stage.filledPouch);
        },
        PLAY,
    );

    it(
        'ends it whole after going in the middle of the end',
        async () => {
            set(Stage.killedThree);
            carries();
            await put(BELOW);
            await searches();
            await talksUntil(isHeld);
            await leavesAndComesBack();
            expect(stage()).toBe(Stage.killedThree);
            const { crafting } = hero.player.skills;
            const before = crafting.exp;
            await put(BELOW);
            await searches();
            await talksUntil(() => hero.player.getQuest(QUEST_ID).complete);
            expect(crafting.exp - before).toBe(3000);
            expect(hero.player.position.level).toBe(1);
            await leavesAndComesBack();
            expect([hero.player.getQuest(QUEST_ID).complete, hero.player.lock.locked]).toEqual([true, false]);
        },
        PLAY,
    );
});
