"""
Worldwide bank rules for partner payouts, from Stripe's own per-country bank
account formats (its Connect test bank numbers, docs.stripe.com/connect/testing).

The bank's country is read from the SWIFT/BIC (letters 5–6, e.g. HDFCINBB →
IN) and its usual currency suggested from COUNTRY_CURRENCY. Per country:

  routing  "swift"  Stripe identifies the bank by its SWIFT/BIC — the one the
                    partner already enters (Kenya, Korea, Philippines, Saudi …)
           "code"   a local bank code in the shape of Stripe's example (US
                    routing number, India IFSC, UK sort code, Thai / Vietnam /
                    Indonesia bank code …)
           "none"   the account number alone identifies it (IBAN in Europe and
                    the UAE, CLABE in Mexico, CBU in Argentina …)
  account  "iban" — the IBAN is the account number — or "local"

A country Stripe doesn't list falls back to IBAN (if it uses one) or a local
account number with an optional bank code; Stripe itself then says whether it
can pay there.
"""
import re
from typing import Optional

# Stripe's test bank account per country: (routing — None when there is none, account)
STRIPE_FORMATS = {
    "AE": (None, "AE070331234567890123456"), "AG": ("AAAAAGAGXYZ", "000123456789"),
    "AL": ("AAAAALTXXXX", "AL35202111090000000001234567"), "AM": ("AAAAAMNNXXX", "00001234567"),
    "AO": ("AAAAAOAOXXX", "AO06004400006729503010102"), "AR": (None, "0110000600000000000000"),
    "AT": (None, "AT611904300234573201"), "AU": ("110000", "000123456"),
    "AZ": ("123456-123456", "AZ77ADJE12345678901234567890"), "BA": ("AAAABABAXXX", "BA095520001234567812"),
    "BD": ("110000000", "0000123456789"), "BE": (None, "BE62510007547061"),
    "BG": (None, "BG80BNBG96611020345678"), "BH": ("AAAABHBMXYZ", "BH29BMAG1299123456BH00"),
    "BJ": (None, "BJ66BJ0610100100144390000769"), "BN": ("AAAABNBBXXX", "0000123456789"),
    "BO": (None, "000123456789"), "BR": ("110-0000", "0001234"), "BS": ("AAAABSNSXXX", "0001234"),
    "BT": ("AAAABTBTXXX", "0000123456789"), "BW": ("AAAABWBWXXX", "000123456789"),
    "CA": ("11000-000", "000123456789"), "CH": (None, "CH9300762011623852957"),
    "CI": (None, "CI93CI0080111301134291200589"), "CL": ("999", "000123456789"),
    "CO": ("999", "000123456789"), "CR": (None, "CR04010212367856709123"),
    "CY": (None, "CY17002001280000001200527600"), "CZ": (None, "CZ6508000000192000145399"),
    "DE": (None, "DE89370400440532013000"), "DK": (None, "DK5000400440116243"),
    "DO": ("999", "000123456789"), "DZ": ("AAAADZDZXXX", "00001234567890123456"),
    "EC": ("AAAAECE1XXX", "000123456789"), "EE": (None, "EE382200221020145685"),
    "EG": ("AAAAEGCCXXX", "EG800002000156789012345180002"), "ES": (None, "ES0700120345030000067890"),
    "ET": ("AAAAETETXXX", "0000000012345"), "FI": (None, "FI2112345600000785"),
    "FR": (None, "FR1420041010050500013M02606"), "GA": ("AAAAGAGAXXX", "00001234567890123456789"),
    "GB": ("108800", "00012345"), "GI": (None, "GI75NWBK000000007099453"),
    "GM": ("AAAAGMGMXYZ", "000123000456000789"), "GR": (None, "GR1601101250000000012300695"),
    "GT": ("AAAAGTGCXYZ", "GT82TRAJ01020000001210029690"), "GY": ("AAAAGYGGXYZ-00000000", "000123456789"),
    "HK": ("110-000", "000123-456"), "HR": (None, "HR7624020064583467589"),
    "HU": (None, "HU42117730161111101800000000"), "ID": ("000", "000123456789"),
    "IE": (None, "IE29AIBK93115212345678"), "IL": (None, "IL620108000000099999999"),
    "IN": ("HDFC0000261", "000123456789"), "IS": (None, "IS140159260076545510730339"),
    "IT": (None, "IT40S0542811101000000123456"), "JM": ("111-00000", "000123456789"),
    "JO": ("AAAAJOJOXXX", "JO32ABCJ0010123456789012345678"), "JP": ("1100000", "0001234"),
    "KE": ("TESTKENAXXX", "000123456789"), "KH": ("AAAAKHKHXXX", "000123456789"),
    "KR": ("SGSEKRSLXXX", "000123456789"), "KW": ("AAAAKWKWXYZ", "KW81CBKU0000000000001234560101"),
    "KZ": ("AAAAKZKZXXX", "KZ221251234567890123"), "LA": ("AAAALALAXXX", "000123456789"),
    "LC": ("AAAALCLCXYZ", "000123456789"), "LI": (None, "LI0508800636123378777"),
    "LK": (None, "0000012345"), "LT": (None, "LT121000011101001000"),
    "LU": (None, "LU280019400644750000"), "LV": (None, "LV80BANK0000435195001"),
    "MA": ("AAAAMAMAXXX", "MA64011519000001205000534921"), "MC": (None, "MC5810096180790123456789085"),
    "MD": ("AAAAMDMDXXX", "MD07AG123456789012345678"), "MG": ("AAAAMGMGXXX", "MG4800005000011234567890123"),
    "MK": ("AAAAMK2XXXX", "MK49250120000058907"), "MN": ("AAAAMNUBXXX", "0002222001"),
    "MO": ("AAAAMOMXXXX", "0000000001234567897"), "MT": (None, "MT84MALT011000012345MTLCAST001S"),
    "MU": (None, "MU17BOMM0101101030300200000MUR"), "MX": (None, "000000001234567897"),
    "MY": ("TESTMYKLXXX", "000123456000"), "MZ": ("AAAAMZMXXXX", "001234567890123456789"),
    "NA": ("AAAANANXXYZ", "000123456789"), "NE": (None, "NE58NE0380100100130305000268"),
    "NG": ("AAAANGLAXXX", "1111111112"), "NL": (None, "NL39RABO0300065264"),
    "NO": (None, "NO9386011117947"), "NZ": (None, "1100000000000010"),
    "OM": ("AAAAOMOMXXX", "000123456789"), "PA": ("AAAAPAPAXXX", "000123456789"),
    "PE": (None, "99934500012345670024"), "PH": ("BCDEFGHI123", "01567890123456789"),
    "PK": ("AAAAPKKAXXX", "PK36SCBL0000001123456702"), "PL": (None, "PL61109010140000071219812874"),
    "PT": (None, "PT50000201231234567890154"), "PY": ("0", "0567890123456789"),
    "QA": ("AAAAQAQAXXX", "QA87CITI123456789012345678901"), "RO": (None, "RO49AAAA1B31007593840000"),
    "RS": ("TESTSERBXXX", "RS35105008123123123173"), "RW": ("AAAARWRWXXX", "000123456789"),
    "SA": ("RIBLSARIXXX", "SA4420000001234567891234"), "SE": (None, "SE3550000000054910000003"),
    "SG": ("1100-000", "000123456"), "SI": (None, "SI56263300012039086"),
    "SK": (None, "SK3112000000198742637541"), "SM": ("AAAASMSMXXX", "SM86U0322509800000000270100"),
    "SN": (None, "SN08SN0100152000048500003035"), "SV": ("AAAASVS1XXX", "SV44BCIE12345678901234567890"),
    "TH": ("999-0001", "000123456789"), "TN": (None, "TN5904018104004942712345"),
    "TR": (None, "TR320010009999901234567890"), "TT": ("99900001", "00567890123456789"),
    "TW": ("AAAATWTXXXX", "0001234567"), "TZ": ("AAAATZTXXXX", "0000123456789"),
    "US": ("110000000", "000123456789"), "UY": ("999", "000123456789"),
    "UZ": (None, "99934500012345670024"), "VN": ("01101100", "000123456789"),
    "ZA": ("ZAZAZAZAXXX", "000001234"),
}

