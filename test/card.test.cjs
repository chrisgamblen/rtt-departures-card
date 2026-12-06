const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const registry = new Map();
const context = vm.createContext({
  HTMLElement: class {
    constructor() {
      const props = new Map();
      this.style = { setProperty: (k, v) => props.set(k, v), removeProperty: k => props.delete(k), props };
      this.listeners = [];
      this.dispatched = [];
    }
    attachShadow() { this.shadowRoot = { innerHTML: '', addEventListener() {} }; return this.shadowRoot; }
    addEventListener(type, fn) { this.listeners.push([type, fn]); }
    dispatchEvent(event) { this.dispatched.push(event); }
  },
  CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
  Intl, Date,
  window: {},
  customElements: { get: key => registry.get(key), define: (key, value) => registry.set(key, value) },
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../rtt-departures-card.js'), 'utf8'), context);
const Card = registry.get('rtt-departures-card');
const service = {
  scheduled: '06-12-2026 11:39', estimated: '06-12-2026 11:42',
  estimate_arrival: '06-12-2026 12:41', delay: 3, arrival_delay: 1,
  status: 'Delayed', platform: 1, journey_time_mins: 59, stops: 11,
};
function make(config = {}, trains = [service], state = 'OK', attributes = {}) {
  const card = new Card();
  card.setConfig({ entity: 'sensor.departures', ...config });
  card.hass = { states: { 'sensor.departures': { state, attributes: { journey_start: 'AUD', journey_end: 'LST', next_trains: trains, ...attributes } } } };
  return card;
}
const render = (trains, config = {}, state = 'OK') => make(config, trains, state).shadowRoot.innerHTML;
const body = html => html.replace(/<style>[\s\S]*?<\/style>/, '');

test('shows predicted times and independent minute offsets', () => {
  const html = render([service]);
  assert.match(html, /11:42/); assert.match(html, /12:41/);
  assert.match(html, />\+3</); assert.match(html, />\+1</);
  assert.match(html, /tone-warning/);
});
test('cancellation takes precedence over delay and removes predictions', () => {
  const html = render([{ ...service, is_origin_cancelled: true }]);
  assert.match(html, /tone-danger/); assert.match(html, /Cancelled/);
  assert.doesNotMatch(body(html), /12:41|11:42|\+3/);
});
test('unavailable sensor suppresses retained departures', () => {
  const html = render([service], {}, 'unavailable');
  assert.match(html, /Train data unavailable/); assert.doesNotMatch(html, /11:39/);
});
test('platform and arrival controls are independent', () => {
  const withoutPlatform = body(render([service], { show_platform: false, show_summary: false }));
  assert.doesNotMatch(withoutPlatform, /Plat 1/); assert.match(withoutPlatform, /12:41/);
  const withoutArrival = body(render([service], { show_details: false, show_summary: false }));
  assert.match(withoutArrival, /Plat 1/); assert.doesNotMatch(withoutArrival, /12:41/);
});
test('demo is labelled and uses fixtures', () => {
  const html = render([], { demo: 'delays' });
  assert.match(html, /TEST DATA/); assert.match(html, />\+12</);
  assert.match(html, /Next train in 9 min/);
});
test('untrusted title and platform are escaped', () => {
  const html = render([{ ...service, platform: '<img onerror=alert(1)>' }], { title: '<script>alert(1)</script>' });
  assert.doesNotMatch(html, /<script>|<img/); assert.match(html, /&lt;script&gt;/);
});
test('empty departures render an explicit message', () => {
  assert.match(render([]), /No departures in the search window/);
});
test('title defaults to the route codes from the sensor', () => {
  assert.match(render([service]), /AUD → LST/);
  assert.match(render([service], { title: 'Home' }), />Home</);
});
test('summary line is optional and shows platform and journey time', () => {
  const html = render([service]);
  assert.match(html, /<p>[^<]*Plat 1 · ~59 min journey<\/p>/);
  assert.doesNotMatch(body(render([service], { show_summary: false })), /<p>/);
  assert.doesNotMatch(render([service], { show_countdown: false }), /Next train/);
});
test('journey time per row is opt-in', () => {
  assert.doesNotMatch(body(render([service], { show_summary: false })), /59 min · 11 stops/);
  assert.match(render([service], { show_duration: true }), /59 min · 11 stops/);
});
test('no menu button is rendered and taps do nothing by default', () => {
  const card = make();
  assert.doesNotMatch(card.shadowRoot.innerHTML, /<button/);
  card.listeners.find(([type]) => type === 'click')[1]();
  assert.equal(card.dispatched.length, 0);
});
test('tap_action dispatches a standard hass-action', () => {
  const card = make({ tap_action: { action: 'more-info' } });
  assert.match(card.shadowRoot.innerHTML, /actionable/);
  card.listeners.find(([type]) => type === 'click')[1]();
  assert.equal(card.dispatched[0].type, 'hass-action');
  assert.equal(card.dispatched[0].detail.config.tap_action.action, 'more-info');
});
test('styles use standard theme variables only', () => {
  const html = render([service]);
  assert.doesNotMatch(html, /--fluvy/);
  assert.match(html, /var\(--primary-color/); assert.match(html, /var\(--success-color/);
  assert.match(html, /var\(--warning-color/); assert.match(html, /var\(--error-color/);
});
test('colour overrides accept theme names, variables and CSS colours', () => {
  const card = make({ colors: { accent: 'purple', on_time: '--my-green', cancelled: '#ff0000' } });
  assert.equal(card.style.props.get('--rtt-accent'), 'var(--purple-color)');
  assert.equal(card.style.props.get('--rtt-success'), 'var(--my-green)');
  assert.equal(card.style.props.get('--rtt-danger'), '#ff0000');
  card.setConfig({ entity: 'sensor.departures' });
  assert.equal(card.style.props.size, 0);
});
test('invalid options are rejected', () => {
  const card = new Card();
  assert.throws(() => card.setConfig({ entity: 'sensor.x', header: 'loud' }), /header/);
  assert.throws(() => card.setConfig({ entity: 'sensor.x', colors: { sparkle: 'red' } }), /unknown key/);
  assert.throws(() => card.setConfig({ entity: 'sensor.x', colors: { accent: 'red;}' } }), /not a colour/);
  assert.throws(() => card.setConfig({ entity: 'sensor.x', rows: 0 }), /rows/);
});
test('visual editor schema covers every option', () => {
  const names = JSON.stringify(Card.getConfigForm().schema);
  for (const key of ['entity', 'title', 'rows', 'icon', 'show_summary', 'show_countdown', 'show_details', 'show_platform', 'show_duration', 'header', 'tap_action', 'colors'])
    assert.match(names, new RegExp(`"${key}"`));
});
