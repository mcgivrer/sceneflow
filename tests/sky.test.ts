import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ATMO_K, GroundSim, PathSim, SEASON_DOY, atmoJS, dayFactors, fogColor, moonPhase, sunLight, sunPosition, timeLook, windSpeed, windTheta, WIND_MS, WEATHER_WIND } from '../src/lib/skysim';
import { compile } from '../src/lib/compile';
import { exampleGraph } from '../src/lib/example';
import { evalTrack, TIME_PRESETS, WEATHER_PRESETS } from '../src/lib/tracks';
import { KINDS, LABELS, WEATHERS, WINDS } from '../src/lib/catalog';
import { INTENT_SCHEMA, DSL_SCHEMA, graphToYaml, graphToJson, parseDsl } from '../src/lib/dsl';
import { demoIntent, intentToGraph, sanitizeIntent, applyOps, demoOps } from '../src/lib/nano';
import type { Graph, NodeDef } from '../src/lib/types';

const near = (a: number, b: number, e: number, m = '') => assert.ok(Math.abs(a - b) <= e, `${m} ${a} ≉ ${b} (±${e})`);

// ─── Astronomie (skyAstro de STT) ────────────────────────────
test('soleil : hauteur méridienne selon la saison (Paris), levant à l\'est, couchant à l\'ouest', () => {
  const sum = sunPosition(12, SEASON_DOY.summer), win = sunPosition(12, SEASON_DOY.winter);
  near(sum.elev, 90 - 48.86 + sum.decl, 0.05, 'été');                       // 90° − latitude + déclinaison
  assert.ok(sum.elev > 58 && sum.elev < 66, `été ${sum.elev}`);
  assert.ok(win.elev > 14 && win.elev < 21, `hiver ${win.elev}`);
  near(sum.az, 0, 1, 'midi : plein sud'); near(win.az, 0, 1);
  const am = sunPosition(8, SEASON_DOY.spring), pm = sunPosition(17, SEASON_DOY.spring);
  assert.ok(am.az > 40 && am.az < 140, `matin ${am.az}`); assert.ok(pm.az > 220 && pm.az < 320, `soir ${pm.az}`);
  assert.ok(sunPosition(0, SEASON_DOY.winter).elev < -10);                  // minuit : sous l'horizon
  near(Math.hypot(...sunPosition(9.3, 0.4).dir), 1, 1e-9);
});
test('durée du jour : longue l\'été, courte l\'hiver ; jour polaire et nuit polaire aux hautes latitudes', () => {
  const d = (s: string, lat?: number) => sunPosition(12, SEASON_DOY[s], lat).daylight;
  assert.ok(d('summer') > 15 && d('summer') < 16.8, String(d('summer')));
  assert.ok(d('winter') > 7.5 && d('winter') < 8.8, String(d('winter')));
  assert.equal(sunPosition(12, 0.47, 80).daylight, 24); assert.equal(sunPosition(12, 0.97, 80).daylight, 0);
});
test('jour, crépuscule, lumière : monotones et bornés', () => {
  assert.equal(dayFactors(-30).day, 0); assert.equal(dayFactors(60).day, 1);
  let prev = -1; for (let e = -20; e <= 70; e += 2) { const d = dayFactors(e).day; assert.ok(d >= prev - 1e-12); prev = d; }
  assert.ok(dayFactors(1).dusk > 0.9 && dayFactors(60).dusk === 0);
  assert.ok(dayFactors(1, 1).dusk < dayFactors(1, 0).dusk, 'les nuages voilent le couchant');
  const low = sunLight(3), high = sunLight(60);
  assert.ok(low.color[1] < high.color[1] && low.color[2] < high.color[2], 'rougi près de l\'horizon');
  assert.equal(sunLight(-10).k, 0); assert.ok(sunLight(60, 1).k < sunLight(60, 0).k);
});
test('lune : phase périodique (29,53 jours) et déterministe', () => {
  near(moonPhase(0.2), moonPhase(0.2 + 29.530588 / 365.25), 1e-9);
  for (let d = 0; d < 1; d += 0.07) { const p = moonPhase(d); assert.ok(p >= 0 && p < 1); }
  assert.equal(moonPhase(0.5), moonPhase(0.5));
});