# Stripe Connect's cross-border payouts region: a platform in one of these
# countries (iCruise's is in the US) can pay connected accounts in any of
# them — under the "full" service agreement only
# (docs.stripe.com/connect/cross-border-payouts)
CONNECT_CROSS_BORDER = frozenset({
    "US", "GB", "CA", "CH",
    # EEA
    "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT",
    "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE", "IS", "LI", "NO",
})

# Countries that use IBANs (for countries Stripe doesn't list)
IBAN_COUNTRIES = {
    "AD", "AE", "AL", "AT", "AZ", "BA", "BE", "BG", "BH", "BR", "BY", "CH", "CR", "CY", "CZ", "DE",
    "DK", "DO", "EE", "EG", "ES", "FI", "FO", "FR", "GE", "GI", "GL", "GR", "GT", "HR", "HU", "IE",
    "IL", "IQ", "IS", "IT", "JO", "KW", "KZ", "LB", "LC", "LI", "LT", "LU", "LV", "MC", "MD", "ME",
    "MK", "MR", "MT", "MU", "NL", "NO", "PK", "PL", "PS", "PT", "QA", "RO", "RS", "SA", "SC", "SE",
    "SI", "SK", "SM", "ST", "SV", "TL", "TN", "TR", "UA", "VA", "VG", "XK",
}

