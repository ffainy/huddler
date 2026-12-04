import { api } from '../util/browser.js';
import { createController } from './controller.js';

const controller = createController(api);

// MV3 event pages are woken by the event itself. Listeners must exist before
// the first await or the wake-up event is dispatched with nothing attached.
// Register synchronously here; settings load afterwards and listeners wait.
controller.register();
controller.init = controller.ready();

export default controller;
