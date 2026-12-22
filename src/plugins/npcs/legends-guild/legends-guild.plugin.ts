import { goto } from '@engine/world/actor/dialogue';
import { Mood } from '@plugins/quests/mesanim';
import { shopkeeperTalk } from '../shops/shopkeeper-talk-to';

/**
 * The Legends' Guild's two shopkeepers. The words are the OSRS wiki's Transcript:Fionella (rev 14291823) and Siegfried Erkle
 * (14306122), whose Silverlight left his shop on 29 August 2006; the moods are Lost City 377's (fionella.rs2,
 * siegfried_erkle.rs2).
 */
export default {
    pluginId: 'rs:legends_guild_shopkeepers',
    hooks: [
        shopkeeperTalk('rs:fionella', shop => [
            keeper => [Mood.neutral, `Can I help you at all?`],
            options => [
                `Yes please. What are you selling?`,
                [player => [Mood.neutral, `Yes please. What are you selling?`], keeper => [Mood.neutral, `Take a look.`], ...shop],
                `No thanks.`,
                [player => [Mood.neutral, `No thanks`]],
            ],
        ]),
        shopkeeperTalk('rs:siegfried_erkle', shop => [
            keeper => [Mood.sad, `Hello there and welcome to the shop of useful items. Can I help you at all?`],
            (options, tag_Choice) => [
                `What are you selling?`,
                [player => [Mood.neutral, `What are you selling?`], keeper => [Mood.sad, `Take a look.`], ...shop],
                `Do you sell Silverlight?`,
                [
                    player => [Mood.neutral, `Do you sell Silverlight?`],
                    keeper => [
                        Mood.sad,
                        `Silverlight? No, Sir Prysin of Varrock explained that that was a unique sword and told us to stop selling it. If you want Silverlight, but don't have it, you should speak to him.`,
                    ],
                    keeper => [Mood.sad, `So would you like to see what else I have?`],
                    goto('tag_Choice'),
                ],
                `No thanks.`,
                [player => [Mood.neutral, `No thanks.`], keeper => [Mood.sad, `Okay. Well, if you change your mind, do pop back.`]],
            ],
        ]),
    ],
};