# Each country's usual currency (ISO 3166 → ISO 4217)
COUNTRY_CURRENCY = dict(pair.split(":") for pair in """
AD:EUR AE:AED AF:AFN AG:XCD AI:XCD AL:ALL AM:AMD AO:AOA AR:ARS AS:USD AT:EUR AU:AUD AW:AWG AX:EUR AZ:AZN
BA:BAM BB:BBD BD:BDT BE:EUR BF:XOF BG:EUR BH:BHD BI:BIF BJ:XOF BL:EUR BM:BMD BN:BND BO:BOB BQ:USD BR:BRL
BS:BSD BT:BTN BV:NOK BW:BWP BY:BYN BZ:BZD CA:CAD CC:AUD CD:CDF CF:XAF CG:XAF CH:CHF CI:XOF CK:NZD CL:CLP
CM:XAF CN:CNY CO:COP CR:CRC CU:CUP CV:CVE CW:ANG CX:AUD CY:EUR CZ:CZK DE:EUR DJ:DJF DK:DKK DM:XCD DO:DOP
DZ:DZD EC:USD EE:EUR EG:EGP EH:MAD ER:ERN ES:EUR ET:ETB FI:EUR FJ:FJD FK:FKP FM:USD FO:DKK FR:EUR GA:XAF
GB:GBP GD:XCD GE:GEL GF:EUR GG:GBP GH:GHS GI:GIP GL:DKK GM:GMD GN:GNF GP:EUR GQ:XAF GR:EUR GS:GBP GT:GTQ
GU:USD GW:XOF GY:GYD HK:HKD HM:AUD HN:HNL HR:EUR HT:HTG HU:HUF ID:IDR IE:EUR IL:ILS IM:GBP IN:INR IO:USD
IQ:IQD IR:IRR IS:ISK IT:EUR JE:GBP JM:JMD JO:JOD JP:JPY KE:KES KG:KGS KH:KHR KI:AUD KM:KMF KN:XCD KP:KPW
KR:KRW KW:KWD KY:KYD KZ:KZT LA:LAK LB:LBP LC:XCD LI:CHF LK:LKR LR:LRD LS:LSL LT:EUR LU:EUR LV:EUR LY:LYD
MA:MAD MC:EUR MD:MDL ME:EUR MF:EUR MG:MGA MH:USD MK:MKD ML:XOF MM:MMK MN:MNT MO:MOP MP:USD MQ:EUR MR:MRU
MS:XCD MT:EUR MU:MUR MV:MVR MW:MWK MX:MXN MY:MYR MZ:MZN NA:NAD NC:XPF NE:XOF NF:AUD NG:NGN NI:NIO NL:EUR
NO:NOK NP:NPR NR:AUD NU:NZD NZ:NZD OM:OMR PA:USD PE:PEN PF:XPF PG:PGK PH:PHP PK:PKR PL:PLN PM:EUR PN:NZD
PR:USD PS:ILS PT:EUR PW:USD PY:PYG QA:QAR RE:EUR RO:RON RS:RSD RU:RUB RW:RWF SA:SAR SB:SBD SC:SCR SD:SDG
SE:SEK SG:SGD SH:SHP SI:EUR SJ:NOK SK:EUR SL:SLE SM:EUR SN:XOF SO:SOS SR:SRD SS:SSP ST:STN SV:USD SX:ANG
SY:SYP SZ:SZL TC:USD TD:XAF TF:EUR TG:XOF TH:THB TJ:TJS TK:NZD TL:USD TM:TMT TN:TND TO:TOP TR:TRY TT:TTD
TV:AUD TW:TWD TZ:TZS UA:UAH UG:UGX UM:USD US:USD UY:UYU UZ:UZS VA:EUR VC:XCD VE:VES VG:USD VI:USD VN:VND
VU:VUV WF:XPF WS:WST XK:EUR YE:YER YT:EUR ZA:ZAR ZM:ZMW ZW:USD
""".split())

