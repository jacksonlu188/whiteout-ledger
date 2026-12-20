// WHITEOUT LEDGER — content tables. Every count in the title is real:
// 9 missions x 3 stages = 27 stages, 4 aircraft, 18 upgrades (6 tracks x 3 tiers), 24 feats.

export const AIRCRAFT = [
  { id:'ptarmigan', name:'PTARMIGAN P-2', role:'Twin skiplane · the house mule', cost:0,
    cruise:62, stall:24, climb:11, agility:1.0, fuel:420, burn:1.0, hull:100, color:'#c8402e', accent:'#f3ead8',
    blurb:'Two engines, fat skis, forgiving in a crosswind. She has never once complained about the cold.' },
  { id:'kittiwake', name:'KITTIWAKE K-7', role:'Single turboprop · fast courier', cost:900,
    cruise:78, stall:28, climb:14, agility:1.18, fuel:340, burn:1.15, hull:82, color:'#1f6f8b', accent:'#ffd166',
    blurb:'Quick between settlements, twitchy on ice. Bring her in slow or she will skate to the next parish.' },
  { id:'musk', name:'MUSK OX M-4', role:'Heavy lifter · four props', cost:2400,
    cruise:58, stall:22, climb:9, agility:0.82, fuel:640, burn:1.35, hull:140, color:'#3e5c3a', accent:'#e8e3d3',
    blurb:'Carries a clinic in the back and shrugs off hail. Turns like a church, lands like a promise.' },
  { id:'aurora', name:'AURORA A-1', role:'Experimental · de-ice wing', cost:5200,
    cruise:88, stall:26, climb:17, agility:1.3, fuel:390, burn:1.05, hull:90, color:'#5b3a8e', accent:'#7ef0c9',
    blurb:'Heated leading edges and a glass cockpit. The storm still votes, but she argues back.' },
];

// Each mission: 3 stages. Stage kinds: gate (thread the beacon ring), drop (cargo over the
// lit target), land (touch down on the named strip and stop). Weather + pressure escalate.
export const MISSIONS = [
  { id:'m1', name:'First Light Run', dest:'Grise Fiord strip', dist:5200, wind:4, storm:300, ice:0.15, pay:420,
    brief:'Insulin and mail for Grise Fiord. The polar night is kind tonight — learn her manners.',
    stages:[['gate','Climb through the harbour beacon'],['drop','Drop the mail sack on the lit target'],['land','Land on the Grise Fiord ice strip']] },
  { id:'m2', name:'The Clinic Call', dest:'Arctic Bay clinic', dist:6800, wind:7, storm:270, ice:0.3, pay:560,
    brief:'A nurse, a blood box, and a runway the wind keeps trying to erase. Crosswind on final.',
    stages:[['gate','Thread the fjord-mouth ring'],['gate','Thread the ridge beacon'],['land','Land at Arctic Bay clinic strip']] },
  { id:'m3', name:'Fuel for the Dark', dest:'Nanisivik depot', dist:7600, wind:9, storm:250, ice:0.4, pay:640,
    brief:'The depot generator dies at midnight. You are the fuel line. Watch your own gauge too.',
    stages:[['gate','Climb through the harbour beacon'],['drop','Drop fuel drums on the depot target'],['land','Land at Nanisivik depot']] },
  { id:'m4', name:'Whiteout Ledger', dest:'Resolute Bay (home)', dist:8400, wind:12, storm:225, ice:0.55, pay:780,
    brief:'Bring the settlement ledger home before the storm seals Resolute Bay. The book must balance.',
    stages:[['gate','Thread the sea-ice ring'],['drop','Drop the flare crate on the target'],['land','Land home at Resolute Bay']] },
  { id:'m5', name:'The Long Shoreline', dest:'Pond Inlet', dist:9200, wind:13, storm:215, ice:0.6, pay:880,
    brief:'Hugging the coast in blowing snow. The beacons are honest; the horizon is not.',
    stages:[['gate','Thread the shoreline ring'],['gate','Thread the headland beacon'],['land','Land at Pond Inlet']] },
  { id:'m6', name:'Ice on the Wing', dest:'Igloolik strip', dist:9800, wind:15, storm:200, ice:0.8, pay:1020,
    brief:'Freezing fog on the route. Ice will build on the wings — manage speed or meet the stall.',
    stages:[['gate','Climb through the harbour beacon'],['drop','Drop medical crates on the target'],['land','Land at Igloolik']] },
  { id:'m7', name:'Storm Arithmetic', dest:'Hall Beach', dist:10600, wind:17, storm:185, ice:0.7, pay:1180,
    brief:'A storm cell sits on the direct line. Reroute and burn fuel, or press through and pay in ice.',
    stages:[['gate','Thread the sea-ice ring'],['gate','Thread the storm-edge beacon'],['land','Land at Hall Beach']] },
  { id:'m8', name:'The Last Ferry', dest:'Gjoa Haven', dist:11400, wind:19, storm:170, ice:0.85, pay:1360,
    brief:'Four passengers who cannot wait for spring. Heavy, dark, and the wind has opinions.',
    stages:[['gate','Thread the fjord-mouth ring'],['drop','Drop the supply sled load on target'],['land','Land at Gjoa Haven']] },
  { id:'m9', name:'Night the Sky Closed', dest:'Resolute Bay (home)', dist:12400, wind:22, storm:155, ice:1.0, pay:1700,
    brief:'The big one. Every gauge matters. Bring her home before the sky closes for the week.',
    stages:[['gate','Thread the ridge beacon'],['gate','Thread the storm-edge beacon'],['land','Land home at Resolute Bay']] },
];

