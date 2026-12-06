/* RTT Departures Card v1.0.0 — theme-agnostic, standalone, no dependencies. */
const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// RTT currently emits London wall-clock strings. Do not feed these to Date.parse:
// browsers and client time zones disagree on DD-MM-YYYY values.
const CLOCK = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/;
function clock(value) {
  const match = CLOCK.exec(String(value ?? ''));
  return match && +match[4] < 24 && +match[5] < 60 ? `${match[4]}:${match[5]}` : '—';
}
// Minutes since the epoch for a London wall-clock value, compared only with londonNow().
function wallMinutes(value) {
  const m = CLOCK.exec(String(value ?? ''));
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]) / 60000 : null;
}
function londonNow(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/London', hourCycle:'h23', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit'}).formatToParts(date).map(x => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) / 60000;
}
function number(value) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
}
function trainStatus(train) {
  const raw = String(train.status ?? '').trim().toLowerCase();
  const departure = number(train.delay);
  const arrival = number(train.arrival_delay);
  if (train.is_origin_cancelled === true || raw === 'cancelled' || raw === 'canceled') return {tone:'danger', label:'Cancelled', cancelled:true};
  if (raw === 'delayed' || raw === 'late' || departure > 0 || arrival > 0) return {tone:'warning', label:'Delayed'};
  if (['ok','on time','early'].includes(raw)) return {tone:'success', label:departure < 0 ? 'Early' : 'On time'};
  return {tone:'unknown', label:'Status unknown'};
}

