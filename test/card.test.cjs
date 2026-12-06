const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const registry = new Map();
const context = vm.createContext({
  HTMLElement: class {
    attachShadow() { this.shadowRoot = { innerHTML: '', addEventListener() {} }; }
  },
  window: {},
  customElements: { get: key => registry.get(key), define: (key, value) => registry.set(key, value) },
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../rtt-departures-card.js'), 'utf8'), context);
const Card = registry.get('rtt-departures-card');
const service = {
  scheduled: '06-12-2026 11:39', estimated: '06-12-2026 11:42',
  estimate_arrival: '06-12-2026 12:41', delay: 3, arrival_delay: 1,
  status: 'Delayed', platform: 1,
};
function render(trains, config = {}, state = 'OK') {
  const card = new Card();
  card.setConfig({ entity: 'sensor.departures', ...config });
  card.hass = { states: { 'sensor.departures': { state, attributes: { next_trains: trains } } } };
  return card.shadowRoot.innerHTML;
}
test('shows predicted times and independent minute offsets', () => {
  const html = render([service]);
  assert.match(html, /11:42/); assert.match(html, /12:41/);
  assert.match(html, /\(\+3\)/); assert.match(html, /\(\+1\)/);
  assert.match(html, /header-warning/);
});
test('cancellation takes precedence over delay and removes predictions', () => {
  const html = render([{ ...service, is_origin_cancelled: true }]);
  assert.match(html, /header-danger/); assert.match(html, /Cancelled/);
  assert.doesNotMatch(html, /12:41|11:42|\(\+3\)/);
});
test('unavailable sensor suppresses retained departures', () => {
  const html = render([service], {}, 'unavailable');
  assert.match(html, /Train data unavailable/); assert.doesNotMatch(html, /11:39/);
});
test('platform and arrival controls are independent', () => {
  const withoutPlatform = render([service], { show_platform: false });
  assert.doesNotMatch(withoutPlatform, /Plat 1/); assert.match(withoutPlatform, /12:41/);
  const withoutArrival = render([service], { show_details: false });
  assert.match(withoutArrival, /Plat 1/); assert.doesNotMatch(withoutArrival, /12:41/);
});
test('demo is labelled and hides the entity details action', () => {
  const html = render([], { demo: 'delays' });
  assert.match(html, /TEST DATA/); assert.match(html, /\(\+12\)/);
  assert.doesNotMatch(html, /<button/);
});
test('untrusted title and platform are escaped', () => {
  const html = render([{ ...service, platform: '<img onerror=alert(1)>' }], { title: '<script>alert(1)</script>' });
  assert.doesNotMatch(html, /<script>|<img/); assert.match(html, /&lt;script&gt;/);
});
test('empty departures render an explicit message', () => {
  assert.match(render([]), /No departures in the search window/);
});