CURRENCIES = sorted(set(COUNTRY_CURRENCY.values()))

# Names for well-known local bank codes (anything else: "Bank code")
_CODE_LABELS = {
    "US": "Routing number", "IN": "IFSC code", "GB": "Sort code", "AU": "BSB", "CA": "Transit & institution number",
    "HK": "Clearing & branch code", "SG": "Bank & branch code", "JP": "Bank & branch code", "TH": "Bank & branch code",
    "BR": "Bank & branch code", "JM": "Bank & branch code", "TT": "Bank & branch code", "BD": "Routing number",
}

_SWIFT = re.compile(r"^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$")
_IBAN = re.compile(r"^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$")
_IFSC = re.compile(r"^[A-Z]{4}0[A-Z0-9]{6}$")
_LOCAL_ACCOUNT = re.compile(r"^[A-Z0-9-]{4,34}$")
_LOOSE_CODE = re.compile(r"^[A-Z0-9]{1,34}$")


def normalize(value) -> str:
    return re.sub(r"[\s-]", "", str(value or "")).upper()


def country_from_swift(swift_bic) -> Optional[str]:
    code = str(swift_bic or "").strip().upper()
    return code[4:6] if len(code) >= 6 and code[4:6].isalpha() else None


def _groups(example: Optional[str]) -> Optional[list]:
    """Digit groups of a numeric example ("999-0001" → [3, 4]); None otherwise."""
    if not example or not re.fullmatch(r"[0-9-]+", example) or len(normalize(example)) < 3:
        return None
    return [len(g) for g in example.split("-")]


def rules(country) -> dict:
    """How a bank account in `country` is identified — for the form and Stripe."""
    country = (country or "").upper()
    listed = STRIPE_FORMATS.get(country)
    if listed:
        routing_example, account_example = listed
        account = "iban" if _IBAN.match(account_example) else "local"
        if routing_example is None:
            routing = "none"
        elif _SWIFT.match(routing_example):
            routing = "swift"
        else:
            routing = "code"
        required = True
    else:
        routing_example, account_example = None, None
        account = "iban" if country in IBAN_COUNTRIES else "local"
        routing, required = ("none", False) if account == "iban" else ("code", False)
    label = _CODE_LABELS.get(country, "Bank code") if routing == "code" and required else \
        "Bank / branch code" if routing == "code" else "Bank code"
    groups = _groups(routing_example) if routing == "code" else None
    if country == "IN":
        pattern, hint = _IFSC.pattern, "IFSC code must be 11 characters, e.g. HDFC0000261."
    elif groups:
        pattern = rf"^\d{{{sum(groups)}}}$"
        hint = f"{label} must be {sum(groups)} digits, e.g. {routing_example}."
    else:
        pattern, hint = _LOOSE_CODE.pattern, f"{label} can only use letters and digits."
    return {
        "country": country,
        "currency": COUNTRY_CURRENCY.get(country),
        "stripe_listed": bool(listed),
        "account": account,
        "account_label": "IBAN" if account == "iban" else "Account number",
        "account_example": account_example,
        "routing": routing,
        "routing_required": routing == "code" and required,
        "routing_label": label,
        "routing_example": routing_example,
        "routing_pattern": pattern,
        "routing_hint": hint,
    }


