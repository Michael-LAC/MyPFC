// Virginia Holiday Trip (Dec 15–23, 2026) — Grounded Trip Data, Coordinates & Pass Deals

const STORAGE_KEY = 'va_holiday_dark_companion_v7';
const PASS_URL = 'https://www.visitwilliamsburg.com/plan/deals-and-packages/historic-holiday-pass/';
const BUDGET_CAP = 800;

// Key Anchors for Google Maps Directions
const ADDR = {
  RIC: 'Richmond International Airport, 1 Richard E Byrd Terminal Dr, Richmond, VA 23250',
  WESTIN: 'The Westin Richmond, 6631 W Broad St, Richmond, VA 23230',
  MANOR: 'Marriott\'s Manor Club at Ford\'s Colony, 240 Ford\'s Colony Dr, Williamsburg, VA 23188',
  BIRDIES: 'Birdie\'s, 305 W Broad St, Richmond, VA 23220',
  JEFFERSON: 'The Jefferson Hotel, 101 W Franklin St, Richmond, VA 23220',
  CARYTOWN: 'Carytown, W Cary St, Richmond, VA 23221',
  TJS: 'Trader Joe\'s, 5000 Settlers Market Blvd, Williamsburg, VA 23188',
  XMAS_MKT: 'Bicentennial Park, Court St & Henry St, Williamsburg, VA 23185',
  MERCHANTS: 'Merchants Square, 134 N Henry St, Williamsburg, VA 23185',
  BERRETS: 'Berret\'s Seafood Restaurant & Taphouse Grill, 199 S Boundary St, Williamsburg, VA 23185',
  OUTLETS: 'Williamsburg Premium Outlets, 5715 Richmond Rd, Williamsburg, VA 23188',
  RICKYS: 'Ricky\'s Wine Bar, 501 Prince George St Ste 101, Williamsburg, VA 23185',
  WINERY: 'The Williamsburg Winery, 5800 Wessex Hundred, Williamsburg, VA 23185',
  FATTUNA: 'Fat Tuna Grill & Oyster House, 1433 Richmond Rd, Williamsburg, VA 23185',
  CW_GRAND: 'Colonial Williamsburg, Duke of Gloucester St, Williamsburg, VA 23185',
  SAUDE: 'Saude Creek Vineyards, 16230 Cooks Mill Rd, Lanexa, VA 23089',
  GARDEN: 'Williamsburg Botanical Garden, 5537 Centerville Rd, Williamsburg, VA 23188',
  YANKEE: 'Yankee Candle Village, 2200 Richmond Rd, Williamsburg, VA 23185',
  SALS: 'Sal\'s By Victor, 1242 Richmond Rd, Williamsburg, VA 23185',
  YORKTOWN: 'Riverwalk Landing, 331 Water St, Yorktown, VA 23690',
  VMFA: 'Virginia Museum of Fine Arts, 200 N Arthur Ashe Blvd, Richmond, VA 23220',
  DOG_ST: 'DoG Street Pub, 401 W Duke of Gloucester St, Williamsburg, VA 23185',
  LIBERTY_ICE: 'Liberty Ice Pavilion, Duke of Gloucester St, Williamsburg, VA 23185',
  CW_LODGE: 'Williamsburg Lodge, 310 S England St, Williamsburg, VA 23185',
  ALEWERKS: 'Alewerks Brewing Company, 189B Ewell Rd, Williamsburg, VA 23188',
  VBC: 'The Virginia Beer Company, 401 Second St, Williamsburg, VA 23185',
  ASTRONOMICAL: 'Astronomical Pancake House, 5437 Richmond Rd, Williamsburg, VA 23188',
  OLDE_TOWNE: 'Olde Towne Pizza & Pasta, 5540 Olde Towne Rd, Williamsburg, VA 23188',
  REV_GOLF: 'Revolution Golf and Grille, 1430 High St, Williamsburg, VA 23185',
  AXE_REP: 'AXE REPUBLIC, 4919 Courthouse St, Williamsburg, VA 23188',
  WALLACES: 'Wallace\'s Trading Post, 1851 Richmond Rd, Williamsburg, VA 23185',
  WBG_GEN: 'Williamsburg General Store, 1656 Richmond Rd, Williamsburg, VA 23185',
  NEEDLEPOINT: 'Williamsburg Needlepoint, 1303 Jamestown Rd, Williamsburg, VA 23185',
  YORK_MON: 'Yorktown Victory Monument, 803 Main St, Yorktown, VA 23690',
  YORK_BF: 'Yorktown Battlefield Visitor Center, 1000 Colonial Pkwy, Yorktown, VA 23690',
  DOMINION: 'Dominion Energy Center (Carpenter Theatre — Richmond Ballet), 600 E Grace St, Richmond, VA 23219',
  SHEETZ_AIRPORT: 'Sheetz, 550 S Airport Dr, Sandston, VA 23150'
};

// Verified [lat, lng] coordinates for interactive Leaflet day maps
const COORDS = {
  RIC: [37.5050, -77.3200],
  SHEETZ_AIRPORT: [37.5200, -77.3300],
  WESTIN: [37.6048, -77.5170],
  BIRDIES: [37.5482, -77.4452],
  JEFFERSON: [37.5443, -77.4453],
  DOMINION: [37.5410, -77.4360],
  CARYTOWN: [37.5512, -77.4862],
  VMFA: [37.5564, -77.4747],
  MANOR: [37.3064, -76.7772],
  TJS: [37.2825, -76.7524],
  AXE_REP: [37.2808, -76.7505],
  REV_GOLF: [37.2788, -76.7465],
  XMAS_MKT: [37.2708, -76.7098],
  MERCHANTS: [37.2712, -76.7075],
  BERRETS: [37.2700, -76.7100],
  DOG_ST: [37.2711, -76.7069],
  LIBERTY_ICE: [37.2709, -76.7060],
  CW_LODGE: [37.2672, -76.7005],
  OUTLETS: [37.3219, -76.7395],
  ALEWERKS: [37.3245, -76.7430],
  ASTRONOMICAL: [37.3175, -76.7355],
  OLDE_TOWNE: [37.3190, -76.7310],
  RICKYS: [37.2735, -76.7105],
  VBC: [37.2740, -76.6895],
  WINERY: [37.2315, -76.7085],
  FATTUNA: [37.2855, -76.7245],
  WALLACES: [37.2910, -76.7260],
  WBG_GEN: [37.2885, -76.7252],
  CW_GRAND: [37.2708, -76.7069],
  SAUDE: [37.5200, -76.8900],
  GARDEN: [37.3200, -76.8000],
  YANKEE: [37.3200, -76.7400],
  SALS: [37.2830, -76.7225],
  NEEDLEPOINT: [37.2590, -76.7265],
  YORKTOWN: [37.2344, -76.5097],
  YORK_MON: [37.2334, -76.5050],
  YORK_BF: [37.2192, -76.5172]
};