// ─── Heure précise → valeurs d'environnement ─────────────────
test('heure précise : retrouve les préréglages de jour et de nuit, continue entre les deux', () => {
  const day = timeLook(13, 'summer'), night = timeLook(23.5, 'summer');
  assert.deepEqual(day.skyTop, TIME_PRESETS.day.skyTop); assert.equal(day.night, 0); assert.ok((day.sun as number) > 55);
  assert.deepEqual(night.skyTop, TIME_PRESETS.night.skyTop); assert.equal(night.night, 1); assert.equal(night.sun, 38);
  const keys = Object.keys(TIME_PRESETS.day); for (const k of keys) assert.ok(k in day, k);
  // continuité : pas de saut d'intensité du soleil d'une minute à l'autre
  let prev = (timeLook(0, 'spring').sunInt as number);
  for (let h = 0; h <= 24; h += 1 / 60) { const v = timeLook(h, 'spring').sunInt as number; assert.ok(Math.abs(v - prev) < 0.12, `saut à ${h} : ${prev} → ${v}`); prev = v; }
  assert.ok((timeLook(7, 'summer').sunInt as number) > (timeLook(4, 'summer').sunInt as number));
  assert.ok((timeLook(6.5, 'winter').night as number) > (timeLook(6.5, 'summer').night as number), 'l\'hiver, l\'aube est plus tardive');
  assert.deepEqual(timeLook(13.0, 'autumn'), timeLook(13 + 24, 'autumn'), 'l\'heure se replie sur 24 h');
});

// ─── Brume, atmosphère, vent ─────────────────────────────────
test('atmosphère de Rayleigh et de Mie : bleu au zénith, halo près du soleil, noir sans soleil', () => {
  const s: [number, number, number] = [0, 0.8, 0.6];
  const z = atmoJS([0, 1, 0], s), h = atmoJS([0.6, 0.3, 0.74], s);
  assert.ok(z[2] > z[0] * 2, 'bleu'); assert.ok(h[0] > 0);
  const sun = atmoJS([0, 0.8, 0.6], s), far = atmoJS([0, 0.8, -0.6], s);
  assert.ok(sun[0] > far[0], 'le halo de Mie est devant le soleil');
  const night = atmoJS([0, 1, 0], [0, -0.5, 0.86]); assert.ok(night[2] < z[2], 'le soleil couché assombrit (le shader fond le ciel par le facteur jour)');
  assert.ok(ATMO_K === 12);
});
test('couleur de la brume : jour clair > nuit ; nuages grisent ; éclair éclaire', () => {
  const n: [number, number, number] = [0.01, 0.02, 0.04];
  const sun: [number, number, number] = [0.3, 0.8, 0.5];
  const day = fogColor(n, sun, 53, 0, 0, 0, 0), ngt = fogColor(n, [0, -1, 0], -40, 0, 0, 0, 0);
  assert.ok(day[0] + day[1] + day[2] > 3 * (ngt[0] + ngt[1] + ngt[2]));
  near(ngt[0], n[0], 1e-9); const cl = fogColor(n, sun, 53, 1, 0, 0, 0); assert.ok(Math.abs(cl[0] - cl[2]) < Math.abs(day[0] - day[2]), 'moins bleu sous les nuages');
  assert.ok(fogColor(n, [0, -1, 0], -40, 0, 0, 0, 0, 1)[2] > ngt[2]);
});
test('vent : rafales déterministes, direction qui tourne lentement', () => {
  assert.equal(windSpeed(7, 0.35, 12.3), windSpeed(7, 0.35, 12.3));
  for (let t = 0; t < 60; t += 0.7) { const v = windSpeed(7, 0.35, t); assert.ok(v > 0 && v < 7 * 1.4); }
  near(windSpeed(18, 0, 5), 18, 1e-12, 'sans rafale');
  near(windTheta(1, 0), 1, 1e-12); assert.ok(Math.abs(windTheta(1, 60) - 1) < 1.7, 'tourne lentement (au plus 1,6 rad d\'amplitude)');
  assert.ok(WIND_MS.calm < WIND_MS.breeze && WIND_MS.breeze < WIND_MS.gale);
  assert.equal(WEATHER_WIND.storm, 'gale'); assert.equal(WEATHER_WIND.clear, 'calm');
});

