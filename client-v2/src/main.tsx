import { render } from 'preact';
import '@shared/css/main.css';
import '@shared/css/tokens.css';
import '@shared/css/components.css';
import '@shared/css/platform-shell.css';
import '@shared/css/platform.css';
import '@shared/css/flow-tabs.css';
import './app.css';
import '@shared/js/ui-mode.js';
import { App, preloadPage } from './app';
import './engine';
import { initialLang, setLang } from './i18n';
import { captureInstallPrompt, registerServiceWorker } from './pwa';
import { route, startRouter } from './router';
import { captureSeed } from './seed';
import { startRoomStore } from './room-store';
import { startShellStore } from './shell-store';
import { startTMatchStore } from './tmatch-store';
import { connect } from './socket';
import { bindTabSwipe } from './tab-swipe';

captureSeed(); // before anything renders over the shell
registerServiceWorker();
captureInstallPrompt(); // #674: the event can fire before the home chunk is here
startRouter();
connect();        // before any text or component: the handshake overlaps the rest of the load
startRoomStore(); // a deep link to a room joins now
startTMatchStore();
startShellStore();
bindTabSwipe();
// #589: #app holds the server's static nav + heading; render() reuses those nodes once texts and page chunk are here.
void Promise.all([setLang(initialLang()), preloadPage(route.value.name)]).then(() => render(<App />, document.getElementById('app')!));
