import {createHash} from 'node:crypto';
import {RISK_LEVELS} from './policy.mjs';
export const ROLE_HELP = {
  planning: 'researches the repository, discusses designs and writes the plan; no implementation',
  coder: 'implements approved tasks and adds/runs tests; needs reliable coding and tool use',
  spec: 'legacy route retained for configuration compatibility; unused by the coordinator',
  quality: 'combined specification compliance, correctness, edge cases, maintainability and tests in a fresh read-only review',
  security: 'checks security risks, trust boundaries and sensitive changes in a fresh read-only review',
};
const tokens=n=>typeof n==='number' && Number.isFinite(n) && n>0 ? `${Math.round(n/1000)}k` : '?';
const clean=s=>String(s).replace(/[\x00-\x1f\x7f-\x9f]/g,'');
export function modelLabel(model) {
  const id=clean(`${model.provider}/${model.id}`);
  const reasoning=typeof model.reasoning==='boolean'?(model.reasoning?'reasoning':'no reasoning'):'reasoning ?';
  const input=Array.isArray(model.input)?model.input.map(clean).join('+'):'input ?';
  const cost=model.cost;
  // Registry prices are estimates, not subscription/quota billing. Zero often means unpriced.
  const priced=Number.isFinite(cost?.input) && cost.input>0 && Number.isFinite(cost?.output) && cost.output>0;
  const price=priced?`catalog $${cost.input}/$${cost.output} in/out per 1M`:'price unknown/unpriced';
  return `${id} · ctx ${tokens(model.contextWindow)} / out ${tokens(model.maxTokens)} · ${reasoning} · ${input} · ${price}`;
}

export function commandTimeout(config) {
  const value=config.timeouts?.commandMs;
  if(value===undefined)return 120000;
  if(!Number.isSafeInteger(value) || value<1000 || value>3600000)throw new Error(`delivery.json timeouts.commandMs must be an integer of milliseconds between 1000 and 3600000; got ${JSON.stringify(value)}.`);
  return value;
}

// Only report ignored field names: their stored values are neither effective nor needed.
export function configurationReport(config) {
  const roles=['planning','coder','quality','security'];
  const inactiveSettings=[];
  const ignored=path=>inactiveSettings.push({path,reason:'Retained in configuration; not used by the coordinator.'});
  for(const role of Object.keys(config.routes || {}))if(!roles.includes(role))ignored(`routes.${role}`);
  for(const key of Object.keys(config))if(!['version','routes','approval','commit','timeouts','profiles','limitFallback'].includes(key))ignored(key);
  for(const key of Object.keys(config.timeouts || {}))if(key!=='commandMs')ignored(`timeouts.${key}`);
  return {
    active:{
      routes:Object.fromEntries(roles.filter(role=>config.routes?.[role]!==undefined).map(role=>[role,config.routes[role]])),
      profiles:profileNames(config),
      activeProfile:activeProfile(config),
      coderTiers:(()=>{const name=activeProfile(config);return name?profileTiers(config,name):null;})(),
      limitFallback:limitFallbackNames(config).length?limitFallbackNames(config):null,
      approval:config.approval==='manual'?'manual':'autonomous',
      commit:config.commit!==false,
      timeouts:{commandMs:commandTimeout(config)},
    },
    inactiveSettings,
  };
}