// ─── Sol mouillé, neige ──────────────────────────────────────
test('sol : se mouille sous la pluie, sèche lentement ; la neige s\'accumule et fond plus vite sous la pluie', () => {
  const rain = (t: number) => (t < 20 ? 1 : 0), none = () => 0;
  const g = new GroundSim(rain, none, 0, 0);
  const w10 = g.at(10).wet, w20 = g.at(20).wet, w40 = g.at(40).wet, w100 = g.at(100).wet;
  assert.ok(w10 > 0.5 && w20 >= w10 && w20 <= 1, `${w10} ${w20}`); assert.ok(w40 < w20 && w40 > 0.5, 'sèche lentement'); assert.ok(w100 < w40);
  const snow = (t: number) => (t < 30 ? 1 : 0);
  const s = new GroundSim(none, snow, 0, 0);
  assert.ok(s.at(10).cover > 0.1 && s.at(30).cover > s.at(10).cover && s.at(30).cover <= 1);
  const melt = new GroundSim(() => 1, none, 0, 1), dry = new GroundSim(none, none, 0, 1);
  assert.ok(melt.at(10).cover < dry.at(10).cover, 'fond plus vite sous la pluie');
  assert.equal(new GroundSim(none, none, 0.6, 0).at(0).wet, 0.6, 'état initial respecté');
});
test('sol : fonction pure de la timeline (rejouable, dans le désordre)', () => {
  const f = (t: number) => Math.max(0, Math.sin(t * 0.3)), a = new GroundSim(f, f, 0.2, 0.1), b = new GroundSim(f, f, 0.2, 0.1);
  const v10 = a.at(10); a.at(40); a.at(3); const back = a.at(10);
  assert.deepEqual(back, v10); assert.deepEqual(b.at(10), v10);
  assert.deepEqual(b.at(7.25), new GroundSim(f, f, 0.2, 0.1).at(7.25));
});
test('chemin du vent : intégrale déterministe, monotone, rejouable', () => {
  const p = new PathSim(() => [3, -1]), q = new PathSim(() => [3, -1]);
  near(p.at(10)[0], 30, 1e-9); near(p.at(10)[1], -10, 1e-9); near(p.at(0.25)[0], 0.75, 1e-9);
  p.at(50); assert.deepEqual(p.at(10), q.at(10));
});

// ─── Compilation : rétrocompatibilité et nouveaux paramètres ──
const envOf = (params: Record<string, unknown>, extra: Partial<Graph> = {}): ReturnType<typeof compile> => {
  const g: Graph = { scenario: 't', seed: 3, nodes: [{ id: 'start', type: 'start', params: {} }, { id: 'e', type: 'environment', params: { preset: 'plaza', time: 'day', weather: 'clear', season: 'summer', ...params } as NodeDef['params'], duration: 0 }, { id: 'end', type: 'end', params: {} }], links: [{ from: 'start', to: 'e' }, { from: 'e', to: 'end' }], ...extra };
  return compile(g);
};
const v = (tl: ReturnType<typeof compile>, k: string, t = 0) => evalTrack(tl.tracks['env.' + k], t);