const ITEM_COORD_KEY = {
  tue_arrive: 'WESTIN',
  wed_birdies: 'BIRDIES',
  wed_jefferson: 'JEFFERSON',
  wed_carytown: 'CARYTOWN',
  wed_tjs: 'TJS',
  wed_villa: 'MANOR',
  thu_market: 'XMAS_MKT',
  thu_merchants: 'MERCHANTS',
  thu_berrets: 'BERRETS',
  fri_outlets: 'OUTLETS',
  fri_rickys: 'RICKYS',
  sat_wmarket: 'WINERY',
  sat_wflights: 'WINERY',
  sat_fattuna: 'FATTUNA',
  sat_grand: 'CW_GRAND',
  sun_saude: 'SAUDE',
  sun_villa: 'MANOR',
  mon_garden: 'GARDEN',
  mon_yankee: 'YANKEE',
  mon_sals: 'SALS',
  tue_yorktown: 'YORKTOWN',
  tue_villa: 'MANOR',
  wed23_vmfa: 'VMFA',
  wed23_gas: 'SHEETZ_AIRPORT',
  wed23_ric: 'RIC'
};

const RICHMOND_KEYS = new Set(['RIC', 'SHEETZ_AIRPORT', 'WESTIN', 'BIRDIES', 'JEFFERSON', 'DOMINION', 'CARYTOWN', 'VMFA']);

function mapsDirUrl(origin, dest, mode) {
  const m = mode === 'walk' || mode === 'onsite' ? 'walking' : 'driving';
  return 'https://www.google.com/maps/dir/?api=1&origin=' + encodeURIComponent(origin) +
    '&destination=' + encodeURIComponent(dest) + '&travelmode=' + m;
}

const DAYS = [
  {
    id: '2026-12-15',
    pillDay: 'Tue',
    pillDate: '15',
    city: 'Richmond',
    title: 'Arrival Night',
    anchors: [
      '✈️ Breeze MX1866 (DB6E6K) arrives RIC 9:21 PM',
      '🚗 Budget SUV pickup 10:00 PM (07812002US2)',
      '🏨 The Westin Richmond (79264853 • Free parking)'
    ]
  },
  {
    id: '2026-12-16',
    pillDay: 'Wed',
    pillDate: '16',
    city: 'Richmond → Williamsburg',
    title: 'Relaxed Richmond & Manor Club Check-In',
    anchors: [
      '🏨 Westin checkout 12:00 PM • ~1 hr scenic drive',
      '🏡 Marriott\'s Manor Club check-in 4:00 PM (94263319 • Free MVC parking)'
    ]
  },
  {
    id: '2026-12-17',
    pillDay: 'Thu',
    pillDate: '17',
    city: 'Williamsburg',
    title: 'Christmas Market & $1 Oysters',
    anchors: [
      '🅿️ Park once near Bicentennial Park — all 3 stops today are walkable!'
    ]
  },
  {
    id: '2026-12-18',
    pillDay: 'Fri',
    pillDate: '18',
    city: 'Williamsburg',
    title: 'Outlets & Ricky\'s Jingle Bar!',
    anchors: [
      '✨ Festive Friday in Williamsburg'
    ]
  },
  {
    id: '2026-12-19',
    pillDay: 'Sat',
    pillDate: '19',
    city: 'Williamsburg',
    title: 'Winery Holiday Market & Grand Illumination',
    anchors: [
      '🎟️ Eventbrite RSVP confirmed (11 AM–2 PM)',
      '🎆 Grand Illumination Fireworks at 7:00 PM'
    ]
  },
  {
    id: '2026-12-20',
    pillDay: 'Sun',
    pillDate: '20',
    city: 'Lanexa / Williamsburg',
    title: 'Saudé Creek Vineyards & Live Music',
    anchors: [
      '🎵 Live music 1–4 PM • Outside Trader Joe\'s picnic food welcome',
      'ℹ️ Ricky\'s Wine Bar is closed today'
    ]
  },
  {
    id: '2026-12-21',
    pillDay: 'Mon',
    pillDate: '21',
    city: 'Williamsburg',
    title: 'Botanical Garden, Candles & Italian',
    anchors: [
      '🕯️ Easy short drives along Centerville & Richmond Rd'
    ]
  },
  {
    id: '2026-12-22',
    pillDay: 'Tue',
    pillDate: '22',
    city: 'Yorktown / Williamsburg',
    title: 'Historic Yorktown & Final Villa Night',
    anchors: [
      '🛣️ Scenic 20–25 min Colonial Parkway drive to Yorktown',
      '✈️ Check in for Southwest (2P5S8C) at 6:15 PM ET!'
    ]
  },
  {
    id: '2026-12-23',
    pillDay: 'Wed',
    pillDate: '23',
    city: 'Williamsburg → Richmond',
    title: 'VMFA Farewell & Flight Home',
    anchors: [
      '🏡 Manor Club checkout 10:00 AM',
      '🚗 Refuel & Budget SUV drop-off 5:30 PM at RIC',
      '✈️ Southwest WN 1770 departs RIC 6:15 PM (2P5S8C)'
    ]
  }
];