// Profiles: named, explicit sets of exact provider/model routes the user switches between.
// Switching only rewrites `routes`; no fallback, escalation or automatic selection.
const PROFILE_NAME=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,39}$/;
const PROFILE_ROLES=['planning','coder','quality','security'];
export function profileNames(config) {
  const profiles=config.profiles;
  return profiles && typeof profiles==='object' && !Array.isArray(profiles) ? Object.keys(profiles).filter(name=>PROFILE_NAME.test(name) && PROFILE_ROLES.every(role=>validRole(role,profiles[name]?.[role]))) : [];
}
// Words the /delivery profile command interprets itself; new profiles cannot take them.
export const RESERVED_PROFILE_NAMES=['assisted','manual','keep','list','save','delete','suggest','forget','fallback'];
export function checkProfileName(name) {
  if(typeof name!=='string' || !PROFILE_NAME.test(name) || name==='__proto__')throw new Error('Profile name must be 1-40 characters: letters, digits, dot, underscore or dash.');
  if(RESERVED_PROFILE_NAMES.includes(name))throw new Error(`Profile name "${name}" is reserved for /delivery profile subcommands (${RESERVED_PROFILE_NAMES.join(', ')}).`);
  return name;
}
// Provider profiles: planning, quality and security are one exact model; coder is one model or
// {low, medium, high} tiers chosen per run by the plan's effective risk.
const isPlain=value=>Boolean(value) && typeof value==='object' && !Array.isArray(value);
const isTierMap=value=>isPlain(value) && Object.keys(value).length===RISK_LEVELS.length && RISK_LEVELS.every(level=>typeof value[level]==='string' && value[level]);
const validRole=(role,value)=>(typeof value==='string' && Boolean(value)) || (role==='coder' && isTierMap(value));
export function saveProfile(config,name,routes) {
  checkProfileName(name);
  const saved={};
  for(const role of PROFILE_ROLES){
    if(!validRole(role,routes?.[role]))throw new Error(`Cannot save profile: route "${role}" is not configured.`);
    saved[role]=typeof routes[role]==='string'?routes[role]:{...routes[role]};
  }
  return {...config,profiles:{...(config.profiles||{}),[name]:saved}};
}
export function deleteProfile(config,name) {
  if(!profileNames(config).includes(name))throw new Error(`Unknown profile "${name}".`);
  const {[name]:_removed,...rest}=config.profiles;
  return {...config,profiles:rest};
}
export function profileRoutes(config,name) {
  if(!profileNames(config).includes(name))throw new Error(`Unknown profile "${name}". Known: ${profileNames(config).join(', ')||'none'}.`);
  const profile=config.profiles[name];
  return Object.fromEntries(PROFILE_ROLES.map(role=>{
    if(!validRole(role,profile?.[role]))throw new Error(`Profile "${name}" lacks route "${role}".`);
    return [role,typeof profile[role]==='string'?profile[role]:profile[role].high];
  }));
}
// Coder tiers of a profile, or null for a single coder model. Active routes hold the high tier.
export function profileTiers(config,name) {
  if(!profileNames(config).includes(name))return null;
  const coder=config.profiles[name].coder;
  return typeof coder==='string'?null:{...coder};
}
// Every exact model a profile can use (all coder tiers included), for catalog checks and consent.
export function profileModelIds(profile) {
  return [...new Set(PROFILE_ROLES.flatMap(role=>typeof profile?.[role]==='string'?[profile[role]]:isTierMap(profile?.[role])?RISK_LEVELS.map(level=>profile[role][level]):[]))];
}
// Name of the profile whose routes equal the current routes, if any.
export function activeProfile(config) {
  // A tiered profile wins over a flat one with the same routes (its high tier equals them).
  const matches=profileNames(config).filter(name=>profileMatchesRoutes(config,name));
  return matches.find(name=>typeof config.profiles[name].coder!=='string')||matches[0]||null;
}

export function profileMatchesRoutes(config,name) {
  if(!profileNames(config).includes(name))return false;
  const routes=profileRoutes(config,name);
  return PROFILE_ROLES.every(role=>routes[role]===config.routes?.[role]);
}
export const routeProviders=routes=>[...new Set(Object.values(routes||{}).filter(route=>typeof route==='string').map(route=>route.split('/')[0]))];

