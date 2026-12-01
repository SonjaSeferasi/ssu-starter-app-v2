import {remainingNorthAmericaPlaces,type RemainingNorthAmericaCode} from './north-america-remaining';
import {westAsiaPlaces,type WestAsiaCode} from './west-asia';
import {africaPlaces,type AfricaCode} from './africa';
import {africaLevels} from './levels/africa';
import {northAmericaPlaces,type NorthAmericaCode} from './north-america';
import {asiaRegionFor} from './asia-regions';
import {countryProfile} from './profiles';
import {europePlaces,type EuropeCode} from './europe';
import {oceaniaPlaces,type OceaniaCode} from './oceania';
import {southAmericaEntry} from './south-america';
import verifiedPhotos from './verified-photos.json';

/** What a country guide shows as the destination: the place, its landscape,
 * and the Commons search and subject for its reference photograph. */
export type GuideDestination={place:string;landscape:string[];mediaSearch:string;photoSubject:string;photoAliases?:readonly string[];photoFile?:string;sourceUrl?:string;fromLevel:boolean};
type VerifiedPhoto={file:string;aliases:string[];why?:string;verified:string};
const pinned=verifiedPhotos.photos as Record<string,VerifiedPhoto>;

const northAmericanLandscape:Record<NorthAmericaCode|RemainingNorthAmericaCode,string[]>={
 CAN:["Spruce forest beside a glacial lake", "Snowy peaks of the Canadian Rockies"],
 USA:["Working piers of New York Harbor", "Statue of Liberty and the Manhattan skyline"],
 MEX:["Limestone cenote pools", "El Castillo and the observatory at Chichén Itzá"],
 GTM:["Temple terraces above the Petén forest", "Stone plazas and forest reservoirs"],
 CRI:["Suspension bridges through the Monteverde canopy", "Cloud-forest ridges and tall trees"],
 JAM:["Stepped waterfalls at Dunn's River", "Shallow pools above the Caribbean shore"],
 ATG:["Sailing masts in English Harbour", "Georgian dockyard buildings"],
 BHS:["Turquoise shallows of the Exuma Cays", "Sandbars and limestone arches"],
 BRB:["Brick buildings of the Bridgetown garrison", "The clock tower and Careenage waterfront"],
 BLZ:["Mangrove roots along the reef lagoon", "Coral cays and shallow coastal water"],
 CUB:["Pastel arcades and balconies of Old Havana", "Harbour fortifications and cathedral towers"],
 DMA:["Mineral pools in the Boiling Lake landscape", "Fumaroles and forested volcanic ridges"],
 DOM:["Stone ramparts above the Ozama River", "Courtyard arches of colonial Santo Domingo"],
 SLV:["Adobe foundations at Joya de Cerén", "Archaeological shelters and layers of volcanic ash"],
 GRD:["Terracotta roofs around the Carenage", "Horseshoe harbour and Fort George lookout"],
 HTI:["Mountain ramparts of the Citadelle", "Haitian ridgelines and the arches of Sans-Souci"],
 HND:["Carved stone monuments of Copán", "Terraces and forest plazas"],
 NIC:["Twin volcanoes of Ometepe", "Lake Nicaragua and the island's low isthmus"],
 PAN:["Miter gates of the Panama Canal", "Lock chambers and passing cargo ships"],
 KNA:["Angled bastions on Brimstone Hill", "Volcanic slopes above the Caribbean"],
 LCA:["Gros Piton and Petit Piton", "Forested ridges above Soufrière Bay"],
 VCT:["The crater rim of La Soufrière", "Volcanic ash ridges on Saint Vincent"],
 TTO:["Scarlet ibises in the Caroni mangroves", "Tidal channels and exposed stilt roots"],
};

/** The playable South American levels describe their own destination, which
 * is often not the country's general profile (Chile's level is El Tatio, not
 * Rapa Nui; Ecuador's is a Galápagos coast, not Quito). Capital facts come from
 * the catalogue and are unaffected. `photoSubject` words must appear in the
 * Commons file title, so a photo of another place is never shown. */
