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
  for(const key of Object.keys(config))if(!['version','routes','approval','commit','timeouts','profiles','profileSelection','profileConsents'].includes(key))ignored(key);
  const selection=config.profileSelection;
  if(selection && typeof selection==='object' && !Array.isArray(selection)){
    for(const key of Object.keys(selection))if(!['mode','riskProfiles'].includes(key))ignored(`profileSelection.${key}`);
    if(selection.riskProfiles && typeof selection.riskProfiles==='object' && !Array.isArray(selection.riskProfiles))for(const key of Object.keys(selection.riskProfiles))if(!RISK_LEVELS.includes(key))ignored(`profileSelection.riskProfiles.${key}`);
  }
  for(const key of Object.keys(config.timeouts || {}))if(key!=='commandMs')ignored(`timeouts.${key}`);
  return {
    active:{
      routes:Object.fromEntries(roles.filter(role=>config.routes?.[role]!==undefined).map(role=>[role,config.routes[role]])),
      profiles:profileNames(config),
      activeProfile:activeProfile(config),
      rememberedProfiles:rememberedProfiles(config),
      approval:config.approval==='manual'?'manual':'autonomous',
      commit:config.commit!==false,
      timeouts:{commandMs:commandTimeout(config)},
      ...(config.profileSelection!==undefined?{profileSelection:selectionReport(config)}:{}),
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
  return profiles && typeof profiles==='object' && !Array.isArray(profiles) ? Object.keys(profiles).filter(name=>PROFILE_NAME.test(name) && PROFILE_ROLES.every(role=>typeof profiles[name]?.[role]==='string' && profiles[name][role])) : [];
}
// Words the /delivery profile command interprets itself; new profiles cannot take them.
export const RESERVED_PROFILE_NAMES=['assisted','manual','keep','list','save','delete','suggest','forget'];
export function checkProfileName(name) {
  if(typeof name!=='string' || !PROFILE_NAME.test(name) || name==='__proto__')throw new Error('Profile name must be 1-40 characters: letters, digits, dot, underscore or dash.');
  if(RESERVED_PROFILE_NAMES.includes(name))throw new Error(`Profile name "${name}" is reserved for /delivery profile subcommands (${RESERVED_PROFILE_NAMES.join(', ')}).`);
  return name;
}
export function saveProfile(config,name,routes) {
  checkProfileName(name);
  const saved={};
  for(const role of PROFILE_ROLES){
    if(typeof routes?.[role]!=='string' || !routes[role])throw new Error(`Cannot save profile: route "${role}" is not configured.`);
    saved[role]=routes[role];
  }
  return {...config,profiles:{...(config.profiles||{}),[name]:saved}};
}
export function deleteProfile(config,name) {
  if(!profileNames(config).includes(name))throw new Error(`Unknown profile "${name}".`);
  const {[name]:_removed,...rest}=config.profiles;
  return forgetProfile({...config,profiles:rest},name);
}
// Remembered provider consent: the exact routes a user allowed assisted selection to switch to without
// a dialog. It applies only while the profile still has exactly these routes; any edit invalidates it.
export function rememberedProfile(config,name) {
  const consent=config?.profileConsents?.[name];
  if(!isPlain(config?.profileConsents) || !isPlain(consent) || !profileNames(config).includes(name))return false;
  const routes=config.profiles[name];
  return Object.keys(consent).length===PROFILE_ROLES.length && PROFILE_ROLES.every(role=>consent[role]===routes[role]);
}
export const rememberedProfiles=config=>profileNames(config).filter(name=>rememberedProfile(config,name));
export function rememberProfile(config,name) {
  const routes=profileRoutes(config,name);
  return {...config,profileConsents:{...(isPlain(config.profileConsents)?config.profileConsents:{}),[name]:routes}};
}
// Without a name every remembered consent is forgotten.
export function forgetProfile(config,name) {
  if(!isPlain(config.profileConsents))return config;
  if(name===undefined){const {profileConsents:_all,...rest}=config;return rest;}
  const {[name]:_removed,...kept}=config.profileConsents;
  return {...config,profileConsents:kept};
}
export function profileRoutes(config,name) {
  if(!profileNames(config).includes(name))throw new Error(`Unknown profile "${name}". Known: ${profileNames(config).join(', ')||'none'}.`);
  const profile=config.profiles[name];
  return Object.fromEntries(PROFILE_ROLES.map(role=>{
    if(typeof profile?.[role]!=='string' || !profile[role])throw new Error(`Profile "${name}" lacks route "${role}".`);
    return [role,profile[role]];
  }));
}
// Name of the profile whose routes equal the current routes, if any.
export function activeProfile(config) {
  return profileNames(config).find(name=>PROFILE_ROLES.every(role=>config.profiles[name][role]===config.routes?.[role]))||null;
}

// Assisted profile selection (opt-in). Only the exact string "assisted" enables it; the mapping holds
// profile NAMES only. Invalid configuration fails closed: no fallback to the active routes or any other profile.
const isPlain=value=>value && typeof value==='object' && !Array.isArray(value);
export function profileSelection(config) {
  const raw=config?.profileSelection;
  if(!isPlain(raw) || raw.mode!=='assisted')return {mode:'manual',riskProfiles:isPlain(raw?.riskProfiles)?{...raw.riskProfiles}:undefined};
  if(!isPlain(raw.riskProfiles))throw new Error('profileSelection.riskProfiles must map low, medium and high to profile names. Edit delivery.json or run /delivery profile manual.');
  for(const level of RISK_LEVELS)if(typeof raw.riskProfiles[level]!=='string' || !raw.riskProfiles[level])throw new Error(`profileSelection.riskProfiles.${level} must be a profile name. Edit delivery.json or run /delivery profile manual.`);
  return {mode:'assisted',riskProfiles:Object.fromEntries(RISK_LEVELS.map(level=>[level,raw.riskProfiles[level]]))};
}
function checkMappedProfile(config,level,name) {
  if(!profileNames(config).includes(name))throw new Error(`profileSelection.riskProfiles.${level} names profile "${name}", which does not exist or is incomplete. Known: ${profileNames(config).join(', ')||'none'}. No profile was substituted.`);
  return name;
}
// Used before enabling the mode: every level must map to an existing complete profile.
export function validateProfileSelection(config) {
  const selection=profileSelection(config);
  if(selection.mode!=='assisted')throw new Error('profileSelection.mode is not "assisted".');
  for(const level of RISK_LEVELS)checkMappedProfile(config,level,selection.riskProfiles[level]);
  return selection;
}
export function recommendedProfile(config,level) {
  const selection=profileSelection(config);
  if(selection.mode!=='assisted')throw new Error('Assisted profile selection is not enabled.');
  if(!RISK_LEVELS.includes(level))throw new Error(`Unknown risk level "${level}".`);
  return checkMappedProfile(config,level,selection.riskProfiles[level]);
}
export function profileMatchesRoutes(config,name) {
  return profileNames(config).includes(name) && PROFILE_ROLES.every(role=>config.profiles[name][role]===config.routes?.[role]);
}
export const routeProviders=routes=>[...new Set(Object.values(routes||{}).filter(route=>typeof route==='string').map(route=>route.split('/')[0]))];
function selectionReport(config) {
  const raw=config.profileSelection;
  if(!isPlain(raw))return {mode:'manual',error:'profileSelection must be an object.'};
  try {const selection=profileSelection(config);return {mode:selection.mode,...(selection.riskProfiles?{riskProfiles:selection.riskProfiles}:{})};}
  catch(error){return {mode:'assisted',error:error.message};}
}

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
