// Arrival / departure gateways for the trip planner (R36). PURE data, shared by the browser and the Worker.
// Coordinates are approximate (about 1 km), typed from public airport data and NOT yet checked against an official source; they are used only to order the states of a trip, never for navigation.
// region = the state the gateway is physically in (KLIA is in Sepang, Selangor, not Kuala Lumpur). id is stable: stored in saved plans.
export const GATEWAYS = [
  { id: "kul-t1", name: "KLIA Terminal 1 (Kuala Lumpur International)", region: "SGR", lat: 2.7456, lng: 101.7099 },
  { id: "kul-t2", name: "klia2 (Kuala Lumpur International, Terminal 2)", region: "SGR", lat: 2.7437, lng: 101.6862 },
  { id: "szb", name: "Subang Airport (Sultan Abdul Aziz Shah)", region: "SGR", lat: 3.1306, lng: 101.549 },
  { id: "pen", name: "Penang International Airport", region: "PNG", lat: 5.2971, lng: 100.277 },
  { id: "lgk", name: "Langkawi International Airport", region: "KDH", lat: 6.3297, lng: 99.7287 },
  { id: "aor", name: "Alor Setar Airport", region: "KDH", lat: 6.1897, lng: 100.4 },
  { id: "iph", name: "Ipoh Airport (Sultan Azlan Shah)", region: "PRK", lat: 4.568, lng: 101.0922 },
  { id: "kbr", name: "Kota Bharu Airport (Sultan Ismail Petra)", region: "KTN", lat: 6.1669, lng: 102.2931 },
  { id: "kua", name: "Kuantan Airport (Sultan Haji Ahmad Shah)", region: "PHG", lat: 3.7753, lng: 103.2094 },
  { id: "tgg", name: "Kuala Terengganu Airport (Sultan Mahmud)", region: "TRG", lat: 5.3826, lng: 103.103 },
  { id: "jhb", name: "Senai International Airport (Johor Bahru)", region: "JHR", lat: 1.6413, lng: 103.6697 },
  { id: "jb-land", name: "Johor Bahru checkpoint (by land from Singapore)", region: "JHR", lat: 1.462, lng: 103.764 },
  { id: "bki", name: "Kota Kinabalu International Airport", region: "SBH", lat: 5.9372, lng: 116.0511 },
  { id: "sdk", name: "Sandakan Airport", region: "SBH", lat: 5.9009, lng: 118.0594 },
  { id: "twu", name: "Tawau Airport", region: "SBH", lat: 4.3134, lng: 118.1279 },
  { id: "lbu", name: "Labuan Airport", region: "LBN", lat: 5.3005, lng: 115.25 },
  { id: "kch", name: "Kuching International Airport", region: "SWK", lat: 1.4847, lng: 110.3469 },
  { id: "miy", name: "Miri Airport", region: "SWK", lat: 4.322, lng: 113.9867 },
  { id: "sbw", name: "Sibu Airport", region: "SWK", lat: 2.2616, lng: 111.985 },
  { id: "btu", name: "Bintulu Airport", region: "SWK", lat: 3.1239, lng: 113.02 },
];
export const GATEWAY = Object.fromEntries(GATEWAYS.map((g) => [g.id, g]));