test('rétrocompatibilité : le scénario d\'exemple compile les mêmes valeurs d\'environnement qu\'avant le lot 9', () => {
  const tl = compile(exampleGraph());
  const before: Record<string, unknown> = { ambient: 0.3, cloud: 0.9, exposure: 1.25, fog: 0.022, rain: 1, snow: 0, snowBase: 0, storm: 0, sun: 38, sunAz: 30, sunInt: 0.55, sunMul: 1.12, wet: 1, leaf: 1, preset: 'sf-street' };
  for (const [k, x] of Object.entries(before)) for (const t of [0, 6, 11]) assert.deepEqual(v(tl, k, t), x, `${k}@${t}`);
  assert.deepEqual(v(tl, 'sunColor'), [0.55, 0.66, 1]); assert.deepEqual(v(tl, 'skyTop'), [0.01, 0.015, 0.045]);
  assert.equal(v(tl, 'night'), 1); assert.equal(v(tl, 'wind'), WIND_MS.breeze, 'pluie : brise');
});
test('toutes les météos et heures existantes se compilent ; la nuit est marquée', () => {
  for (const w of WEATHERS) for (const time of ['dawn', 'day', 'dusk', 'night']) {
    const tl = envOf({ weather: w, time });
    assert.equal(tl.problems.filter((p) => p.level === 'error').length, 0, `${w}/${time}`);
    assert.equal(v(tl, 'night'), time === 'night' ? 1 : 0); assert.ok(typeof v(tl, 'wind') === 'number');
  }
  const bz = envOf({ weather: 'blizzard' }); assert.ok((v(bz, 'snow') as number) > 1 && v(bz, 'rain') === 0 && v(bz, 'wind') === WIND_MS.gale);
  assert.ok((v(bz, 'fog') as number) > (v(envOf({ weather: 'snow' }), 'fog') as number));
  assert.ok(WEATHER_PRESETS.blizzard && LABELS.blizzard === 'Tempête de neige');
});
test('heure précise : le soleil suit l\'astronomie et remplace l\'heure du préréglage', () => {
  const t18 = envOf({ hour: 18, season: 'summer' }), t6 = envOf({ hour: 6, season: 'summer' });
  const p = sunPosition(18, SEASON_DOY.summer); near(v(t18, 'sun') as number, p.elev, 1e-4); near(v(t18, 'sunAz') as number, p.az, 1e-4);
  assert.ok((v(t18, 'sunAz') as number) > 200 && (v(t6, 'sunAz') as number) < 160, 'couchant à l\'ouest, levant à l\'est');
  assert.equal(v(envOf({ hour: 2, time: 'day' }), 'night'), 1, 'l\'heure précise l\'emporte sur le préréglage');
  assert.equal(v(envOf({ hour: null, time: 'night' }), 'night'), 1);
  assert.deepEqual(v(envOf({ hour: 13 }), 'skyTop'), TIME_PRESETS.day.skyTop);
  assert.deepEqual(envOf({ hour: '= 6 + 12' }).tracks['env.sun'] && v(envOf({ hour: '= 6 + 12' }), 'sun'), v(t18, 'sun'), 'expression acceptée');
  assert.equal(v(envOf({ hour: 99 }), 'sun'), v(envOf({ hour: 24 }), 'sun'), 'borné à 24 h');
});
test('couverture, intensité et vent : paramètres facultatifs, bornés', () => {
  assert.equal(v(envOf({ weather: 'clear', cloud: 0.7 }), 'cloud'), 0.7); assert.equal(v(envOf({ weather: 'rain', cloud: 5 }), 'cloud'), 1);
  assert.equal(v(envOf({ weather: 'rain', cloud: null }), 'cloud'), WEATHER_PRESETS.rain.cloud);
  assert.equal(v(envOf({ weather: 'rain', intensity: 0.5 }), 'rain'), 0.5); assert.equal(v(envOf({ weather: 'snow', intensity: 0.25 }), 'snow'), 0.25);
  assert.equal(v(envOf({ weather: 'rain', intensity: 99 }), 'rain'), 1.6);
  assert.equal(v(envOf({ weather: 'clear', wind: 'gale' }), 'wind'), WIND_MS.gale); assert.equal(v(envOf({ weather: 'storm', wind: 'calm' }), 'wind'), WIND_MS.calm);
  assert.equal(v(envOf({ weather: 'storm', wind: 'auto' }), 'wind'), WIND_MS.gale); assert.equal(v(envOf({ weather: 'storm', wind: 'n\'importe quoi' }), 'wind'), WIND_MS.gale);
});
test('déterminisme : même graine, mêmes valeurs ; météo « selon la saison » inchangée', () => {
  const a = envOf({ weather: 'auto', season: 'autumn', hour: 7.5, intensity: 0.8 }), b = envOf({ weather: 'auto', season: 'autumn', hour: 7.5, intensity: 0.8 });
  assert.equal(JSON.stringify(a.tracks), JSON.stringify(b.tracks));
  const picks = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => v(envOf({ weather: 'auto', season: 'winter' }, { seed: s }), 'snow'));
  assert.ok(picks.some((x) => x === 1) && picks.every((x) => x !== 1.6), 'le tirage automatique ne choisit jamais la tempête de neige (distribution inchangée)');
});
test('fondu d\'heure : l\'heure passe progressivement du jour à la nuit sur la durée du nœud', () => {
  const g: Graph = { scenario: 't', seed: 1, nodes: [{ id: 'start', type: 'start', params: {} }, { id: 'a', type: 'environment', params: { preset: 'plaza', time: 'day', weather: 'clear', season: 'summer' }, duration: 0 }, { id: 'b', type: 'environment', params: { preset: 'plaza', hour: 23, weather: 'clear', season: 'summer' }, duration: 10 }, { id: 'end', type: 'end', params: {} }], links: [{ from: 'start', to: 'a' }, { from: 'a', to: 'b' }, { from: 'b', to: 'end' }] };
  const tl = compile(g); const n = (t: number) => v(tl, 'night', t) as number;
  assert.equal(n(0), 0); assert.ok(n(5) > 0 && n(5) < 1); assert.equal(n(10), 1);
});