const southAmericanGuides:Record<string,{sourceUrl:string;landscape:string[];mediaSearch:string;photoSubject:string}>={
 BRA:{sourceUrl:'https://whc.unesco.org/en/list/998/',landscape:['Flooded várzea forest','Kapok trees and açaí palms','Amazon river channels'],mediaSearch:'Anavilhanas',photoSubject:'Anavilhanas'},
 BOL:{sourceUrl:'https://www.guinnessworldrecords.com/world-records/82679-largest-salt-flat',landscape:['Salt-flat crust','Salt mirror','Isla Incahuasi cacti'],mediaSearch:'Salar de Uyuni',photoSubject:'Salar Uyuni'},
 URY:{sourceUrl:'https://whc.unesco.org/en/list/747/',landscape:['Cobbled colonial quarter','Lighthouse and convent ruins','Río de la Plata waterfront'],mediaSearch:'Colonia del Sacramento lighthouse',photoSubject:'Colonia Sacramento'},
 PER:{sourceUrl:'https://whc.unesco.org/en/list/274/',landscape:['Inca terraces','Stone stairways','Cloud-forest ridges'],mediaSearch:'Machu Picchu',photoSubject:'Machu Picchu'},
 ARG:{sourceUrl:'https://whc.unesco.org/en/list/145/',landscape:['Glacier front on Lago Argentino','Lenga beech forest','Fitz Roy granite skyline'],mediaSearch:'Perito Moreno Glacier',photoSubject:'Perito Moreno'},
 CHL:{sourceUrl:'https://en.wikipedia.org/wiki/El_Tatio',landscape:['High Andean geyser field','Sinter terraces and boiling pools','Volcanoes around the basin'],mediaSearch:'El Tatio geyser field',photoSubject:'Tatio'},
 COL:{sourceUrl:'https://www.parquesnacionales.gov.co/portal/es/ecoturismo/parques/region-andina/parque-nacional-natural-los-nevados/',landscape:['Quindío wax palms','Cloud-forest ridges','Pasture valley'],mediaSearch:'Valle de Cocora palmas de cera',photoSubject:'Valle Cocora'},
 ECU:{sourceUrl:'https://whc.unesco.org/en/list/1/',landscape:['Black lava shoreline','Tuff cones','Pacific surf and tide pools'],mediaSearch:'Galápagos pahoehoe lava flow',photoSubject:'Pahoehoe Galápagos'},
 GUY:{sourceUrl:'https://www.pac.gov.gy/kaieteur-national-park/',landscape:['Single-drop waterfall','Sandstone gorge','Giant tank bromeliads'],mediaSearch:'Kaieteur Falls',photoSubject:'Kaieteur Falls'},
 PRY:{sourceUrl:'https://whc.unesco.org/en/list/648/',landscape:['Red-earth countryside','Jesuit mission ruins','Flowering lapacho trees'],mediaSearch:'Santísima Trinidad de Paraná',photoSubject:'Trinidad Paraná'},
 SUR:{sourceUrl:'https://whc.unesco.org/en/list/940/',landscape:['Timber colonial waterfront','Suriname River','Fort Zeelandia'],mediaSearch:'Fort Zeelandia Paramaribo',photoSubject:'Paramaribo Zeelandia'},
 VEN:{sourceUrl:'https://whc.unesco.org/en/list/701/',landscape:['Tepui escarpment','Angel Falls','Cloud-filled valley'],mediaSearch:'Salto Ángel',photoSubject:'Salto Ángel'},
};

/** A verified photo (verified-photos.json) replaces the search: its file is
 * fetched by title and its aliases are the names its title must carry. */