// Guided setup: roles whose route is missing or not in the session catalog.
export function routeGap(routes,availableIds) {
  return PROFILE_ROLES.filter(role=>typeof routes?.[role]!=='string' || !availableIds.includes(routes[role]));
}
// Model-visible request for an assistant route proposal. Catalog facts only; the user confirms natively.
export const ROUTE_REQUEST_CATALOG_LIMIT=12000;
export function routeRequestText({routes={},roles,labels,offered=0}) {
  let catalog='',shown=0;
  for(const label of labels){if(catalog.length+label.length+1>ROUTE_REQUEST_CATALOG_LIMIT)break;catalog+=`${label}\n`;shown++;}
  const current=PROFILE_ROLES.map(role=>`${role}=${typeof routes[role]==='string'?clean(routes[role]):'(none)'}`).join(' ');
  return [
    `Delivery route request from /delivery setup. Propose exact routes for: ${roles.join(', ')}.`,
    `Current routes: ${current}. Fully available profile templates: ${offered}.`,
    'Roles:',...roles.map(role=>`- ${role}: ${ROLE_HELP[role]}`),
    `Session catalog (${shown} of ${labels.length} models${shown<labels.length?'; call delivery_configure without arguments for the full list':''}):`,catalog.trimEnd(),
    'Rules: pick one exact provider/model ID from this catalog per requested role. Justify each choice briefly using only the catalog facts shown (context/output limits, input support, reasoning setting, catalog price or unknown); never infer quality, speed or price from a name, and say the choice is a suggestion, not a measurement. Name the providers that would receive task context (remote providers, including Ollama Cloud). Then call delivery_configure with {"routes":{...}} for the requested roles; the user confirms or declines in a native dialog. Do not retry with other models after a decline unless the user asks.',
  ].join('\n');
}

// Limit fallback: an ordered list of profiles a run may continue on when a worker fails on a
// provider usage limit. The user confirms the list in the native consent dialog; the digest of
// each profile's content at that moment is the recorded consent, so a profile edited later is
// skipped until the list is confirmed again. Nothing here selects a model on its own.
export const profileDigest=profile=>createHash('sha256').update(JSON.stringify(PROFILE_ROLES.map(role=>[role,typeof profile?.[role]==='string'?profile[role]:RISK_LEVELS.map(level=>profile?.[role]?.[level]??null)]))).digest('hex');
export function limitFallbackNames(config) {
  const list=config?.limitFallback?.profiles;
  return Array.isArray(list)?list.filter(name=>typeof name==='string' && PROFILE_NAME.test(name)):[];
}
// names: a non-empty array of existing profile names in fallback order, or null to clear the list.
export function saveLimitFallback(config,names) {
  if(names===null){const {limitFallback:_removed,...rest}=config;return rest;}
  if(!Array.isArray(names) || !names.length)throw new Error('Limit fallback needs at least one profile: /delivery profile fallback <name> [<name> ...], or /delivery profile fallback off.');
  const known=profileNames(config);
  for(const name of names)if(!known.includes(name))throw new Error(`Unknown profile "${name}". Known: ${known.join(', ')||'none'}.`);
  if(new Set(names).size!==names.length)throw new Error('Limit fallback profile listed more than once.');
  return {...config,limitFallback:{profiles:[...names],consent:Object.fromEntries(names.map(name=>[name,profileDigest(config.profiles[name])]))}};
}
// Every listed profile in order, each usable or skipped with the reason shown to the user.
export function limitFallbackCandidates(config,catalog) {
  const consent=isPlain(config?.limitFallback?.consent)?config.limitFallback.consent:{},known=profileNames(config);
  return limitFallbackNames(config).map(name=>{
    const skip=reason=>({name,usable:false,reason});
    if(!known.includes(name))return skip('profile no longer exists');
    if(consent[name]!==profileDigest(config.profiles[name]))return skip('edited after consent; confirm the list again with /delivery profile fallback');
    const missing=profileModelIds(config.profiles[name]).filter(model=>!catalog.includes(model));
    return missing.length?skip(`model not in catalog: ${missing.join(', ')}`):{name,usable:true};
  });
}