def code_label(country) -> str:
    r = rules(country)
    return "SWIFT / BIC" if r["routing"] == "swift" else r["routing_label"]


def code_error(country, value) -> Optional[str]:
    """Why this bank code can't be used for an account in `country` (None: fine)."""
    r = rules(country)
    if r["routing"] != "code":
        return None
    code = normalize(value)
    if not code:
        return f"{r['routing_label']} is required for a bank in this country." if r["routing_required"] else None
    return None if re.fullmatch(r["routing_pattern"], code) else r["routing_hint"]


def _iban_checksum_ok(iban: str) -> bool:
    moved = iban[4:] + iban[:4]
    digits = "".join(str(int(ch, 36)) for ch in moved)
    return int(digits) % 97 == 1


def iban_error(country, iban: str) -> Optional[str]:
    if not _IBAN.match(iban):
        example = rules(country)["account_example"] or "AE070331234567890123456"
        return f"Enter a valid IBAN, e.g. {example}."
    if iban[:2] != (country or "").upper():
        return f"This IBAN is for {iban[:2]}, but the SWIFT/BIC bank is in {(country or '').upper()}."
    if not _iban_checksum_ok(iban):
        return "This IBAN's check digits are wrong — please check it again."
    return None


def account_error(country, value) -> Optional[str]:
    """Why this account number / IBAN can't be used in `country` (None: fine)."""
    r = rules(country)
    if r["account"] == "iban":
        return iban_error(country, normalize(value))
    number = re.sub(r"\s", "", str(value or "")).upper()
    if not _LOCAL_ACCOUNT.match(number):
        return "Account number must be 4–34 letters or digits."
    return None


def known_currency(code) -> bool:
    return str(code or "").upper() in CURRENCIES


def stripe_routing(country, bank_code, swift_bic, test_mode: bool = False) -> Optional[str]:
    """The routing number Stripe expects for this bank (None: none)."""
    r = rules(country)
    if r["routing"] == "swift":
        # Stripe's test mode only knows its own test bank identifiers
        return r["routing_example"] if test_mode else normalize(swift_bic)
    if r["routing"] == "code":
        code = normalize(bank_code)
        if not code:
            return None
        groups = _groups(r["routing_example"])
        if groups and len(code) == sum(groups):   # shaped like Stripe's example, e.g. 999-0001
            parts, i = [], 0
            for size in groups:
                parts.append(code[i:i + size])
                i += size
            return "-".join(parts)
        return code
    return None


def stripe_account_number(country, account_number, bank_code=None) -> str:
    """The account number Stripe expects: the IBAN where one is used."""
    if rules(country)["account"] == "iban":
        number = normalize(account_number)
        if _IBAN.match(number) and number[:2] == (country or "").upper():
            return number
        legacy = normalize(bank_code)   # accounts saved when the IBAN had its own field
        return legacy if _IBAN.match(legacy) else number
    return re.sub(r"\s", "", str(account_number or "")).upper()


def rules_payload(test_mode: bool = False) -> dict:
    """Every country's rules for the partner bank form."""
    return {
        "stripe_test_mode": test_mode,
        "currencies": CURRENCIES,
        "countries": {country: rules(country) for country in sorted(COUNTRY_CURRENCY)},
    }