const SCHEDULE_ITEMS = [
  // Tue Dec 15
  {
    id: 'tue_arrive', dayId: '2026-12-15', time: '10:30 PM', fixedTime: true,
    title: 'Check In & Crash at The Westin Richmond',
    notes: '6631 W Broad St. Easy night after landing at 9:21 PM and picking up your SUV at 10:00 PM.',
    baseCost: 0, addons: [], anthonyPick: false, isWine: false, tag: 'Arrival',
    travel: { mode: 'drive', eta: '~20 min', from: 'RIC Airport', origin: ADDR.RIC, dest: ADDR.WESTIN },
    url: '', urlLabel: '', videoUrl: '', phone: ''
  },

  // Wed Dec 16
  {
    id: 'wed_birdies', dayId: '2026-12-16', time: '11:00 AM', fixedTime: false,
    title: 'Birdie\'s Bar & Café — Richmond Brunch',
    notes: '305 W Broad St. Brunch 10 AM–3 PM. Stylish oyster & café spot (bar seating is walk-in).',
    baseCost: 50, addons: [], anthonyPick: false, isWine: false, tag: 'Book Online',
    travel: { mode: 'drive', eta: '~15 min', from: 'The Westin', origin: ADDR.WESTIN, dest: ADDR.BIRDIES },
    url: 'https://www.birdiesva.com/new-page', urlLabel: 'About & Reserve', videoUrl: '', phone: '(804) 525-9321'
  },
  {
    id: 'wed_jefferson', images: ["https://commons.wikimedia.org/wiki/Special:FilePath/The_Jefferson_Hotel.jpg?width=900", "https://commons.wikimedia.org/wiki/Special:FilePath/Jefferson_Hotel_Richmond_VA.jpg?width=900", "https://commons.wikimedia.org/wiki/Special:FilePath/Jefferson_Hotel,_Richmond,_VA_IMG_4050.JPG?width=900"], dayId: '2026-12-16', time: '1:00 PM', fixedTime: false,
    title: 'The Jefferson Hotel Holiday Lobby',
    notes: 'Free walk-in Sun 5 PM–Fri 4 PM. Towering Christmas tree & iconic historic lobby — leave the car parked near Birdie\'s!',
    baseCost: 0,
    addons: [{ id: 'lemaire', label: 'Festive cocktail/wine at Lemaire lounge', cost: 30, on: true }],
    anthonyPick: false, isWine: false, tag: 'Free Walk-In',
    travel: { mode: 'walk', eta: '~8 min', from: 'Birdie\'s', origin: ADDR.BIRDIES, dest: ADDR.JEFFERSON },
    url: 'https://www.jeffersonhotel.com/holidays', urlLabel: 'Holiday Guide',
    videoUrl: 'https://www.youtube.com/watch?v=yvSDVoAi3hE', videoLabel: 'Christmas Video Tour', phone: ''
  },
  {
    id: 'wed_carytown', images: ["https://commons.wikimedia.org/wiki/Special:FilePath/Cary_Court_in_Richmond,_Virginia_(Carytown)_(10060607076).jpg?width=900"], dayId: '2026-12-16', time: '2:00 PM', fixedTime: false,
    title: 'Carytown Boutique & Café Stroll',
    notes: 'Shops open 10 AM–6 PM. Relaxed local boutiques, candles & cafés before driving ~1 hr east to Williamsburg.',
    baseCost: 0,
    addons: [{ id: 'coffee', label: 'Coffee & pastry stop for 2', cost: 16, on: true }],
    anthonyPick: false, isWine: false, tag: 'Walk-In',
    travel: { mode: 'drive', eta: '~10 min', from: 'Jefferson Hotel', origin: ADDR.JEFFERSON, dest: ADDR.CARYTOWN },
    url: 'https://www.virginia.org/listing/carytown-shopping/12603/', urlLabel: 'Carytown Guide', videoUrl: '', phone: ''
  },
  {
    id: 'wed_tjs', dayId: '2026-12-16', time: '5:00 PM', fixedTime: false,
    title: 'Trader Joe\'s Williamsburg Grocery Run',
    notes: '5000 Settlers Market Blvd (daily 9 AM–9 PM). Stock up for winery breakfasts, villa dinners & picnic snacks (in $120 Essentials).',
    baseCost: 0, addons: [], anthonyPick: false, isWine: false, tag: 'Essentials',
    travel: { mode: 'drive', eta: '~8 min', from: 'Manor Club', origin: ADDR.MANOR, dest: ADDR.TJS },
    url: 'https://locations.traderjoes.com/va/williamsburg/657/', urlLabel: 'Store Info', videoUrl: '', phone: ''
  },
  {
    id: 'wed_villa', dayId: '2026-12-16', time: '6:30 PM', fixedTime: false,
    title: 'Cozy Fireplace Dinner & Whirlpool Night',
    notes: 'Unwind in your 1-BR Manor Club villa with dinner from Trader Joe\'s.',
    baseCost: 0, addons: [], anthonyPick: false, isWine: false, tag: 'Villa Night',
    travel: { mode: 'drive', eta: '~8 min', from: 'Trader Joe\'s', origin: ADDR.TJS, dest: ADDR.MANOR },
    passDeal: { label: 'Holiday Pass: Manor Club Hotel Check-In (+2 pts)', url: PASS_URL },
    url: '', urlLabel: '', videoUrl: '', phone: ''
  },

  // Thu Dec 17
  {
    id: 'thu_market', images: ["https://commons.wikimedia.org/wiki/Special:FilePath/Williamsburg_Farmers%27_Market_1.jpg?width=900", "https://commons.wikimedia.org/wiki/Special:FilePath/Colonial_Williamsburg_(December,_2011)_-_Christmas_decorations_67.JPG?width=900"], dayId: '2026-12-17', time: '12:00 PM', fixedTime: false,
    title: '2026 Williamsburg Christmas Market',
    notes: 'Court St (by Bicentennial Park). Free walk-in Thursdays 11 AM–6 PM — 50 artisan chalets, glühwein, firepits & holiday music.',
    baseCost: 0,
    addons: [
      { id: 'cider', label: 'Warm cider / glühwein & holiday snacks', cost: 20, on: true },
      { id: 'ornament', label: 'Ornament or craft souvenir', cost: 25, on: true }
    ],
    anthonyPick: true, isWine: false, tag: 'Free Walk-In',
    travel: { mode: 'drive', eta: '~13 min', from: 'Manor Club', origin: ADDR.MANOR, dest: ADDR.XMAS_MKT },
    passDeal: { label: 'Holiday Pass: $2 Off Glühwein (+1 pt) & Event Check-In (+1 pt)', url: PASS_URL },
    url: 'https://www.culture-fix.org/christmasmarket', urlLabel: 'Full Event Site', videoUrl: '', phone: ''
  },
  {
    id: 'thu_merchants', images: ["https://commons.wikimedia.org/wiki/Special:FilePath/Colonial_Williamsburg_(December,_2011)_-_Christmas_decorations_67.JPG?width=900", "https://commons.wikimedia.org/wiki/Special:FilePath/MerchantsSquare.jpg?width=900", "https://commons.wikimedia.org/wiki/Special:FilePath/Duke_of_Gloucester_Street,_Colonial_Williamsburg,_Virginia_-_panoramio.jpg?width=900"], dayId: '2026-12-17', time: '2:00 PM', fixedTime: false,
    title: 'Merchants Square & CW Holiday Wreath Walk',
    notes: 'Over 40 boutiques, Colonial Williamsburg\'s natural holiday wreaths & Williamsburg Lodge decor — just 1 block from the market.',
    baseCost: 0,
    addons: [{ id: 'candle', label: 'Holiday candle or small gift', cost: 28, on: true }],
    anthonyPick: true, isWine: false, tag: 'Free Walk-In',
    travel: { mode: 'walk', eta: '~4 min', from: 'Christmas Market', origin: ADDR.XMAS_MKT, dest: ADDR.MERCHANTS },
    passDeal: { label: 'Holiday Pass: 15% Off Brick & Vine, Danforth Pewter, CW Bookstore & Lodge/Inn Shops + 25% Off Christmas Shop Sweatshirt + $10 Off $60 Walkabout Outfitter', url: PASS_URL },
    url: 'https://www.merchantssquare.org/shops/', urlLabel: 'Shops Directory', videoUrl: '', phone: ''
  },
  {
    id: 'thu_berrets', dayId: '2026-12-17', time: '4:00 PM', fixedTime: false,
    title: 'Berret\'s Seafood & Taphouse ($1 Oysters)',
    notes: '199 S Boundary St (right inside Merchants Square). $1 oysters daily 11:30 AM–6 PM! Call for indoor table.',
    baseCost: 55, addons: [], anthonyPick: false, isWine: false, tag: 'Call to Book',
    travel: { mode: 'walk', eta: '~2 min', from: 'Merchants Square', origin: ADDR.MERCHANTS, dest: ADDR.BERRETS },
    url: 'https://berrets.com/', urlLabel: 'Menu & Info', videoUrl: '', phone: '(757) 253-1847'
  },

  // Fri Dec 18
  {
    id: 'fri_outlets', dayId: '2026-12-18', time: '1:00 PM', fixedTime: false,
    title: 'Williamsburg Premium Outlets',
    notes: '5715 Richmond Rd. Holiday hours 10 AM–9 PM — relaxed open-air outlet shopping.',
    baseCost: 0,
    addons: [{ id: 'shop', label: 'Light shopping budget', cost: 40, on: true }],
    anthonyPick: true, isWine: false, tag: 'Walk-In',
    travel: { mode: 'drive', eta: '~9 min', from: 'Manor Club', origin: ADDR.MANOR, dest: ADDR.OUTLETS },
    url: 'https://www.premiumoutlets.com/outlet/williamsburg/hours', urlLabel: 'Store Directory', videoUrl: '', phone: ''
  },
  {
    id: 'fri_rickys', dayId: '2026-12-18', time: '5:30 PM', fixedTime: false,
    title: 'Ricky\'s Wine Bar ("Ricky\'s Jingle Bar!")',
    notes: '501 Prince George St Ste 101. Intimate holiday pop-up wine bar; OpenTable reservations strongly recommended.',
    baseCost: 75, addons: [], anthonyPick: true, isWine: true, tag: 'Book Online',
    travel: { mode: 'drive', eta: '~13 min', from: 'Premium Outlets', origin: ADDR.OUTLETS, dest: ADDR.RICKYS },
    passDeal: { label: 'Holiday Pass: Free Dessert w/ Purchase of 2 Food Items (+1 pt)', url: PASS_URL },
    url: 'https://www.rickyswinebar.com/', urlLabel: 'About & Reserve', videoUrl: '', phone: '(202) 607-9178'
  },

  // Sat Dec 19
  {
    id: 'sat_wmarket', images: ["https://commons.wikimedia.org/wiki/Special:FilePath/VaVineyard.jpg?width=900", "https://commons.wikimedia.org/wiki/Special:FilePath/Virginia_Wine_Camp_-_Philip_Carter_Winery_Cabernet_Franc.jpg?width=900"], dayId: '2026-12-19', time: '11:00 AM', fixedTime: true,
    title: 'Holiday Market at The Williamsburg Winery',
    notes: '5800 Wessex Hundred (11 AM–2 PM). Your Eventbrite RSVP is already confirmed!',
    baseCost: 0, addons: [], anthonyPick: true, isWine: true, alreadyBooked: true, tag: '✓ RSVPed',
    travel: { mode: 'drive', eta: '~16 min', from: 'Manor Club', origin: ADDR.MANOR, dest: ADDR.WINERY },
    url: 'https://www.eventbrite.com/e/holiday-market-at-the-williamsburg-winery-tickets-2004957386515', urlLabel: 'Eventbrite Details',
    videoUrl: 'https://www.youtube.com/watch?v=L4Efh7lFUeU', videoLabel: 'Winery Video Tour', phone: ''
  },
  {
    id: 'sat_wflights', images: ["https://commons.wikimedia.org/wiki/Special:FilePath/Virginia_Wine_Camp_-_Philip_Carter_Winery_Cabernet_Franc.jpg?width=900", "https://commons.wikimedia.org/wiki/Special:FilePath/VaVineyard.jpg?width=900"], dayId: '2026-12-19', time: '12:30 PM', fixedTime: false,
    title: 'The Williamsburg Winery Tasting Flights',
    notes: 'Walk-in wine flights daily in Susan Constant Hall right on the same estate after the Holiday Market.',
    baseCost: 45, addons: [], anthonyPick: true, isWine: true, tag: 'Walk-In',
    travel: { mode: 'onsite', eta: 'Same property (~2 min walk)', from: 'Holiday Market', origin: ADDR.WINERY, dest: ADDR.WINERY },
    url: 'https://williamsburgwinery.com/visit/special-events', urlLabel: 'Tasting Info', videoUrl: '', phone: ''
  },
  {
    id: 'sat_fattuna', dayId: '2026-12-19', time: '4:30 PM', fixedTime: false,
    title: 'Fat Tuna Grill & Oyster House',
    notes: '1433 Richmond Rd. Pescatarian & oyster favorite — reserve via Yelp (Grand Illumination night fills fast).',
    baseCost: 85, addons: [], anthonyPick: true, isWine: false, tag: 'Book Online',
    travel: { mode: 'drive', eta: '~14 min', from: 'Williamsburg Winery', origin: ADDR.WINERY, dest: ADDR.FATTUNA },
    url: 'https://fattunagrill.com/?fte_view=reservations', urlLabel: 'Menu & Reserve', videoUrl: '', phone: '(757) 903-2811'
  },
  {
    id: 'sat_grand', images: ["https://commons.wikimedia.org/wiki/Special:FilePath/Colonial_Williamsburg_grand_illumination.jpg?width=900", "https://commons.wikimedia.org/wiki/Special:FilePath/Colonial_Williamsburg_Governor%27s_Palace.jpg?width=900", "https://commons.wikimedia.org/wiki/Special:FilePath/Colonial_Williamsburg_(December,_2011)_-_Christmas_decorations_67.JPG?width=900"], dayId: '2026-12-19', time: '7:00 PM', fixedTime: true,
    title: 'Colonial Williamsburg Grand Illumination Fireworks',
    notes: 'Free outdoor fireworks, Fife & Drum, and cresset-lit historic streets at 7:00 PM. Head over right after Fat Tuna.',
    baseCost: 0, addons: [], anthonyPick: true, isWine: false, tag: 'Free Event',
    travel: { mode: 'drive', eta: '~7 min', from: 'Fat Tuna', origin: ADDR.FATTUNA, dest: ADDR.CW_GRAND },
    passDeal: { label: 'Holiday Pass: Grand Illumination Check-In (+1 pt) & Colonial Williamsburg (+1 pt)', url: PASS_URL },
    url: 'https://www.colonialwilliamsburg.org/visit/through-the-seasons/holiday-planner/', urlLabel: 'Holiday Guide',
    videoUrl: 'https://www.youtube.com/watch?v=aGtrLhcKztg', videoLabel: 'Fireworks Video Tour', phone: ''
  },

  // Sun Dec 20
  {
    id: 'sun_saude', images: ["https://commons.wikimedia.org/wiki/Special:FilePath/VineyardPanorama.jpg?width=900", "https://commons.wikimedia.org/wiki/Special:FilePath/VaVineyard.jpg?width=900"], dayId: '2026-12-20', time: '1:00 PM', fixedTime: false,
    title: 'Saudé Creek Vineyards & Live Music',
    notes: '16230 Cooks Mill Rd, Lanexa. First-come, first-served ($22/person for 8 pours). Live music 1–4 PM. Bring Trader Joe\'s picnic snacks!',
    baseCost: 44, addons: [], anthonyPick: false, isWine: true, tag: 'Walk-In',
    travel: { mode: 'drive', eta: '~26 min', from: 'Manor Club', origin: ADDR.MANOR, dest: ADDR.SAUDE },
    url: 'http://www.saudecreek.com/visit', urlLabel: 'Vineyard Guide', videoUrl: '', phone: ''
  },
  {
    id: 'sun_villa', dayId: '2026-12-20', time: '6:00 PM', fixedTime: false,
    title: 'Cozy Fireplace Dinner & Whirlpool Night',
    notes: 'Easy evening back at Marriott\'s Manor Club with dinner from your villa kitchen.',
    baseCost: 0, addons: [], anthonyPick: false, isWine: false, tag: 'Villa Night',
    travel: { mode: 'drive', eta: '~26 min', from: 'Saudé Creek', origin: ADDR.SAUDE, dest: ADDR.MANOR },
    url: '', urlLabel: '', videoUrl: '', phone: ''
  },

  // Mon Dec 21
  {
    id: 'mon_garden', dayId: '2026-12-21', time: '1:00 PM', fixedTime: false,
    title: 'Williamsburg Botanical Garden (Freedom Park)',
    notes: '5537 Centerville Rd. Free daily 7 AM–sunset; peaceful 2-acre native garden & woodland walk right next to Ford\'s Colony.',
    baseCost: 0, addons: [], anthonyPick: false, isWine: false, tag: 'Free Walk-In',
    travel: { mode: 'drive', eta: '~6 min', from: 'Manor Club', origin: ADDR.MANOR, dest: ADDR.GARDEN },
    url: 'https://williamsburgbotanicalgarden.org/visit/', urlLabel: 'Garden Guide', videoUrl: '', phone: ''
  },
  {
    id: 'mon_yankee', images: ["https://commons.wikimedia.org/wiki/Special:FilePath/Williamsburg_Soap_and_Candle_Factory,_Virginia_(30-06-2008).jpg?width=900"], dayId: '2026-12-21', time: '2:30 PM', fixedTime: false,
    title: 'Yankee Candle Village',
    notes: '2200 Richmond Rd. Free to explore! Huge candle paradise & Bavarian Holiday Park where it snows indoors.',
    baseCost: 0, addons: [], anthonyPick: false, isWine: false, tag: 'Free Walk-In',
    travel: { mode: 'drive', eta: '~10 min', from: 'Botanical Garden', origin: ADDR.GARDEN, dest: ADDR.YANKEE },
    url: 'https://www.virginia.org/listing/yankee-candle-village/12886/', urlLabel: 'About Village',
    videoUrl: 'https://www.youtube.com/watch?v=vCdliD2fvkE', videoLabel: 'Village Video Tour', phone: ''
  },
  {
    id: 'mon_sals', dayId: '2026-12-21', time: '6:00 PM', fixedTime: false,
    title: 'Sal\'s By Victor (Italian)',
    notes: '1242 Richmond Rd (just down the road from Yankee Candle!). Beloved local Italian spot with great pasta & seafood.',
    baseCost: 60, addons: [], anthonyPick: true, isWine: false, tag: 'Call to Book',
    travel: { mode: 'drive', eta: '~5 min', from: 'Yankee Candle', origin: ADDR.YANKEE, dest: ADDR.SALS },
    url: 'https://salsbyvictor.com/visit-us/', urlLabel: 'Menu & Info', videoUrl: '', phone: '(757) 220-2641'
  },

  // Tue Dec 22
  {
    id: 'tue_yorktown', images: ["https://commons.wikimedia.org/wiki/Special:FilePath/Yorktown_Beach,_Yorktown,_VA.jpg?width=900", "https://commons.wikimedia.org/wiki/Special:FilePath/YorkHallYorktown.jpg?width=900", "https://commons.wikimedia.org/wiki/Special:FilePath/Christmas_Wreath_Yorktown_(16105948581).jpg?width=900"], dayId: '2026-12-22', time: '11:30 AM', fixedTime: false,
    title: 'Historic Yorktown: Riverwalk & Gallery at York Hall',
    notes: 'Scenic Colonial Parkway drive. Park at Riverwalk Landing, stroll the waterfront & walk ~5 min up to the free Christmas in Yorktown exhibit (Tue–Sat 10 AM–4 PM).',
    baseCost: 0, addons: [], anthonyPick: false, isWine: false, tag: 'Free Outing',
    travel: { mode: 'drive', eta: '~26 min', from: 'Manor Club', origin: ADDR.MANOR, dest: ADDR.YORKTOWN },
    passDeal: { label: 'Holiday Pass: Nearby Yorktown Monument (+1 pt) & Battlefield (+1 pt) Check-Ins', url: PASS_URL },
    url: 'https://wydaily.com/latest/2026/11/18/have-a-holly-jolly-time-in-historic-yorktown-this-december/', urlLabel: 'Holiday Guide',
    videoUrl: 'https://www.youtube.com/watch?v=CfKnxUe8Qac', videoLabel: 'Yorktown Video Tour', phone: ''
  },
  {
    id: 'tue_sw', dayId: '2026-12-22', time: '6:15 PM', fixedTime: true,
    title: 'Southwest Flight Check-In (24-Hr Mark)',
    notes: 'Check in right at 6:15 PM ET for WN 1770/2529 (Conf 2P5S8C). Remember Basic fare = 1 carry-on + 1 personal item free ($45/checked bag).',
    baseCost: 0, addons: [], anthonyPick: false, isWine: false, tag: 'Reminder',
    travel: null, url: '', urlLabel: '', videoUrl: '', phone: ''
  },
  {
    id: 'tue_villa', dayId: '2026-12-22', time: '6:30 PM', fixedTime: false,
    title: 'Final Cozy Fireplace Night at Manor Club',
    notes: 'Finish up villa groceries, relax by the fireplace, and pack for tomorrow\'s 10 AM checkout.',
    baseCost: 0, addons: [], anthonyPick: false, isWine: false, tag: 'Villa Night',
    travel: { mode: 'drive', eta: '~26 min', from: 'Historic Yorktown', origin: ADDR.YORKTOWN, dest: ADDR.MANOR },
    url: '', urlLabel: '', videoUrl: '', phone: ''
  },

  // Wed Dec 23
  {
    id: 'wed23_vmfa', images: ["https://commons.wikimedia.org/wiki/Special:FilePath/Virginia_Museum_of_Fine_Arts_(5393974101).jpg?width=900", "https://commons.wikimedia.org/wiki/Special:FilePath/Virginia_Museum_of_Fine_Arts_atrium.jpg?width=900", "https://commons.wikimedia.org/wiki/Special:FilePath/Faberg%C3%A9_VMFA_(5991461449).jpg?width=900"], dayId: '2026-12-23', time: '12:00 PM', fixedTime: false,
    title: 'Virginia Museum of Fine Arts (VMFA)',
    notes: '200 N Arthur Ashe Blvd, Richmond. Always free general admission (Wed 10 AM–9 PM). Relaxing final stop before heading ~20 min to RIC.',
    baseCost: 0, addons: [], anthonyPick: false, isWine: false, tag: 'Free Walk-In',
    travel: { mode: 'drive', eta: '~58 min', from: 'Manor Club', origin: ADDR.MANOR, dest: ADDR.VMFA },
    url: 'https://www.vmfa.museum/visit/plan-your-visit', urlLabel: 'Museum Guide', videoUrl: '', phone: ''
  },
  {
    id: 'wed23_gas', dayId: '2026-12-23', time: '4:50 PM', fixedTime: false,
    title: 'Refuel SUV — Sheetz / Wawa (S Airport Dr)',
    notes: 'Sheetz (550 S Airport Dr) & Wawa (500 S Airport Dr) sit right across from each other ~2 min from RIC (~$3.46/gal regular as of Dec 10–11; covered by your $55 Gas budget).',
    baseCost: 0, addons: [], anthonyPick: false, isWine: false, tag: 'Essentials',
    travel: { mode: 'drive', eta: '~18 min', from: 'VMFA', origin: ADDR.VMFA, dest: ADDR.SHEETZ_AIRPORT },
    url: 'https://maps.google.com/maps?cid=11599713283714754777', urlLabel: 'Sheetz on Maps', videoUrl: '', phone: ''
  },
  {
    id: 'wed23_ric', dayId: '2026-12-23', time: '5:15 PM', fixedTime: true,
    title: 'Return SUV to Budget at RIC Airport',
    notes: 'Budget SUV drop-off by 5:30 PM (Conf 07812002US2) • Southwest WN 1770 departs RIC at 6:15 PM (Conf 2P5S8C).',
    baseCost: 0, addons: [], anthonyPick: false, isWine: false, tag: 'Departure',
    travel: { mode: 'drive', eta: '~2 min', from: 'Sheetz (S Airport Dr)', origin: ADDR.SHEETZ_AIRPORT, dest: ADDR.RIC },
    url: '', urlLabel: '', videoUrl: '', phone: ''
  }
];

