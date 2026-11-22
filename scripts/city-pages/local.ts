// local.ts
// A short, hand-written note on what's different about growing food in a
// few of the biggest cities (and our home town), shown under the frost
// summary on their planting-calendar pages. Written 2026-11-22 so these
// pages say something no other city page says (Google indexes near-identical
// pages slowly). Keep each to two or three plain sentences; no em dashes.

export const LOCAL_NOTES: Record<string, { heading: string; text: string }> = {
  'new-york-ny': {
    heading: 'Growing food in New York City',
    text: 'Most New York gardens are small: a fire escape, a rooftop, a backyard bed or a community garden plot. Containers and raised beds warm up fast in spring, but rooftops and pots also dry out fast in July heat, so check them daily in summer. Buildings cast long shadows, so find the spot with six hours of sun before choosing tomatoes or peppers; greens and herbs manage with less.',
  },
  'chicago-il': {
    heading: 'Growing food in Chicago',
    text: 'Chicago springs swing hard between warm days and cold snaps, and Lake Michigan keeps neighborhoods near the shore cooler into early summer. Hold off on tomatoes and peppers until nights settle above 50°F, even if a warm week tempts you in early May. Summers are hot and productive, and a fall planting of kale, spinach and garlic does well before the ground freezes.',
  },
  'houston-tx': {
    heading: 'Growing food in Houston',
    text: 'Houston has two main growing seasons, and midsummer is the hard one: from July to early September, heat and humidity stop most tomatoes from setting fruit. Get spring tomatoes and peppers in early so they crop before the heat, then plant a second round in late summer for a fall harvest. Fall and winter are the best time for lettuce, greens, broccoli and carrots.',
  },
  'phoenix-az': {
    heading: 'Growing food in Phoenix',
    text: 'Phoenix runs on a reversed calendar: the main growing seasons are fall through spring, and midsummer heat is the season most crops rest. Plant tomatoes and peppers early in spring so they fruit before temperatures pass 100°F, and use shade cloth in summer. October is planting time for lettuce, carrots, broccoli and herbs, which grow happily all winter.',
  },
  'philadelphia-pa': {
    heading: 'Growing food in Philadelphia',
    text: 'Philadelphia has a comfortable, fairly long season with hot, humid summers. Row homes and small yards make raised beds and containers popular, and the city has a strong community garden scene if you have no yard at all. Humid summers mean tomato leaf diseases are common, so give plants room for air to move and water the soil, not the leaves.',
  },
  'san-antonio-tx': {
    heading: 'Growing food in San Antonio',
    text: 'In San Antonio the spring window for tomatoes is short: plant as soon as frost danger passes in early spring, because fruit set slows once summer heat arrives. Many gardeners get a second tomato crop by planting in midsummer for fall. Fall and winter are excellent for greens, broccoli, onions and root crops.',
  },
  'dallas-tx': {
    heading: 'Growing food in Dallas',
    text: 'Dallas summers are long and hot, so timing matters more than almost anything else. Get tomatoes and peppers in the ground early in spring so they set fruit before the July heat, mulch heavily to keep roots cool, and plan a second planting for fall. Heavy clay soil is common, so raised beds or plenty of compost make a big difference.',
  },
  'austin-tx': {
    heading: 'Growing food in Austin',
    text: 'Austin gardens get two seasons a year with a pause in the hottest weeks of summer. Plant warm-season crops early in spring, then again in late summer for a fall harvest. Thin, rocky soils and limestone are common in much of the area, so raised beds filled with good soil are the easiest way to start.',
  },
  'san-jose-ca': {
    heading: 'Growing food in San Jose',
    text: 'San Jose has a mild climate with dry summers and rain mostly in winter, so summer crops need regular watering and drip irrigation pays off. The long, warm season suits tomatoes, peppers and summer squash well, and lettuce, peas and greens grow through the mild winter. Citrus and other fruit trees do well in the ground here.',
  },
  'jacksonville-fl': {
    heading: 'Growing food in Jacksonville',
    text: 'Jacksonville has a long, humid growing season and sandy soil that drains fast and holds few nutrients, so add plenty of compost and expect to water and feed more often. Spring and fall are the main seasons for tomatoes and peppers, since midsummer heat and pests slow them down. Cool months are ideal for greens, broccoli and carrots.',
  },
  'columbus-oh': {
    heading: 'Growing food in Columbus',
    text: 'Columbus has a classic Midwest season: cold winters, a quick spring and warm, humid summers. Wait for warm nights before planting tomatoes and peppers, which usually means mid to late May. Clay soil is common, so raised beds or added compost help with drainage, and a fall planting of greens and garlic extends the harvest.',
  },
  'charlotte-nc': {
    heading: 'Growing food in Charlotte',
    text: 'Charlotte has a long season with hot, humid summers and mild falls, which makes it good for both a spring and a fall garden. Red clay soil is the norm, so work in compost or build raised beds. Fall is a great time to plant kale, collards, lettuce and garlic.',
  },
  'seattle-wa': {
    heading: 'Growing food in Seattle',
    text: 'Seattle frosts are rare and mild, but the real limit is a cool, cloudy spring and cool summer nights. Heat lovers like tomatoes, peppers and melons need extra help: choose early varieties, use the sunniest, most sheltered spot you have, and wait for warm nights before planting. Greens, peas, kale, potatoes and berries thrive, and many crops grow well into winter.',
  },
  'denver-co': {
    heading: 'Growing food in Denver',
    text: 'Denver gardens deal with big temperature swings, intense sun, low humidity and the chance of a late spring snow or hail storm. Keep row cover handy for cold snaps after planting, and water deeply since the dry air pulls moisture fast. Days are hot but nights cool off, which suits peas, greens and potatoes, while tomatoes do best in the warmest, most sheltered spot.',
  },
  'washington-dc': {
    heading: 'Growing food in Washington, DC',
    text: 'Washington has a long, hot and humid season, with enough time for a spring garden, a summer of tomatoes and a fall round of greens. City heat keeps downtown a little warmer than the suburbs, so frost dates there can run slightly earlier in spring. Community garden plots are popular if you have little space.',
  },
  'nashville-tn': {
    heading: 'Growing food in Nashville',
    text: 'Nashville has a long, warm growing season, but spring can bring a surprise frost after a warm spell, so keep an eye on the forecast after planting. Clay and rocky soils are common, and raised beds help. Humid summers favor beans, squash and okra, and fall is a good time for greens and garlic.',
  },
  'boston-ma': {
    heading: 'Growing food in Boston',
    text: 'Boston has a moderate season, and the ocean keeps spring cool near the coast, so tomatoes and peppers often need to wait until late May. Starting peppers and tomatoes indoors gives them the head start they need. Cool-weather crops like peas, lettuce, kale and potatoes do especially well here.',
  },
  'atlanta-ga': {
    heading: 'Growing food in Atlanta',
    text: 'Atlanta has a long, warm season with hot, humid summers, enough for a spring garden, summer heat lovers and a full fall garden. Georgia red clay holds water and packs down, so raised beds or plenty of compost help a lot. Okra, sweet potatoes, peppers and southern peas love the heat, while greens and broccoli do best in fall.',
  },
  'portland-or': {
    heading: 'Growing food in Portland, Oregon',
    text: 'Portland has mild winters, wet springs and warm, dry summers with almost no rain in July and August, so summer crops need regular watering. Spring can stay cool and damp well into May, so wait for warm nights before planting tomatoes and peppers. Berries, greens, peas and garlic thrive, and many greens grow through winter.',
  },
  'las-vegas-nv': {
    heading: 'Growing food in Las Vegas',
    text: 'Las Vegas has a desert calendar: fall through spring is the main growing season, and the peak of summer is too hot for most crops to set fruit. Plant tomatoes and peppers early in spring, give them afternoon shade, and plant greens, carrots and broccoli in fall. Desert soil is alkaline and low in organic matter, so raised beds with good soil are the easiest start.',
  },
  'santa-rosa-ca': {
    heading: 'Growing food in Santa Rosa',
    text: 'Santa Rosa has a Mediterranean climate: rainy winters, dry summers, and foggy mornings that keep summer nights cool. The long, dry season is great for tomatoes, peppers and squash with regular watering, and lettuce, peas, greens and fava beans grow through the mild winter. Citrus, figs, apples and olives all do well in Sonoma County gardens.',
  },
};
