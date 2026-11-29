// Country → international dialling code, and how many digits a number has
// after each code — shared by signup, Become a Partner and Agency Management.

export const COUNTRY_PHONE_CODE = {
  "Afghanistan":"+93","Albania":"+355","Algeria":"+213","Andorra":"+376",
  "Angola":"+244","Antigua and Barbuda":"+1268","Argentina":"+54","Armenia":"+374",
  "Australia":"+61","Austria":"+43","Azerbaijan":"+994","Bahamas":"+1242",
  "Bahrain":"+973","Bangladesh":"+880","Barbados":"+1246","Belarus":"+375",
  "Belgium":"+32","Belize":"+501","Benin":"+229","Bhutan":"+975","Bolivia":"+591",
  "Bosnia and Herzegovina":"+387","Botswana":"+267","Brazil":"+55","Brunei":"+673",
  "Bulgaria":"+359","Burkina Faso":"+226","Burundi":"+257","Cabo Verde":"+238",
  "Cambodia":"+855","Cameroon":"+237","Canada":"+1","Central African Republic":"+236",
  "Chad":"+235","Chile":"+56","China":"+86","Colombia":"+57","Comoros":"+269",
  "Congo":"+242","Costa Rica":"+506","Croatia":"+385","Cuba":"+53","Cyprus":"+357",
  "Czech Republic":"+420","Denmark":"+45","Djibouti":"+253","Dominica":"+1767",
  "Dominican Republic":"+1809","Ecuador":"+593","Egypt":"+20","El Salvador":"+503",
  "Equatorial Guinea":"+240","Eritrea":"+291","Estonia":"+372","Eswatini":"+268",
  "Ethiopia":"+251","Fiji":"+679","Finland":"+358","France":"+33","Gabon":"+241",
  "Gambia":"+220","Georgia":"+995","Germany":"+49","Ghana":"+233","Greece":"+30",
  "Grenada":"+1473","Guatemala":"+502","Guinea":"+224","Guinea-Bissau":"+245",
  "Guyana":"+592","Haiti":"+509","Honduras":"+504","Hungary":"+36","Iceland":"+354",
  "India":"+91","Indonesia":"+62","Iran":"+98","Iraq":"+964","Ireland":"+353",
  "Israel":"+972","Italy":"+39","Jamaica":"+1876","Japan":"+81","Jordan":"+962",
  "Kazakhstan":"+7","Kenya":"+254","Kiribati":"+686","Kuwait":"+965",
  "Kyrgyzstan":"+996","Laos":"+856","Latvia":"+371","Lebanon":"+961","Lesotho":"+266",
  "Liberia":"+231","Libya":"+218","Liechtenstein":"+423","Lithuania":"+370",
  "Luxembourg":"+352","Madagascar":"+261","Malawi":"+265","Malaysia":"+60",
  "Maldives":"+960","Mali":"+223","Malta":"+356","Marshall Islands":"+692",
  "Mauritania":"+222","Mauritius":"+230","Mexico":"+52","Micronesia":"+691",
  "Moldova":"+373","Monaco":"+377","Mongolia":"+976","Montenegro":"+382",
  "Morocco":"+212","Mozambique":"+258","Myanmar":"+95","Namibia":"+264",
  "Nauru":"+674","Nepal":"+977","Netherlands":"+31","New Zealand":"+64",
  "Nicaragua":"+505","Niger":"+227","Nigeria":"+234","North Korea":"+850",
  "North Macedonia":"+389","Norway":"+47","Oman":"+968","Pakistan":"+92",
  "Palau":"+680","Palestine":"+970","Panama":"+507","Papua New Guinea":"+675",
  "Paraguay":"+595","Peru":"+51","Philippines":"+63","Poland":"+48","Portugal":"+351",
  "Qatar":"+974","Romania":"+40","Russia":"+7","Rwanda":"+250",
  "Saint Kitts and Nevis":"+1869","Saint Lucia":"+1758",
  "Saint Vincent and the Grenadines":"+1784","Samoa":"+685","San Marino":"+378",
  "Sao Tome and Principe":"+239","Saudi Arabia":"+966","Senegal":"+221",
  "Serbia":"+381","Seychelles":"+248","Sierra Leone":"+232","Singapore":"+65",
  "Slovakia":"+421","Slovenia":"+386","Solomon Islands":"+677","Somalia":"+252",
  "South Africa":"+27","South Korea":"+82","South Sudan":"+211","Spain":"+34",
  "Sri Lanka":"+94","Sudan":"+249","Suriname":"+597","Sweden":"+46",
  "Switzerland":"+41","Syria":"+963","Taiwan":"+886","Tajikistan":"+992",
  "Tanzania":"+255","Thailand":"+66","Timor-Leste":"+670","Togo":"+228",
  "Tonga":"+676","Trinidad and Tobago":"+1868","Tunisia":"+216","Turkey":"+90",
  "Turkmenistan":"+993","Tuvalu":"+688","Uganda":"+256","Ukraine":"+380",
  "United Arab Emirates":"+971","United Kingdom":"+44","United States":"+1",
  "Uruguay":"+598","Uzbekistan":"+998","Vanuatu":"+678","Vatican City":"+379",
  "Venezuela":"+58","Vietnam":"+84","Yemen":"+967","Zambia":"+260","Zimbabwe":"+263",
};

