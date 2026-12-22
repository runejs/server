import type { npcInteractionActionHandler } from '@engine/action/pipe/npc-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { Mood } from '@plugins/quests/mesanim';

/**
 * The recruiter of West Ardougne (720). His talk is the OSRS wiki's Transcript:Recruiter (rev 15031528), which Lost
 * City 377's recruiter.rs2 (289's) matches: his call to arms, a heckle from each of the two citizens who answer him
 * (728 "Plague bringer!", 729 "King Tyras is scum!") when one is within 14 tiles of the player (the script's
 * npc_find), his threat, and a tomato thrown at him, which lands at his feet for the player (200 ticks, the script's
 * lootdrop duration). The moods are the script's.
 */
const HECKLE_RANGE = 14;
const TOMATO_TICKS = 200;

const nearby = (player: Player, key: string): Npc | undefined =>
    activeWorld.npcList.find(
        npc =>
            npc?.exists &&
            npc.key === key &&
            npc.instance === player.instance &&
            npc.position.withinInteractionDistance(player.position, HECKLE_RANGE),
    );

const talk: npcInteractionActionHandler = async ({ player, npc }) => {
    const plagueCitizen = nearby(player, 'rs:man:728');
    const treasonCitizen = nearby(player, 'rs:man:729');
    const participants = [
        player,
        { npc, key: 'recruiter' },
        ...(plagueCitizen ? [{ npc: plagueCitizen, key: 'plague' }] : []),
        ...(treasonCitizen ? [{ npc: treasonCitizen, key: 'treason' }] : []),
    ];
    const finished = await dialogue(participants, [
        recruiter => [Mood.neutral, `Citizens of West Ardougne! King Tyras needs you for his Royal Army! Who will join this noble cause?`],
        ...(plagueCitizen ? [plague => [Mood.angry, `Plague bringer!`]] : []),
        ...(treasonCitizen ? [treason => [Mood.angry, `King Tyras is scum!`]] : []),
        recruiter => [Mood.shock, `Tyras will be informed of these words of treason!`],
    ]);
    if (finished === false) {
        return;
    }
    player.instance.spawnWorldItem(gameId('rs:tomato'), npc.position.copy(), { owner: player, expires: TOMATO_TICKS });
    await dialogue([player], [text => `Someone throws a tomato at the recruiter.`]);
};

export default {
    pluginId: 'rs:recruiter',
    hooks: [
        { type: 'npc_interaction', npcs: 'rs:recruiter', options: 'talk-to', priority: -20, mayPass: true, walkTo: true, handler: talk },
    ],
};