export function guideDestination(code:string):GuideDestination|undefined{
 if(code.toUpperCase()==='ANTARCTICA')return {place:'Antarctic research coast',landscape:['Tabular icebergs and open sea ice','Adélie penguins on a rocky shore','A coastal weather station'],mediaSearch:'Antarctic research station',photoSubject:'Antarctica',sourceUrl:countryProfile('ANTARCTICA')?.sourceUrl,fromLevel:true};
 const destination=regionDestination(code),pin=pinned[code.toUpperCase()];
 return destination&&pin?{...destination,photoFile:pin.file,photoAliases:[...pin.aliases,...(destination.photoAliases??[destination.photoSubject])]}:destination;
}
function regionDestination(code:string):GuideDestination|undefined{
 const remaining=remainingNorthAmericaPlaces[code.toUpperCase() as RemainingNorthAmericaCode];
 if(remaining)return{place:remaining.landmark,landscape:northAmericanLandscape[code.toUpperCase() as RemainingNorthAmericaCode],mediaSearch:remaining.landmark,photoSubject:remaining.landmark,photoAliases:code.toUpperCase()==='LCA'?['Gros Piton','Petit Piton','Pitons Saint Lucia']:code.toUpperCase()==='TTO'?['Caroni Swamp','Caroni Bird Sanctuary']:undefined,sourceUrl:remaining.source,fromLevel:true};
 const north=northAmericaPlaces[code.toUpperCase() as NorthAmericaCode];
 if(north)return{place:north.landmark,landscape:northAmericanLandscape[code.toUpperCase() as NorthAmericaCode],mediaSearch:north.landmark,photoSubject:north.landmark,sourceUrl:north.source,fromLevel:true};
 const oceania=oceaniaPlaces[code.toUpperCase() as OceaniaCode];
 if(oceania)return{place:oceania.landmark,landscape:[...oceania.features],mediaSearch:oceania.mediaSearch,photoSubject:oceania.photoSubject,sourceUrl:oceania.source,fromLevel:true};
 const europe=europePlaces[code.toUpperCase() as EuropeCode];
 if(europe)return{place:europe.landmark,landscape:[...europe.features],mediaSearch:europe.mediaSearch,photoSubject:europe.photoSubject,sourceUrl:europe.source,fromLevel:true};
 const africa=africaPlaces[code.toUpperCase() as AfricaCode];
 if(africa&&africaLevels[code.toUpperCase() as AfricaCode])return{place:africa.landmark,landscape:[...africa.landscape],mediaSearch:africa.mediaSearch,photoSubject:africa.photoSubject,photoAliases:(africa as {photoAliases?:string[]}).photoAliases,sourceUrl:africa.source,fromLevel:true};
 const west=westAsiaPlaces[code.toUpperCase() as WestAsiaCode];
 if(west)return{place:west.landmark,landscape:[...west.features],mediaSearch:west.mediaSearch,photoSubject:west.photoSubject,sourceUrl:west.source,fromLevel:true};
 const entry=southAmericaEntry(code),guide=entry?southAmericanGuides[entry.code]:undefined;
 // A location that already begins with the landmark name is not repeated.
 if(entry?.levelBuilt&&guide)return{place:entry.locationName.startsWith(entry.featuredLandmark.name)?entry.locationName:`${entry.featuredLandmark.name} · ${entry.locationName}`,landscape:guide.landscape,mediaSearch:guide.mediaSearch,photoSubject:guide.photoSubject,sourceUrl:guide.sourceUrl,fromLevel:true};
 const profile=countryProfile(code);
 // The Asian profiles resolve their landmark and landscape against the same
 // regional place records used to build the levels. Japan has a bespoke scene.
 if(code.toUpperCase()==='JPN'&&profile)return{place:profile.landmarkName,landscape:['Snow-capped Mount Fuji','Flowering cherry trees','Mountain garden and waterfall'],mediaSearch:profile.mediaSearch,photoSubject:profile.landmarkName,sourceUrl:profile.sourceUrl,fromLevel:true};
 return profile?{place:profile.landmarkName,landscape:profile.features,mediaSearch:profile.mediaSearch,photoSubject:profile.landmarkName,sourceUrl:profile.sourceUrl,fromLevel:!!asiaRegionFor(code.toUpperCase())}:undefined;
}