// Dialling code (digits only) → digits in the number after that code
export const CC_DIGITS = {
  "1":10,"7":10,"20":10,"27":9,"30":10,"31":9,"32":9,"33":9,"34":9,
  "36":9,"39":10,"40":10,"41":9,"43":10,"44":10,"45":8,"46":9,"47":8,
  "48":9,"49":11,"51":9,"52":10,"54":10,"55":11,"56":9,"57":10,"58":10,
  "60":9,"61":9,"62":10,"63":10,"64":9,"65":8,"66":9,"81":10,"82":10,
  "84":9,"86":11,"90":10,"91":10,"92":10,"93":9,"94":9,"95":9,"98":10,
  "212":9,"213":9,"216":8,"218":9,"234":10,"249":9,"251":9,"254":9,
  "255":9,"256":9,"260":9,"263":9,"351":9,"352":9,"353":9,"355":9,
  "356":8,"357":8,"358":9,"359":9,"370":8,"371":8,"372":7,"380":9,
  "381":9,"385":9,"386":8,"387":8,"420":9,"421":9,"880":10,"886":9,
  "960":7,"961":8,"962":9,"963":9,"964":10,"965":8,"966":9,"967":9,
  "968":8,"970":9,"971":9,"972":9,"973":8,"974":8,"977":10,"994":9,
  "995":9,"996":9,"998":9,
};

const DIAL_CODES = Object.values(COUNTRY_PHONE_CODE).map((code) => code.replace("+", ""));

/** How many digits a number needs after `dialCode` ("+20" → 10), or null when unknown. */
export function localDigitsFor(dialCode) {
  const dial = String(dialCode || "").replace(/\D/g, "");
  for (const len of [3, 2, 1]) {
    const code = dial.slice(0, len);
    if (CC_DIGITS[code] !== undefined && dial.length >= code.length) {
      const expected = CC_DIGITS[code] - (dial.length - code.length);
      return expected > 0 ? expected : null;
    }
  }
  return null;
}

/** Split a stored "+20 1001234567" into { dialCode: "+20", local: "1001234567" }. */
export function splitPhone(value) {
  const text = String(value || "").trim();
  const digits = text.replace(/\D/g, "");
  if (!text.startsWith("+") || !digits) return { dialCode: "", local: digits };
  const spaced = text.match(/^\+(\d{1,4})[\s-]+(.*)$/);
  if (spaced && DIAL_CODES.includes(spaced[1])) return { dialCode: `+${spaced[1]}`, local: spaced[2].replace(/\D/g, "") };
  for (const len of [4, 3, 2, 1]) {
    const code = digits.slice(0, len);
    if (DIAL_CODES.includes(code)) return { dialCode: `+${code}`, local: digits.slice(len) };
  }
  return { dialCode: "", local: digits };
}