const ESSENTIALS = [
  { id: 'tjs', label: 'Trader Joe\'s Groceries (Winery Breakfasts, Picnic & Villa Meals)', cost: 120 },
  { id: 'gas', label: 'Gas for Richmond ↔ Williamsburg & Local Drives', cost: 55 }
];

const NEARBY_DEALS = {
  '2026-12-16': [
    {
      id: 'nb_rva_ballet_16',
      coordKey: 'DOMINION',
      isOptionalActivity: true,
      name: 'Richmond Ballet — Dominion Energy Center',
      deal: 'Optional Richmond Stop • 3-min drive from Jefferson Hotel',
      note: '600 E Grace St (Carpenter Theatre). Note: No Nutcracker show on Wed Dec 16 — the matinee is Wed Dec 23 at 1:00 PM!',
      mode: 'drive', eta: '~3 min', from: 'Jefferson Hotel', origin: ADDR.JEFFERSON, dest: ADDR.DOMINION,
      passUrl: '', siteUrl: 'https://richmondballet.com/event/the-nutcracker-2/2026-12-05/'
    },
    {
      id: 'nb_axe_16',
      coordKey: 'AXE_REP',
      name: 'AXE REPUBLIC',
      deal: 'Holiday Pass: BOGO Axe Throwing Experience',
      note: 'Open Wed 3–9 PM • Right in New Town next to Trader Joe\'s',
      mode: 'walk', eta: '~3 min', from: 'Trader Joe\'s', origin: ADDR.TJS, dest: ADDR.AXE_REP,
      passUrl: PASS_URL, siteUrl: ''
    },
    {
      id: 'nb_revgolf_16',
      coordKey: 'REV_GOLF',
      name: 'Revolution Golf and Grille',
      deal: 'Holiday Pass: 15% Off Total Bill',
      note: 'Golf simulators & food in New Town',
      mode: 'drive', eta: '~3 min', from: 'Trader Joe\'s', origin: ADDR.TJS, dest: ADDR.REV_GOLF,
      passUrl: PASS_URL, siteUrl: ''
    }
  ],
  '2026-12-17': [
    {
      id: 'nb_dogst_17',
      coordKey: 'DOG_ST',
      name: 'DoG Street Pub',
      deal: 'Holiday Pass: Free Non-Alcoholic Butterbeer w/ Entrée',
      note: 'Open Thu 11 AM–3 PM & 4–8 PM • Right on Duke of Gloucester St',
      mode: 'walk', eta: '~2 min', from: 'Merchants Square', origin: ADDR.MERCHANTS, dest: ADDR.DOG_ST,
      passUrl: PASS_URL, siteUrl: 'https://www.dogstreetpub.com/'
    },
    {
      id: 'nb_ice_17',
      coordKey: 'LIBERTY_ICE',
      name: 'Liberty Ice Pavilion',
      deal: 'Holiday Pass: Event Check-In (+1 pt)',
      note: 'Outdoor ice skating rink in Merchants Square',
      mode: 'walk', eta: '~2 min', from: 'Merchants Square', origin: ADDR.MERCHANTS, dest: ADDR.LIBERTY_ICE,
      passUrl: PASS_URL, siteUrl: ''
    },
    {
      id: 'nb_lodge_17',
      coordKey: 'CW_LODGE',
      name: 'Williamsburg Lodge & Inn Gift Shops',
      deal: 'Holiday Pass: 15% Off Purchase',
      note: 'Great stop while admiring the Lodge\'s holiday gingerbread & decor',
      mode: 'walk', eta: '~5 min', from: 'Merchants Square', origin: ADDR.MERCHANTS, dest: ADDR.CW_LODGE,
      passUrl: PASS_URL, siteUrl: ''
    },
    {
      id: 'nb_cabanas_17',
      coordKey: 'MERCHANTS',
      name: 'Three Cabanas & Three Sisters Boutique',
      deal: 'Holiday Pass: $20 Off $150+ Purchase',
      note: 'Right inside Merchants Square',
      mode: 'walk', eta: '~2 min', from: 'Merchants Square', origin: ADDR.MERCHANTS, dest: ADDR.MERCHANTS,
      passUrl: PASS_URL, siteUrl: ''
    }
  ],
  '2026-12-18': [
    {
      id: 'nb_alewerks_18',
      coordKey: 'ALEWERKS',
      name: 'Alewerks Brewing Company',
      deal: 'Holiday Pass: 50% Off Pretzel & Beer Cheese w/ Purchase',
      note: 'Open Fri 12–10 PM • Right around the corner from the Outlets',
      mode: 'drive', eta: '~2 min', from: 'Premium Outlets', origin: ADDR.OUTLETS, dest: ADDR.ALEWERKS,
      passUrl: PASS_URL, siteUrl: 'https://alewerks.com/'
    },
    {
      id: 'nb_astro_18',
      coordKey: 'ASTRONOMICAL',
      name: 'Astronomical Pancake House',
      deal: 'Holiday Pass: 15% Off Total Bill',
      note: 'Right down Richmond Rd from the Outlets',
      mode: 'drive', eta: '~3 min', from: 'Premium Outlets', origin: ADDR.OUTLETS, dest: ADDR.ASTRONOMICAL,
      passUrl: PASS_URL, siteUrl: ''
    },
    {
      id: 'nb_oldetowne_18',
      coordKey: 'OLDE_TOWNE',
      name: 'Olde Towne Pizza & Pasta',
      deal: 'Holiday Pass: Free Cannoli w/ Entrée',
      note: 'Casual local spot near the Outlets',
      mode: 'drive', eta: '~4 min', from: 'Premium Outlets', origin: ADDR.OUTLETS, dest: ADDR.OLDE_TOWNE,
      passUrl: PASS_URL, siteUrl: ''
    },
    {
      id: 'nb_vbc_18',
      coordKey: 'VBC',
      name: 'The Virginia Beer Company',
      deal: 'Holiday Pass: Free Shaker Pint w/ $20+ Purchase',
      note: 'Craft taproom & beer garden near Ricky\'s',
      mode: 'drive', eta: '~4 min', from: 'Ricky\'s Wine Bar', origin: ADDR.RICKYS, dest: ADDR.VBC,
      passUrl: PASS_URL, siteUrl: 'https://www.virginiabeerco.com/'
    }
  ],
  '2026-12-19': [
    {
      id: 'nb_wallaces_19',
      coordKey: 'WALLACES',
      name: 'Wallace\'s Trading Post',
      deal: 'Holiday Pass: Buy 1 lb Fudge, Get 1/2 lb Free',
      note: 'Just down Richmond Rd from Fat Tuna',
      mode: 'drive', eta: '~2 min', from: 'Fat Tuna', origin: ADDR.FATTUNA, dest: ADDR.WALLACES,
      passUrl: PASS_URL, siteUrl: ''
    },
    {
      id: 'nb_genstore_19',
      coordKey: 'WBG_GEN',
      name: 'Williamsburg General Store',
      deal: 'Holiday Pass: BOGO T-Shirt',
      note: 'Open Sat until 11 PM • Right near Fat Tuna',
      mode: 'drive', eta: '~2 min', from: 'Fat Tuna', origin: ADDR.FATTUNA, dest: ADDR.WBG_GEN,
      passUrl: PASS_URL, siteUrl: ''
    },
    {
      id: 'nb_dogst_19',
      coordKey: 'DOG_ST',
      name: 'DoG Street Pub',
      deal: 'Holiday Pass: Free Non-Alcoholic Butterbeer w/ Entrée',
      note: 'Open Sat until 9 PM • Steps from Grand Illumination',
      mode: 'walk', eta: '~2 min', from: 'Grand Illumination', origin: ADDR.CW_GRAND, dest: ADDR.DOG_ST,
      passUrl: PASS_URL, siteUrl: 'https://www.dogstreetpub.com/'
    },
    {
      id: 'nb_vbc_19',
      coordKey: 'VBC',
      name: 'The Virginia Beer Company',
      deal: 'Holiday Pass: Free Shaker Pint w/ $20+ Purchase',
      note: 'Quick hop from Colonial Williamsburg',
      mode: 'drive', eta: '~4 min', from: 'Grand Illumination', origin: ADDR.CW_GRAND, dest: ADDR.VBC,
      passUrl: PASS_URL, siteUrl: 'https://www.virginiabeerco.com/'
    }
  ],
  '2026-12-21': [
    {
      id: 'nb_wallaces_21',
      coordKey: 'WALLACES',
      name: 'Wallace\'s Trading Post',
      deal: 'Holiday Pass: Buy 1 lb Fudge, Get 1/2 lb Free',
      note: 'Right along Richmond Rd between Yankee Candle & Sal\'s',
      mode: 'drive', eta: '~2 min', from: 'Yankee Candle', origin: ADDR.YANKEE, dest: ADDR.WALLACES,
      passUrl: PASS_URL, siteUrl: ''
    },
    {
      id: 'nb_genstore_21',
      coordKey: 'WBG_GEN',
      name: 'Williamsburg General Store',
      deal: 'Holiday Pass: BOGO T-Shirt',
      note: 'Open Mon 10 AM–9 PM • Right near Sal\'s By Victor',
      mode: 'drive', eta: '~2 min', from: 'Sal\'s By Victor', origin: ADDR.SALS, dest: ADDR.WBG_GEN,
      passUrl: PASS_URL, siteUrl: ''
    },
    {
      id: 'nb_needle_21',
      coordKey: 'NEEDLEPOINT',
      name: 'Williamsburg Needlepoint',
      deal: 'Holiday Pass: 20% Off Purchase',
      note: 'Boutique shop on Jamestown Rd',
      mode: 'drive', eta: '~6 min', from: 'Sal\'s By Victor', origin: ADDR.SALS, dest: ADDR.NEEDLEPOINT,
      passUrl: PASS_URL, siteUrl: ''
    }
  ],
  '2026-12-22': [
    {
      id: 'nb_yorkmon_22',
      coordKey: 'YORK_MON',
      name: 'Yorktown Victory Monument',
      deal: 'Holiday Pass: Check-In (+1 pt)',
      note: 'Scenic river views • Easy walk from Gallery at York Hall',
      mode: 'walk', eta: '~6 min', from: 'Riverwalk Landing', origin: ADDR.YORKTOWN, dest: ADDR.YORK_MON,
      passUrl: PASS_URL, siteUrl: 'https://www.nps.gov/york/learn/historyculture/vicmon.htm'
    },
    {
      id: 'nb_yorkbf_22',
      coordKey: 'YORK_BF',
      name: 'Yorktown Battlefield Visitor Center',
      deal: 'Holiday Pass: Check-In (+1 pt)',
      note: 'Open daily 9 AM–5 PM • Quick hop along Colonial Pkwy',
      mode: 'drive', eta: '~3 min', from: 'Riverwalk Landing', origin: ADDR.YORKTOWN, dest: ADDR.YORK_BF,
      passUrl: PASS_URL, siteUrl: 'https://www.nps.gov/york/index.htm'
    }
  ],
  '2026-12-23': [
    {
      id: 'nb_rva_ballet_23',
      coordKey: 'DOMINION',
      isOptionalActivity: true,
      name: 'Richmond Ballet: The Nutcracker (1:00 PM Matinee)',
      deal: 'Optional Show • Tickets from $33.60 (w/ Richmond Symphony)',
      note: 'Carpenter Theatre, 600 E Grace St • ~2 hr show (~3 PM end), then ~15 min drive to RIC for 5:30 PM car return!',
      mode: 'drive', eta: '~10 min', from: 'VMFA', origin: ADDR.VMFA, dest: ADDR.DOMINION,
      passUrl: '', siteUrl: 'https://richmondballet.com/event/the-nutcracker-2/2026-12-05/'
    }
  ]
};