// 18 upgrades: 6 systems, 3 tiers each. Effects are read by flightModel / weather / damage.
export const UPGRADES = [
  ['deice','De-ice boots',    'Shed wing ice faster in freezing fog.', [350,800,1600]],
  ['engine','Engine tuning',  'More climb and cruise, slightly thirstier.', [400,900,1800]],
  ['tank','Long-range tank',  'Carry more fuel on every run.', [300,700,1400]],
  ['skis','Reinforced skis',  'Forgiving hard touchdowns on rough ice.', [280,650,1300]],
  ['avionics','Glass avionics','Sharper navigation needle and wind readout.', [320,750,1500]],
  ['hull','Cold-soak hull',   'Airframe takes more punishment before failing.', [380,850,1700]],
].flatMap(([track,name,desc,costs]) => costs.map((cost,i)=>({
  id:`${track}${i+1}`, track, tier:i+1, name:`${name} ${['I','II','III'][i]}`, desc, cost,
})));

// 24 feats (achievements). `check` keys are evaluated by careerSystem against a flight report.
export const FEATS = [
  ['first_flight','First Light','Complete any mission.'],
  ['greased','Greased It','Land with an S grade.'],
  ['a_grade','A-Grade Arrival','Land with an A grade or better.'],
  ['soft_hands','Soft Hands','Touch down under 1 m/s sink.'],
  ['centreline','On the Line','Touch down within 4 m of centreline.'],
  ['fuel_miser','Fuel Miser','Finish with over 40% fuel left.'],
  ['on_fumes','On Fumes','Finish with under 8% fuel left.'],
  ['press_on','Press On','Choose to press through a storm cell and land.'],
  ['reroute','The Long Way','Reroute around a storm cell and still land.'],
  ['ice_runner','Ice Runner','Land with wing icing above 60%.'],
  ['clean_wing','Clean Wing','Finish a freezing-fog mission with icing under 10%.'],
  ['dead_stick','Dead Stick','Land after running the tanks dry.'],
  ['storm_beater','Storm Beater','Land with under 20 s on the storm clock.'],
  ['early_bird','Early Bird','Finish with over half the storm clock left.'],
  ['bullseye','Bullseye','Drop cargo within 25 m of the target.'],
  ['threader','Needle Threader','Thread 10 beacon rings in your career.'],
  ['veteran','Ledger Veteran','Complete 5 missions.'],
  ['all_routes','Every Route','Complete all 9 missions.'],
  ['rich','Well Paid','Hold 5,000 credits at once.'],
  ['fleet','Full Hangar','Own all 4 aircraft.'],
  ['tooled','Tooled Up','Own 9 upgrades.'],
  ['untouched','Untouched','Land with zero airframe damage.'],
  ['limping','Limping Home','Land with over 50% airframe damage.'],
  ['night_owl','Night Owl','Fly 25,000 m in your career.'],
].map(([id,name,desc])=>({id,name,desc}));

export const RANKS = [
  [0,'Ramp Rat'],[600,'Skiplane Second'],[1600,'Bay Pilot'],[3200,'Ledger Captain'],
  [5600,'Storm Postmaster'],[9000,'Keeper of the Night Sky'],
];

export const STORM_LINES = [
  'Resolute tower: wind rising, ceiling dropping. The book says hurry.',
  'Tower: blowing snow on the strip. Edge lights are your friends.',
  'Tower: storm front moving faster than the forecast. Of course it is.',
  'Tower: we can hear you. Come home before we cannot see you.',
];