// Home Assistant's named theme colours (the same names Mushroom and tile cards accept).
const NAMED = new Set(['primary','accent','success','warning','error','info','red','pink','purple','deep-purple','indigo','blue','light-blue','cyan','teal','green','light-green','lime','yellow','amber','orange','deep-orange','brown','grey','blue-grey','black','white','disabled']);
function cssColour(value) {
  const v = String(value ?? '').trim();
  if (!v) return null;
  if (NAMED.has(v)) return `var(--${v}-color)`;
  if (/^--[\w-]+$/.test(v)) return `var(${v})`;
  if (/^[#\w(),.%\s/-]+$/.test(v) && !/[;{}<>]/.test(v)) return v;
  throw new Error(`colors: "${v}" is not a colour.`);
}
const FORM_LABELS = {entity:'RealTimeTrains sensor', title:'Title (defaults to the route codes)', rows:'Departures to show', icon:'Icon', show_summary:'Summary line', show_countdown:'Countdown in summary', show_details:'Arrival column', show_platform:'Platform under departure', show_duration:'Journey time and stops', header:'Header style', tap_action:'Tap action', accent:'Accent', on_time:'On time', delayed:'Delayed', cancelled:'Cancelled', unknown:'Unknown status', text:'Text', secondary_text:'Secondary text', divider:'Dividers', header_text:'Header text (solid header)'};
const COLOUR_KEYS = {accent:'--rtt-accent', on_time:'--rtt-success', delayed:'--rtt-warning', cancelled:'--rtt-danger', unknown:'--rtt-neutral', text:'--rtt-text', secondary_text:'--rtt-muted', divider:'--rtt-divider', header_text:'--rtt-on-tone'};

// Local preview fixtures never write Home Assistant state or call RTT.
const DEMO_DEPARTURES = {
  delays: [
    {scheduled:'16-11-2026 11:39', estimated:'16-11-2026 11:42', estimate_arrival:'16-11-2026 12:41', delay:3, arrival_delay:1, status:'Delayed', platform:1, journey_time_mins:59, stops:11},
    {scheduled:'16-11-2026 12:17', estimated:'16-11-2026 12:29', estimate_arrival:'16-11-2026 13:20', delay:12, arrival_delay:9, status:'Delayed', platform:1, journey_time_mins:51, stops:6},
    {scheduled:'16-11-2026 12:39', estimated:'16-11-2026 12:39', estimate_arrival:'16-11-2026 13:41', delay:0, arrival_delay:0, status:'OK', platform:1, journey_time_mins:62, stops:17},
  ],
  cancellations: [
    {scheduled:'16-11-2026 11:39', estimated:'16-11-2026 11:39', delay:0, status:'Cancelled', is_origin_cancelled:true, platform:1},
    {scheduled:'16-11-2026 12:17', estimated:'16-11-2026 12:22', estimate_arrival:'16-11-2026 13:14', delay:5, arrival_delay:3, status:'Delayed', platform:1, journey_time_mins:52, stops:6},
    {scheduled:'16-11-2026 12:39', estimated:'16-11-2026 12:39', estimate_arrival:'16-11-2026 13:41', delay:0, arrival_delay:0, status:'OK', platform:1, journey_time_mins:62, stops:17},
  ],
};
const DEMO_NOW = '16-11-2026 11:33';

class RTTDeparturesCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode:'open'});
    this.addEventListener('click', () => {
      if (this._config?.tap_action?.action && this._config.tap_action.action !== 'none' && !this._config.demo)
        this.dispatchEvent(new CustomEvent('hass-action', {detail:{config:{entity:this._config.entity, tap_action:this._config.tap_action}, action:'tap'}, bubbles:true, composed:true}));
    });
  }
  connectedCallback() { this._timer = setInterval(() => this._config?.show_countdown && this._render(), 30000); }
  disconnectedCallback() { clearInterval(this._timer); }
  setConfig(config) {
    if (!config.entity || !config.entity.startsWith('sensor.')) throw new Error('Choose a RealTimeTrains sensor entity.');
    if (config.demo !== undefined && !Object.hasOwn(DEMO_DEPARTURES, config.demo)) throw new Error('demo must be delays or cancellations.');
    const rows = config.rows ?? 3;
    if (!Number.isInteger(rows) || rows < 1 || rows > 10) throw new Error('rows must be an integer from 1 to 10.');
    if (config.header !== undefined && !['tint','solid','plain'].includes(config.header)) throw new Error('header must be tint, solid or plain.');
    if (config.tap_action !== undefined && (typeof config.tap_action !== 'object' || config.tap_action === null)) throw new Error('tap_action must be an action object, for example {action: more-info}.');
    if (config.colors !== undefined && (typeof config.colors !== 'object' || config.colors === null || Array.isArray(config.colors))) throw new Error('colors must be a map, for example {accent: cyan}.');
    const colours = {};
    for (const [key, value] of Object.entries(config.colors ?? {})) {
      if (!COLOUR_KEYS[key]) throw new Error(`colors: unknown key "${key}". Use ${Object.keys(COLOUR_KEYS).join(', ')}.`);
      colours[COLOUR_KEYS[key]] = cssColour(value);
    }
    this._config = {show_details:true, show_platform:true, show_summary:true, show_countdown:true, show_duration:false, header:'tint', icon:'mdi:train', ...config, rows};
    this._colours = colours;
    this._render();
  }
  set hass(hass) {
    const entity = hass.states[this._config?.entity];
    if (entity === this._entity && this._hass) { this._hass = hass; return; }
    this._hass = hass;
    this._entity = entity;
    this._render();
  }
  static getConfigForm() {
    const colour = name => ({name, selector:{text:{}}});
    return {
      schema:[
        {name:'entity', required:true, selector:{entity:{domain:'sensor'}}},
        {name:'title', selector:{text:{}}},
        {name:'', type:'grid', schema:[{name:'rows', selector:{number:{min:1, max:10, mode:'box'}}}, {name:'icon', selector:{icon:{}}}]},
        {name:'', type:'grid', schema:['show_summary','show_countdown','show_details','show_platform','show_duration'].map(name => ({name, selector:{boolean:{}}}))},
        {name:'header', selector:{select:{mode:'dropdown', options:[{value:'tint', label:'Tinted'}, {value:'solid', label:'Solid'}, {value:'plain', label:'Plain'}]}}},
        {name:'tap_action', selector:{ui_action:{}}},
        {name:'colors', type:'expandable', title:'Colour overrides', schema:Object.keys(COLOUR_KEYS).map(colour)},
      ],
      computeLabel: schema => FORM_LABELS[schema.name],
      computeHelper: schema => schema.name in COLOUR_KEYS ? 'Theme colour name (cyan), --variable or CSS colour. Blank uses the theme.' : undefined,
    };
  }
  getCardSize() { return Math.ceil((96 + 56 * (this._config?.rows ?? 3)) / 50); }
  getGridOptions() { return {columns:12, min_columns:6, rows:'auto'}; }
  static getStubConfig(hass) {
    const entity = Object.keys(hass?.states ?? {}).find(id => id.startsWith('sensor.') && Array.isArray(hass.states[id].attributes?.next_trains));
    return {entity: entity ?? 'sensor.your_rtt_departures', rows:3};
  }
  _summary(trains, statuses) {
    const parts = [];
    const index = statuses.findIndex(s => !s.cancelled);
    const train = trains[index];
    if (train && this._config.show_countdown) {
      const now = this._config.demo ? wallMinutes(DEMO_NOW) : londonNow();
      const mins = wallMinutes(train.estimated) - now;
      if (Number.isFinite(mins)) parts.push(mins <= 0 ? 'Next train due now' : `Next train in ${mins} min`);
      if (train.platform != null && train.platform !== '') parts.push(`Plat ${train.platform}`);
    }
    const durations = trains.map(t => number(t.journey_time_mins)).filter(n => n > 0);
    if (durations.length) parts.push(`~${Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)} min journey`);
    return parts.join(' · ');
  }
  _render() {
    if (!this._config) return;
    const entity = this._hass?.states[this._config.entity];
    const attrs = entity?.attributes ?? {};
    const state = String(entity?.state ?? '').toLowerCase();
    let message = !this._hass ? 'Connecting to Home Assistant…' : !entity ? 'Train entity not found' : ['unavailable','unknown'].includes(state) ? 'Train data unavailable' : ['token error','credentials invalid','rate limited'].includes(state) ? 'Train data unavailable' : '';
    const source = this._config.demo ? DEMO_DEPARTURES[this._config.demo] : attrs.next_trains;
    if (this._config.demo) message = '';
    if (!message && !Array.isArray(source)) message = 'Departure data unavailable';
    const trains = message ? [] : source.filter(t => t && typeof t === 'object').slice(0,this._config.rows);
    if (!message && !trains.length) message = 'No departures in the search window';
    const statuses = trains.map(trainStatus);
    const cancelled = statuses.filter(s => s.cancelled).length;
    const delayed = statuses.filter(s => s.tone === 'warning').length;
    const unknown = statuses.filter(s => s.tone === 'unknown').length;
    const headerTone = message ? 'neutral' : cancelled ? 'danger' : delayed ? 'warning' : unknown ? 'neutral' : 'accent';
    const nextIndex = statuses.findIndex(s => !s.cancelled);
    const title = this._config.title ?? (attrs.journey_start && attrs.journey_end ? `${attrs.journey_start} → ${attrs.journey_end}` : 'Departures');
    const summary = !message && this._config.show_summary ? this._summary(trains, statuses) : '';
    for (const name of Object.values(COLOUR_KEYS)) this.style.removeProperty(name);
    for (const [name, value] of Object.entries(this._colours)) if (value) this.style.setProperty(name, value);
    this.shadowRoot.innerHTML = `<style>${RTTDeparturesCard.styles}</style>
      <ha-card class="header-${escapeHTML(this._config.header)}${this._config.tap_action?.action && this._config.tap_action.action !== 'none' && !this._config.demo ? ' actionable' : ''}">
        <header class="tone-${headerTone}"><span class="icon"><ha-icon icon="${escapeHTML(this._config.icon)}"></ha-icon></span><div class="heading"><h2>${escapeHTML(title)}</h2>${summary ? `<p>${escapeHTML(summary)}</p>` : ''}</div>${this._config.demo ? '<span class="demo-label">TEST DATA</span>' : ''}</header>
        ${message ? `<div class="empty" role="status">${escapeHTML(message)}</div>` : `<div class="columns ${this._config.show_details ? 'with-details' : ''}" aria-hidden="true"><span>Departs</span><span>Expected</span>${this._config.show_details ? '<span>Arrival</span>' : ''}<span class="status-heading">Status</span></div><ol aria-label="Upcoming departures">${trains.map((train,index) => this._row(train,statuses[index],index === nextIndex)).join('')}</ol>`}
      </ha-card>`;
  }
  _row(train,status,next) {
    const scheduled = clock(train.scheduled), estimated = clock(train.estimated);
    const departure = number(train.delay), arrival = number(train.arrival_delay);
    const platform = train.platform == null || train.platform === '' ? 'Plat —' : `Plat ${train.platform}`;
    const expectedNote = status.cancelled ? '' : departure > 0 ? `+${departure}` : departure < 0 ? `−${Math.abs(departure)}` : '';
    const arrivalClock = status.cancelled ? '—' : clock(train.estimate_arrival);
    const arrivalNote = !status.cancelled && arrival > 0 ? `+${arrival}` : '';
    const duration = number(train.journey_time_mins);
    const durationNote = this._config.show_duration && !status.cancelled && duration > 0 ? `${duration} min${number(train.stops) ? ` · ${train.stops} stops` : ''}` : '';
    const label = `${next ? 'Next service. ' : ''}Departs ${scheduled}. ${status.label}. Expected ${status.cancelled ? 'cancelled' : estimated}.${this._config.show_platform ? ` ${platform}.` : ''}${this._config.show_details ? ` Arrives ${arrivalClock}. ${arrivalNote}` : ''}`;
    return `<li class="${status.tone}${next ? ' next' : ''} ${this._config.show_details ? 'with-details' : ''}" aria-label="${escapeHTML(label)}">
      <div class="service"><div class="time">${scheduled}</div>${this._config.show_platform ? `<div class="note">${escapeHTML(platform)}</div>` : ''}</div>
      <div class="expected"><div class="time">${status.cancelled ? '—' : estimated}${expectedNote ? ` <small class="delay ${departure < 0 ? 'early' : ''}">${escapeHTML(expectedNote)}</small>` : ''}</div></div>
      ${this._config.show_details ? `<div class="arrival"><div class="time">${arrivalClock}${arrivalNote ? ` <small class="delay">${escapeHTML(arrivalNote)}</small>` : ''}</div>${durationNote ? `<div class="note">${escapeHTML(durationNote)}</div>` : ''}</div>` : ''}
      <div class="status"><span class="badge">${escapeHTML(status.label)}</span></div>
    </li>`;
  }

  /* Tone text is mixed slightly towards the theme's text colour so amber and green stay legible on light themes.
     Every colour resolves: per-card override (colors:) → standard HA theme variable → HA default.
     No theme-specific variables, so any theme that sets the standard ones restyles the card. */
  static styles = `
    :host {
      display:block; container-type:inline-size;
      --_accent:var(--rtt-accent,var(--primary-color,#009ac7));
      --_success:var(--rtt-success,var(--success-color,#43a047));
      --_warning:var(--rtt-warning,var(--warning-color,#ffa600));
      --_danger:var(--rtt-danger,var(--error-color,#db4437));
      --_neutral:var(--rtt-neutral,var(--secondary-text-color,#727272));
      --_text:var(--rtt-text,var(--primary-text-color,#212121));
      --_muted:var(--rtt-muted,var(--secondary-text-color,#727272));
      --_divider:var(--rtt-divider,var(--divider-color,rgba(0,0,0,.12)));
      --_surface:var(--ha-card-background,var(--card-background-color,#fff));
      color:var(--_text);
    }
    * { box-sizing:border-box; }
    /* Background, border, radius and shadow are left to ha-card, so the theme's card styling applies. */
    ha-card { overflow:hidden; padding:0 20px 12px; }
    header { --tone:var(--_accent); display:flex; align-items:center; gap:12px; min-height:72px; margin:0 -20px 10px; padding:12px 20px; }
    header.tone-warning { --tone:var(--_warning); } header.tone-danger { --tone:var(--_danger); } header.tone-neutral { --tone:var(--_neutral); }
    .header-tint header { background:color-mix(in srgb,var(--tone) 16%,var(--_surface)); border-bottom:1px solid color-mix(in srgb,var(--tone) 35%,transparent); }
    .header-tint .icon { color:var(--tone); background:color-mix(in srgb,var(--tone) 22%,var(--_surface)); }
    .header-solid header { background:var(--tone); color:var(--rtt-on-tone,var(--text-primary-color,#fff)); }
    .header-solid .icon { color:inherit; background:color-mix(in srgb,currentColor 16%,transparent); }
    .header-solid p { color:inherit; opacity:.8; }
    .header-plain header { border-bottom:1px solid var(--_divider); }
    .header-plain .icon { color:var(--tone); background:color-mix(in srgb,var(--tone) 16%,transparent); }
    .icon { display:grid; place-items:center; flex:0 0 44px; width:44px; height:44px; border-radius:50%; }
    ha-icon { --mdc-icon-size:20px; }
    .heading { flex:1; min-width:0; }
    h2 { margin:0; font-size:16px; font-weight:600; line-height:20px; text-wrap:balance; }
    p { margin:2px 0 0; color:var(--_muted); font-size:13px; font-weight:500; line-height:18px; }
    ha-card.actionable { cursor:pointer; }
    ol { list-style:none; margin:0; padding:0; }
    .columns, li { display:grid; grid-template-columns:minmax(52px,.9fr) minmax(82px,1.3fr) minmax(100px,1fr); column-gap:12px; align-items:baseline; }
    .with-details { grid-template-columns:minmax(52px,.9fr) minmax(82px,1.3fr) minmax(82px,1.3fr) minmax(100px,1fr); }
    .columns { padding-bottom:6px; color:var(--_muted); font-size:11px; font-weight:600; line-height:20px; letter-spacing:.04em; text-transform:uppercase; }
    li { min-height:48px; padding:9px 0; border-top:1px solid var(--_divider); }
    .time { display:flex; align-items:baseline; gap:4px; font-variant-numeric:tabular-nums; font-size:20px; font-weight:600; line-height:24px; letter-spacing:-.3px; white-space:nowrap; }
    .expected .time, .arrival .time, .status .badge { font-size:16px; font-weight:500; }
    .note { margin-top:1px; color:var(--_muted); font-size:11px; font-weight:500; line-height:16px; font-variant-numeric:tabular-nums; }
    .badge { display:inline-flex; align-items:center; gap:6px; max-width:100%; line-height:24px; color:color-mix(in srgb,var(--tone,var(--_muted)) 80%,var(--_text)); }
    li.success { --tone:var(--_success); } li.warning { --tone:var(--_warning); } li.danger { --tone:var(--_danger); }
    .danger .service .time { text-decoration:line-through; color:var(--_muted); }
    .delay { padding:0 5px; border-radius:6px; color:color-mix(in srgb,var(--_warning) 70%,var(--_text)); background:color-mix(in srgb,var(--_warning) 16%,transparent); font-size:11px; font-weight:600; line-height:16px; letter-spacing:0; }
    .delay.early { color:color-mix(in srgb,var(--_success) 70%,var(--_text)); background:color-mix(in srgb,var(--_success) 16%,transparent); }
    .status,.status-heading { text-align:left; }
    .demo-label { font-size:9px; font-weight:600; letter-spacing:.04em; white-space:nowrap; opacity:.75; }
    .empty { padding:16px 0 8px; color:var(--_muted); font-size:13px; line-height:20px; }
    @container (max-width:400px) { ha-card {padding:0 16px 8px;} header {margin-inline:-16px;padding-inline:16px;} .columns,li {column-gap:6px;} .with-details {grid-template-columns:minmax(46px,.8fr) minmax(67px,1.2fr) minmax(67px,1.2fr) minmax(89px,1.2fr);} .time {font-size:18px;} .expected .time,.arrival .time {font-size:14px;} .status .badge {font-size:14px;} .columns {font-size:10px;letter-spacing:.02em;} }
    @container (max-width:300px) { .with-details {grid-template-columns:1fr 1.4fr 1fr;} .arrival,.columns.with-details > :nth-child(3) {display:none;} }
  `;
}
if (!customElements.get('rtt-departures-card')) customElements.define('rtt-departures-card',RTTDeparturesCard);
window.customCards = window.customCards || [];
if (!window.customCards.some(c => c.type === 'rtt-departures-card')) window.customCards.push({type:'rtt-departures-card',name:'RTT Departures',description:'A theme-aware RealTimeTrains departure board',preview:true});