// ─── Catalogue, validation, DSL, Nano, démo ──────────────────
test('catalogue : nouveaux paramètres de l\'environnement, avec bornes ; valeurs existantes conservées', () => {
  const k = Object.fromEntries(KINDS.environment.params.map((p) => [p.key, p]));
  assert.deepEqual(Object.keys(k), ['preset', 'time', 'hour', 'weather', 'cloud', 'wind', 'intensity', 'season']);
  assert.ok(k.hour.optional && k.hour.min === 0 && k.hour.max === 24); assert.ok(k.cloud.max === 1 && k.intensity.max === 1.6);
  assert.deepEqual(k.wind.options, WINDS); for (const w of ['clear', 'cloudy', 'fog', 'rain', 'storm', 'snow', 'auto']) assert.ok(WEATHERS.includes(w));
  assert.deepEqual(k.time.options, ['dawn', 'day', 'dusk', 'night']);
  for (const o of [...WINDS, 'blizzard']) assert.ok(LABELS[o], o);
});
test('DSL : aller-retour YAML et JSON des nouveaux paramètres ; schémas Nano sans maxLength', () => {
  const g = exampleGraph(); const env = g.nodes.find((n) => n.type === 'environment')!;
  Object.assign(env.params, { hour: 18.5, weather: 'blizzard', cloud: 0.4, wind: 'gale', intensity: 0.7 });
  for (const txt of [graphToYaml(g), graphToJson(g)]) {
    const r = parseDsl(txt); assert.deepEqual(r.errors, []);
    const e = r.graph!.nodes.find((n) => n.type === 'environment')!; assert.deepEqual([e.params.hour, e.params.weather, e.params.cloud, e.params.wind, e.params.intensity], [18.5, 'blizzard', 0.4, 'gale', 0.7]);
  }
  const props = (INTENT_SCHEMA as any).properties;
  assert.ok(props.meteo.enum.includes('blizzard')); assert.deepEqual(props.vent.enum, WINDS); assert.equal(props.vent.maxLength, undefined);
  assert.ok(!JSON.stringify(INTENT_SCHEMA).includes('maxLength') && !JSON.stringify(DSL_SCHEMA).includes('maxLength'));
});
test('validation : valeur hors catalogue ou hors bornes signalée', () => {
  const g = exampleGraph(); const env = g.nodes.find((n) => n.type === 'environment')!;
  Object.assign(env.params, { wind: 'ouragan', hour: 31, cloud: -1, intensity: 9 });
  const msgs = compile(g).problems.map((p) => p.msg).join('\n');
  assert.ok(/wind/.test(msgs) && /hour/.test(msgs) && /cloud/.test(msgs) && /intensity/.test(msgs), msgs);
  Object.assign(env.params, { wind: 'gale', hour: 18, cloud: 0.5, intensity: 1 });
  assert.equal(compile(g).problems.filter((p) => /env|wind|hour|cloud|intensity/.test(p.msg)).length, 0);
});
test('mode démo : tempête de neige, vent, heure précise, intensité ; sans Nano', () => {
  assert.equal(demoIntent('une ville sous une tempête de neige').meteo, 'blizzard'); assert.equal(demoIntent('un blizzard').meteo, 'blizzard');
  assert.equal(demoIntent('un orage').meteo, 'storm'); assert.equal(demoIntent('il neige').meteo, 'snow');
  assert.equal(demoIntent('rue sous un vent violent').vent, 'gale'); assert.equal(demoIntent('plage, vent calme').vent, 'calm'); assert.equal(demoIntent('forêt avec une petite brise').vent, 'breeze');
  assert.equal(demoIntent('une rue').vent, 'auto');
  assert.equal(demoIntent('une place à 18h30').heureExacte, 18.5); assert.equal(demoIntent('la place a 7 h').heureExacte, 7);
  assert.equal(demoIntent('une place à minuit').heureExacte, 0); assert.equal(demoIntent('une place à midi').heureExacte, 12);
  assert.equal(demoIntent('une place').heureExacte, undefined);
  assert.ok(demoIntent('pluie fine, légère').intensite < 1); assert.ok(demoIntent('pluie battante').intensite > 1);
  const g = intentToGraph(demoIntent('place à 18h30 sous une pluie battante avec un vent violent'));
  const e = g.nodes.find((n) => n.type === 'environment')!;
  assert.equal(e.params.hour, 18.5); assert.equal(e.params.wind, 'gale'); assert.ok((e.params.intensity as number) > 1);
  assert.equal(compile(g).problems.filter((p) => p.level === 'error').length, 0);
});
test('Nano : sanitizeIntent reste dans le catalogue pour le vent et la météo', () => {
  const i = sanitizeIntent({ decor: 'plaza', heure: 'day', meteo: 'blizzard', vent: 'ouragan', saison: 'winter', objets: [] });
  assert.equal(i.meteo, 'blizzard'); assert.equal(i.vent, 'auto'); assert.equal(sanitizeIntent({ meteo: 'blizzard', vent: 'gale', objets: [] }).vent, 'gale');
});
test('retouche (démo) : « tempête de neige » et « plus de vent » règlent l\'environnement', () => {
  const g = exampleGraph();
  const a = applyOps(g, demoOps('passe en tempête de neige', g)).graph.nodes.find((n) => n.type === 'environment')!;
  assert.equal(a.params.weather, 'blizzard');
  const b = applyOps(g, demoOps('beaucoup de vent', g)).graph.nodes.find((n) => n.type === 'environment')!; assert.equal(b.params.wind, 'gale');
  const c = applyOps(g, demoOps('il fait 17h', g)).graph.nodes.find((n) => n.type === 'environment')!; assert.equal(c.params.hour, 17);
});

