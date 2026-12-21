'use strict';

// Checkpoint validation and account sync use the same IDs as the lesson menu.
const trainingCatalog = Object.freeze([
    Object.freeze({ id: 'resources', title: 'Choose your resources',
        summary: 'Choose two starting resources, then confirm your selection.', duration: '1 minute' }),
    Object.freeze({ id: 'space-ambush', title: 'Ambush in space',
        summary: 'Play a Gunship and use Ambush against an enemy space unit.', duration: '2 minutes' }),
    Object.freeze({ id: 'leader-deploy', title: 'Deploy your leader',
        summary: 'Deploy Luke with six total resources, even when all are exhausted.', duration: '1 minute' }),
    Object.freeze({ id: 'leader-shield', title: 'Protect a new ally',
        summary: 'Save one resource for Luke to give a new unit a Shield.', duration: '1 minute' }),
    Object.freeze({ id: 'bypass-sentinel', title: 'Slip past a Sentinel',
        summary: 'Use Saboteur to strike the base past a ground Sentinel.', duration: '1 minute' }),
    Object.freeze({ id: 'shoot-first', title: 'Strike before the defender',
        summary: 'Use Shoot First to defeat the guard without taking damage.', duration: '2 minutes' }),
]);
const lessonIds = Object.freeze(trainingCatalog.map(lesson => lesson.id));

module.exports = { trainingCatalog, lessonIds };