const DEFAULT_TODOS = [
  { id: 'td_eb', label: 'Williamsburg Winery Holiday Market RSVP (Sat Dec 19)', sub: 'Eventbrite — Free', done: true, url: 'https://www.eventbrite.com/e/holiday-market-at-the-williamsburg-winery-tickets-2004957386515' },
  { id: 'td_birdies', label: 'Book Birdie\'s Bar & Café (Wed Dec 16, 11:00 AM)', sub: 'Online — Richmond Brunch', done: false, url: 'https://www.birdiesva.com/new-page' },
  { id: 'td_rickys', label: 'Book Ricky\'s Wine Bar (Fri Dec 18, 5:30 PM)', sub: 'Online via OpenTable', done: false, url: 'https://www.rickyswinebar.com/' },
  { id: 'td_fattuna', label: 'Book Fat Tuna Grill & Oyster House (Sat Dec 19, 4:30 PM)', sub: 'Online via Yelp', done: false, url: 'https://fattunagrill.com/?fte_view=reservations' },
  { id: 'td_pass', label: 'Download Free Historic Holiday Pass', sub: 'Local dining & shopping discounts', done: false, url: 'https://www.visitwilliamsburg.com/plan/deals-and-packages/historic-holiday-pass/' },
  { id: 'td_budget', label: 'Complete Budget Online Pre-Registration', sub: 'Conf 07812002US2 (10 PM RIC pickup)', done: false, url: '' },
  { id: 'td_berrets', label: 'Call Berret\'s for Indoor Table (Thu Dec 17, 4:00 PM)', sub: '(757) 253-1847 • Opens 11:30 AM ET', done: false, phone: '(757) 253-1847' },
  { id: 'td_sals', label: 'Call Sal\'s By Victor (Mon Dec 21, 6:00 PM)', sub: '(757) 220-2641 • Opens 11:00 AM ET', done: false, phone: '(757) 220-2641' },
  { id: 'td_breeze', label: 'Check in for Breeze MX1866 (Mon Dec 14)', sub: 'Conf DB6E6K • Departs Tue 1:21 PM', done: false, url: '' }
];