test('couleurs du ciel : bleu le jour, nul la nuit, gris sous les nuages ; direction unitaire', async () => {
  const { skyColors, skyElevation, dirOf } = await import('../src/lib/skysim');
  const d = skyColors(55, 0), n = skyColors(-30, 0), c = skyColors(55, 1);
  assert.ok(d.amb[2] > d.amb[0] && d.zen[2] > d.zen[0] * 3 && d.day === 1); assert.deepEqual(n.amb, [0, 0, 0]); assert.deepEqual(n.sun, [0, 0, 0]);
  assert.ok(Math.abs(c.zen[2] - c.zen[0]) < Math.abs(d.zen[2] - d.zen[0]) && c.sun[0] < d.sun[0]);
  assert.equal(skyElevation(38, 1), -25); assert.equal(skyElevation(38, 0), 38);
  near(Math.hypot(...dirOf(33, 120)), 1, 1e-12); near(dirOf(0, 90)[0], 1, 1e-12); near(dirOf(90, 0)[1], 1, 1e-12);
});

test('éclairs : tracé déterministe (graine, indice, caméra), borné, tombe au sol ; instant de départ cohérent avec lightning()', async () => {
  const { boltStrike, BOLT_V } = await import('../src/lib/skysim');
  const { strikeAt, lightning } = await import('../src/lib/tracks');
  const a = boltStrike(7, 3, [0, 2, 10], [0, -1]), b = boltStrike(7, 3, [0, 2, 10], [0, -1]), c = boltStrike(7, 4, [0, 2, 10], [0, -1]);
  assert.deepEqual(a.pos, b.pos); assert.equal(a.shown, b.shown); assert.notDeepEqual(a.pos, c.pos);
  assert.ok(a.verts > 60 && a.verts <= BOLT_V && a.verts % 3 === 0, String(a.verts));
  let ymax = 0, ymin = 1e9; for (let i = 0; i < a.verts; i++) { assert.ok(Number.isFinite(a.pos[i * 3]) && Number.isFinite(a.pos[i * 3 + 2])); ymax = Math.max(ymax, a.pos[i * 3 + 1]); ymin = Math.min(ymin, a.pos[i * 3 + 1]); }
  assert.ok(ymax > 200 && ymin < 3, `${ymin}..${ymax}`);
  const dz = a.pos[(a.verts - 1) * 3 + 2]; assert.ok(dz < 10, 'vers l\'avant de la caméra (fwd = -z)');
  for (let k = 1; k < 5; k++) { const s = strikeAt(5, k); assert.ok(lightning(5, s + 0.01).f > 0.5 && lightning(5, s - 0.01).f < lightning(5, s + 0.01).f); }
  const n = [...Array(40).keys()].filter((k) => boltStrike(1, k, [0, 0, 0], [0, 1]).shown).length; assert.ok(n > 15 && n < 38, 'environ 72 % visibles : ' + n);
});

test('débris, gouttes sur l\'objectif, nappes : bornés, liés au vent et à la pluie', async () => {
  const { debrisAmount, lensAmount, sheetSlant } = await import('../src/lib/skysim');
  assert.equal(debrisAmount(7, 0, 0), 0); assert.ok(debrisAmount(18, 0, 0) > 0.7); assert.ok(debrisAmount(18, 1, 0) < debrisAmount(18, 0, 0)); assert.equal(debrisAmount(18, 0, 1), 0);
  assert.equal(lensAmount(0.05), 0); assert.equal(lensAmount(1), 1); assert.ok(lensAmount(0.4) > 0.3 && lensAmount(0.4) < 0.5);
  assert.ok(Math.abs(sheetSlant(0, 0)) < 1e-9); assert.ok(sheetSlant(17, 0) < -0.7); assert.ok(Math.abs(sheetSlant(200, 0)) <= 0.9);
});
