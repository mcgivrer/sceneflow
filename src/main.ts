import { mount } from 'svelte';
import './app.css';
import '@xyflow/svelte/dist/style.css';
import App from './App.svelte';

mount(App, { target: document.getElementById('app')! });
import { app } from './lib/app.svelte';
// Crochets de diagnostic : développement ou ?debug uniquement.
export const DEBUG = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');
if (DEBUG) (window as unknown as { __app: typeof app }).__app = app;
