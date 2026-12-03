import { api } from '../util/browser.js';
import { createController } from './controller.js';

const controller = createController(api);
controller.init = controller.load().then(() => controller.register());

export default controller;
