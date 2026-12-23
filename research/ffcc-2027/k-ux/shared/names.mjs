// Invented surnames for the sample data, checked against the surnames of real NFL players. Three lengths, because long names break layouts.
const list = (s) => s.trim().split(/\s+/);
export const SHORT = list(`
  Abry Alder Amsel Arbor Ardley Averill Bexley Birk Bodkin Bracken Budge Calder Cardew Caxton Clovis Colfax Corwin Cray Crispin Dacre Dashiell Dorset
  Draven Drury Dunmore Elgin Embry Emsley Faraday Flagg Frome Gantry Garrick Gorham Hadley Halsey Hane Harrow Hobart Holm Hux Ilk Inskip Ives Jory
  Keats Kemble Kyte Lanyon Larch Lisle Lorne Luft Marlow Merrick Munro Nesbit Norcross Oakes Orwell Penrose Quince Radley Ripley Sable Sadler Sayer
  Selby Sloane Sorrel Sutter Tamsin Tarr Tilden Travers Umber Vail Varley Vesper Voss Wardle Weir Welby Whitby Yorke Zane Adebisi Akande Amaechi
  Boateng Chidi Danjuma Ekwueme Ibeka Mensah Obi Sowande Tunde Zuberi Baptiste Delacroix Fontaine Laurent Santoro Bellini Conti Ferrari Marchetti Russo
  Navarro Quintero Salazar Petrov Sokolov Volkov Lindgren Halvorsen Nygaard`);
export const MEDIUM = list(`
  Achterby Aldercrest Amberholt Arkwelle Arrowby Atterwold Balcombe Barrowmere Bartolane Beckenridge Bellamonte Berrivale Blythewood Bolderstone
  Bramblewick Brannoch Briarcombe Broadwick Bucklestone Burrowdale Calloweth Candlewick Cardovan Chalfonte Cheswicke Cinderford Clairmonde Cormorane
  Cresswold Dalwhinnie Darrowby Demarchand Donnybrook Dovercourte Draketon Dunwoodie Ebberstone Edevane Emberley Esterhazo Fernley Flintlocke
  Fontanelle Foxborough Gatewynd Gildersleeve Glasswright Goldenthal Gravenor Hammersley Harkaway Hartigane Haverstock Hazelrigg Highbourne Honeycutter
  Huckstable Ironmonger Isherwood Jarrowby Jellicoe Kestrelman Kilbracken Kipperly Lamberthorne Laverstoke Lovelorne Lutterworth Mallorane Mandeville
  Marlinspike Merrowdown Montclaire Mulgravine Netherfield Orchardson Osterhaut Palisade Peppercorn Petrovane Pickersgill Plumtree Quartermaine
  Quennell Rainscourt Redfearne Rillington Rosenthorne Rutherglen Satterwaite Sevenoaks Shackleforth Sherringham Skeffington Somersby Spindlewood
  Stonebridge Swiftwater Tanglewood Tavistock Templecombe Thistlewood Tidewater Treadgold Trelawney Tunstalle Turnbuckle Twelvetrees Ullathorne
  Valderrano Vellacott Verholt Vintersen Westmacott Whistlecroft Windermere Winterbourne Wolverstone Woodcockle Wraxall Yellowley Yewdale Zabriskane
  Zimmerlund Okonrae Vandermeel Castellory Brightmoor Tolliverson Pemberwick Ashgrove Dunmarrow Fenwicke Galbreathe Iverdale Jessamine Kettleburn
  Northrupe Oyelarin Pellegrave Quillfeather Ravensholt Thackerley Umberfield Vostrikova Wintersmere Yarborne Zellwinger Abernale Cobblestone Eastmarch
  Farrowgate Greymantle Hollinswood Inglefort Juniperro Kingsbarrow Larkspurr Mossgrove Nightwell Oakenshaw Pinecroft Rookwoode Silverlake Underhall
  Wrenfield`);
export const LONG = list(`
  Balcombe-Rae Carrington-Bae Grantham-Obi Hallowell-Diaz Mountjoy-Abe Sandoval-Crane Wellington-Ash Wyndham-Soto Paddington-Roe Hargrave-Lowe
  Holloway-Reyes Lockridge-Vale Marchbanks-Ito Standish-Cole Birchwood-Osei Drumheller-Fox Thornbury-Amadi`);
