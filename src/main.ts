import { mount } from 'svelte';
import './app.css';
import '@xyflow/svelte/dist/style.css';
import App from './App.svelte';

mount(App, { target: document.getElementById('app')! });
import { app } from './lib/app.svelte';
(window as unknown as { __app: typeof app }).__app = app;
