import { describePlayedTalks } from './util/played-talks';

// Mizgog's ending is played in his tower alone (imp-catcher.scene.test.ts)
describePlayedTalks(951, ['romeo-and-juliet', 'imp-catcher', 'the-restless-ghost'], /Cutscene imp_catcher_beads cannot be played/);
