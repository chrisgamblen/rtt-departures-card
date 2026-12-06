/* RTT Departures Card v0.5.0 — standalone, no dependencies. */
const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// RTT currently emits London wall-clock strings. Do not feed these to Date.parse:
// browsers and client time zones disagree on DD-MM-YYYY values.
function clock(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(String(value ?? ''));
  return match && +match[4] < 24 && +match[5] < 60 ? `${match[4]}:${match[5]}` : '—';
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

// Local preview fixtures never write Home Assistant state or call RTT.
const DEMO_DEPARTURES = {
  delays: [
    {scheduled:'16-11-2026 11:39', estimated:'16-11-2026 11:42', estimate_arrival:'16-11-2026 12:41', delay:3, arrival_delay:1, status:'Delayed', platform:1},
    {scheduled:'16-11-2026 12:17', estimated:'16-11-2026 12:29', estimate_arrival:'16-11-2026 13:20', delay:12, arrival_delay:9, status:'Delayed', platform:1},
    {scheduled:'16-11-2026 12:39', estimated:'16-11-2026 12:39', estimate_arrival:'16-11-2026 13:41', delay:0, arrival_delay:0, status:'OK', platform:1},
  ],
  cancellations: [
    {scheduled:'16-11-2026 11:39', estimated:'16-11-2026 11:39', delay:0, status:'Cancelled', is_origin_cancelled:true, platform:1},
    {scheduled:'16-11-2026 12:17', estimated:'16-11-2026 12:22', estimate_arrival:'16-11-2026 13:14', delay:5, arrival_delay:3, status:'Delayed', platform:1},
    {scheduled:'16-11-2026 12:39', estimated:'16-11-2026 12:39', estimate_arrival:'16-11-2026 13:41', delay:0, arrival_delay:0, status:'OK', platform:1},
  ],
};
class RTTDeparturesCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode:'open'});
    this.shadowRoot.addEventListener('click', event => {
      if (event.target.closest('button')) this.dispatchEvent(new CustomEvent('hass-more-info', {detail:{entityId:this._config.entity}, bubbles:true, composed:true}));
    });
  }
  setConfig(config) {
    if (!config.entity || !config.entity.startsWith('sensor.')) throw new Error('Choose a RealTimeTrains sensor entity.');
    if (config.demo !== undefined && !Object.hasOwn(DEMO_DEPARTURES, config.demo)) throw new Error('demo must be delays or cancellations.');
    const rows = config.rows ?? 3;
    if (!Number.isInteger(rows) || rows < 1 || rows > 10) throw new Error('rows must be an integer from 1 to 10.');
    this._config = {title:'Audley End → Liverpool Street', show_details:true, show_platform:true, ...config, rows};
    this._render();
  }
  set hass(hass) {
    const entity = hass.states[this._config?.entity];
    if (entity === this._entity && this._hass) { this._hass = hass; return; }
    this._hass = hass;
    this._entity = entity;
    this._render();
  }
  getCardSize() { return Math.ceil((96 + 56 * (this._config?.rows ?? 3)) / 50); }
  getGridOptions() { return {columns:12, min_columns:6, rows:'auto'}; }
  static getStubConfig() { return {entity:'sensor.next_train_from_aud_to_lst', rows:3}; }
  _render() {
    if (!this._config) return;
    const entity = this._hass?.states[this._config.entity];
    const state = String(entity?.state ?? '').toLowerCase();
    let message = !this._hass ? 'Connecting to Home Assistant…' : !entity ? 'Train entity not found' : ['unavailable','unknown'].includes(state) ? 'Train data unavailable' : ['token error','credentials invalid','rate limited'].includes(state) ? 'Train data unavailable' : '';
    const source = this._config.demo ? DEMO_DEPARTURES[this._config.demo] : entity?.attributes?.next_trains;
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
    this.shadowRoot.innerHTML = `<style>${RTTDeparturesCard.styles}</style>
      <ha-card>
        <header class="header-${headerTone}"><span class="icon"><ha-icon icon="mdi:train"></ha-icon></span><div class="heading"><h2>${escapeHTML(this._config.title)}</h2></div>${this._config.demo ? '<span class="demo-label">TEST DATA</span>' : '<button aria-label="Open train entity details" title="Train entity details"><ha-icon icon="mdi:dots-horizontal"></ha-icon></button>'}</header>
        ${message ? `<div class="empty" role="status">${escapeHTML(message)}</div>` : `<div class="columns ${this._config.show_details ? 'with-details' : ''}" aria-hidden="true"><span>Departs</span><span>Expected</span>${this._config.show_details ? '<span>Arrival</span>' : ''}<span class="status-heading">Status</span></div><ol aria-label="Upcoming departures">${trains.map((train,index) => this._row(train,statuses[index],index === nextIndex)).join('')}</ol>`}
      </ha-card>`;
  }
  _row(train,status,next) {
    const scheduled = clock(train.scheduled), estimated = clock(train.estimated);
    const departure = number(train.delay), arrival = number(train.arrival_delay);
    const platform = train.platform == null || train.platform === '' ? 'Plat —' : `Plat ${train.platform}`;
    const expectedNote = status.cancelled ? '' : departure > 0 ? `(+${departure})` : departure < 0 ? `(−${Math.abs(departure)})` : '';
    const arrivalClock = status.cancelled ? '—' : clock(train.estimate_arrival);
    const arrivalNote = !status.cancelled && arrival > 0 ? `(+${arrival})` : '';
    const label = `${next ? 'Next service. ' : ''}Departs ${scheduled}. ${status.label}. Expected ${status.cancelled ? 'cancelled' : estimated}.${this._config.show_platform ? ` ${platform}.` : ''}${this._config.show_details ? ` Arrives ${arrivalClock}. ${arrivalNote}` : ''}`;
    return `<li class="${status.tone}${next ? ' next' : ''} ${this._config.show_details ? 'with-details' : ''}" aria-label="${escapeHTML(label)}">
      <div class="service"><div class="time">${scheduled}</div>${this._config.show_platform ? `<div class="note">${escapeHTML(platform)}</div>` : ''}</div>
      <div class="expected"><div class="time">${status.cancelled ? '—' : estimated}${expectedNote ? ` <small class="delay ${departure < 0 ? 'early' : ''}">${escapeHTML(expectedNote)}</small>` : ''}</div></div>
      ${this._config.show_details ? `<div class="arrival"><div class="time">${arrivalClock}${arrivalNote ? ` <small class="delay">${escapeHTML(arrivalNote)}</small>` : ''}</div></div>` : ''}
      <div class="status"><span class="badge">${escapeHTML(status.label)}</span></div>
    </li>`;
  }

  static styles = `
    :host { display:block; container-type:inline-size; color:var(--fluvy-text,var(--primary-text-color,#33270b)); font-family:var(--fluvy-font-sans,var(--ha-font-family-body,system-ui,sans-serif)); }
    * { box-sizing:border-box; }
    ha-card { display:block; padding:0 20px 12px; overflow:hidden; background:var(--fluvy-card,var(--ha-card-background,var(--card-background-color,#fff))); border:0; border-radius:var(--fluvy-radius-card,var(--ha-card-border-radius,20px)); box-shadow:inset 0 0 0 1px var(--fluvy-edge,var(--fluvy-border,var(--ha-card-border-color,#e4ddcf))); }
    header { display:flex; align-items:center; gap:12px; min-height:76px; margin:0 -20px 12px; padding:12px 20px; background:var(--header-fill,transparent); color:var(--header-on,var(--fluvy-text,var(--primary-text-color))); box-shadow:inset 0 0 0 1px var(--header-border,transparent); }
    .icon { display:grid; place-items:center; flex:0 0 44px; width:44px; height:44px; border-radius:50%; color:var(--header-ink,var(--fluvy-accent,var(--primary-color,#856529))); background:var(--fluvy-card,var(--ha-card-background,var(--card-background-color,#fff))); }
    ha-icon { --mdc-icon-size:20px; }
    .heading { flex:1; min-width:0; }
    h2 { margin:0; font-size:16px; font-weight:600; line-height:20px; text-wrap:balance; }
    p { margin:2px 0 0; color:var(--fluvy-text-secondary,var(--secondary-text-color,#716345)); font-size:13px; font-weight:500; line-height:20px; }
    button { display:grid; place-items:center; flex:0 0 32px; width:32px; height:44px; padding:0; border:0; border-radius:var(--fluvy-radius-control,12px); color:inherit; background:transparent; cursor:pointer; }
    button:hover { background:color-mix(in srgb,currentColor 8%,transparent); }
    button:focus-visible { outline:2px solid var(--primary-color); outline-offset:2px; }
    ol { list-style:none; margin:0; padding:0; }
    .columns, li { display:grid; grid-template-columns:minmax(52px,.9fr) minmax(82px,1.3fr) minmax(100px,1fr); column-gap:12px; align-items:baseline; }
    .with-details { grid-template-columns:minmax(52px,.9fr) minmax(82px,1.3fr) minmax(82px,1.3fr) minmax(100px,1fr); }
    .columns { padding-bottom:6px; color:var(--fluvy-text-secondary,var(--secondary-text-color,#716345)); font-size:11px; font-weight:600; line-height:20px; letter-spacing:.04em; text-transform:uppercase; }
    li { min-height:48px; padding:9px 0; border-top:1px solid var(--fluvy-border,var(--ha-card-border-color,#e4ddcf)); }
    .time { font-variant-numeric:tabular-nums; font-size:20px; font-weight:600; line-height:24px; letter-spacing:-.3px; white-space:nowrap; }
    .expected .time, .arrival .time, .status .badge { font-size:16px; font-weight:500; }
    .note { margin-top:1px; color:var(--fluvy-text-secondary,var(--secondary-text-color,#716345)); font-size:11px; font-weight:500; line-height:16px; font-variant-numeric:tabular-nums; }
    .badge { display:inline-flex; align-items:center; gap:5px; max-width:100%; font-size:20px; font-weight:600; line-height:24px; letter-spacing:-.3px; color:var(--tone,var(--fluvy-text-secondary,var(--secondary-text-color))); }
    .success { --tone:var(--fluvy-success,var(--success-color,#245a1e)); } .warning { --tone:var(--fluvy-warning,var(--warning-color,#703d00)); } .danger { --tone:var(--fluvy-danger,var(--error-color,#7c2f2c)); }
    .danger .service .time { text-decoration:line-through; color:var(--fluvy-text-secondary,var(--secondary-text-color)); }
    .delay { color:var(--fluvy-danger,var(--error-color,#c33)); font-size:11px; font-weight:500; letter-spacing:0; }
    .delay.early {color:inherit;opacity:.75;}
    .status,.status-heading {text-align:left;}
    .time {display:flex;align-items:baseline;gap:3px;}
    .demo-label {font-size:9px;font-weight:600;letter-spacing:.04em;white-space:nowrap;color:inherit;opacity:.75;}

    /* Each Fluvy filled surface has a matching foreground and border.
       The plain tone ink is for icons on the card surface, not text on a fill. */
    .header-accent {--header-ink:var(--fluvy-accent,var(--primary-color,#7296ff));--header-fill:var(--fluvy-accent-fill,var(--primary-color,#7296ff));--header-on:var(--fluvy-accent-on-fill,var(--text-primary-color,#fff));--header-border:var(--fluvy-accent-fill-border,transparent);}
    .header-warning {--header-ink:var(--fluvy-warning,var(--warning-color,#d9a441));--header-fill:var(--fluvy-warning-fill,var(--warning-color,#d9a441));--header-on:var(--fluvy-warning-on-fill,#201300);--header-border:var(--fluvy-warning-fill-border,transparent);}
    .header-danger {--header-ink:var(--fluvy-danger,var(--error-color,#d56a64));--header-fill:var(--fluvy-danger-fill,var(--error-color,#d56a64));--header-on:var(--fluvy-danger-on-fill,#240c0a);--header-border:var(--fluvy-danger-fill-border,transparent);}
    .header-neutral {--header-ink:var(--fluvy-text-secondary,var(--secondary-text-color));--header-fill:var(--fluvy-inset,var(--fluvy-card,var(--ha-card-background)));--header-on:var(--fluvy-text,var(--primary-text-color));--header-border:var(--fluvy-border,var(--ha-card-border-color));}
    .empty { padding:16px 0 8px; color:var(--fluvy-text-secondary,var(--secondary-text-color)); font-size:13px; line-height:20px; }
    @container (max-width:400px) { ha-card {padding:0 16px 8px;} header {margin-inline:-16px;padding-inline:16px;} .columns,li {column-gap:6px;} .with-details {grid-template-columns:minmax(46px,.8fr) minmax(67px,1.2fr) minmax(67px,1.2fr) minmax(89px,1.2fr);} .time {font-size:18px;} .expected .time,.arrival .time {font-size:14px;} .delay {font-size:10px;} .status .badge {font-size:14px;} .columns {font-size:10px;letter-spacing:.02em;} }
    @container (max-width:300px) { .with-details {grid-template-columns:1fr 1.4fr 1fr;} .arrival,.columns.with-details > :nth-child(3) {display:none;} }

  `;

}
if (!customElements.get('rtt-departures-card')) customElements.define('rtt-departures-card',RTTDeparturesCard);
window.customCards = window.customCards || [];
if (!window.customCards.some(c => c.type === 'rtt-departures-card')) window.customCards.push({type:'rtt-departures-card',name:'RTT Departures',description:'A Fluvy-themed RealTimeTrains departure board',preview:true});
