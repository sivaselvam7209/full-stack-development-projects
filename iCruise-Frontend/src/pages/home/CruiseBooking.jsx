import { useState, useEffect, useRef, useCallback } from "react";
import { useTranslation } from "react-i18next";
import bookingCruiseImg from "../../assets/StartExplore_viewDetails.png";
import PaymentFlow from "../../components/generateItenarary/PaymentFlow";
import ImageCarousel from "../../components/ImageCarousel";
import { SailingClosedNote, SailingDatesPanel } from "../../components/explore/SailingInfo";
import { bookingClosesOn, canBookSailing, daysBetween, formatDay, sailingStatus } from "../../utils/sailingDates";
import CabinSeatPicker from "../../components/seatmap/CabinSeatPicker";
import { useMultiInventoryHold } from "../../hooks/useMultiInventoryHold";
import { getHoldToken, releaseAllHolds } from "../../utils/cabinInventory";
import PriceBreakdown from "@/components/PriceBreakdown";
import { computeBookingPrice } from "@/utils/bookingPrice";
import { childFareAdultProblem, childFaresOf, childFareText, hasChildFares } from "@/utils/childFares";
import { emailProblem, sanitizeEmail } from "@/utils/emailDomains";

// Cruise name/badge/location Arabic overrides come from the DB's *_ar columns
// (auto-translated on create/update) — fall back to English if not translated yet.
const arField = (isAr, en, ar) => (isAr && ar ? ar : en);

// Cabin type names are a small, mostly-fixed vocabulary (Standard/Deluxe/Suite) —
// translate the common ones; a partner's custom cabin name falls back to English.
const AR_CABIN_TYPE = { Standard: "قياسي", Deluxe: "ديلوكس", Suite: "جناح" };
const arCabinName = (isAr, name) => (isAr ? (AR_CABIN_TYPE[name] || name) : name);

const BASE = import.meta.env.VITE_API_BASE_URL || "";
const API  = BASE.replace(/\/+$/, "");

const MAX_PASSENGERS = 15;
const PASSENGER_OPTIONS = Array.from({ length: MAX_PASSENGERS }, (_, i) => i + 1);

const COUNTRY_CODES = [
  { code: "+20",  country: "Egypt", country_ar: "مصر"                      },
  { code: "+1",   country: "USA / Canada", country_ar: "الولايات المتحدة الأمريكية / كندا"               },
  { code: "+44",  country: "United Kingdom", country_ar: "المملكة المتحدة"             },
  { code: "+49",  country: "Germany", country_ar: "ألمانيا"                    },
  { code: "+33",  country: "France", country_ar: "فرنسا"                     },
  { code: "+39",  country: "Italy", country_ar: "إيطاليا"                      },
  { code: "+34",  country: "Spain", country_ar: "إسبانيا"                      },
  { code: "+971", country: "UAE", country_ar: "الإمارات العربية المتحدة"                        },
  { code: "+966", country: "Saudi Arabia", country_ar: "المملكة العربية السعودية"               },
  { code: "+91",  country: "India", country_ar: "الهند"                      },
  { code: "+86",  country: "China", country_ar: "الصين"                      },
  { code: "+7",   country: "Russia / Kazakhstan", country_ar: "روسيا / كازاخستان"        },
  { code: "+55",  country: "Brazil", country_ar: "البرازيل"                     },
  { code: "+61",  country: "Australia", country_ar: "أستراليا"                  },
  { code: "+81",  country: "Japan", country_ar: "اليابان"                      },
  { code: "+82",  country: "South Korea", country_ar: "كوريا الجنوبية"                },
  { code: "+90",  country: "Turkey", country_ar: "ديك رومى"                     },
  { code: "+212", country: "Morocco", country_ar: "المغرب"                    },
  { code: "+961", country: "Lebanon", country_ar: "لبنان"                    },
  { code: "+964", country: "Iraq", country_ar: "العراق"                       },
  { code: "+92",  country: "Pakistan", country_ar: "باكستان"                   },
  { code: "+93",  country: "Afghanistan", country_ar: "أفغانستان"                },
  { code: "+355", country: "Albania", country_ar: "ألبانيا"                    },
  { code: "+213", country: "Algeria", country_ar: "الجزائر"                    },
  { code: "+376", country: "Andorra", country_ar: "أندورا"                    },
  { code: "+244", country: "Angola", country_ar: "أنغولا"                     },
  { code: "+1-264", country: "Anguilla", country_ar: "أنغيلا"                 },
  { code: "+1-268", country: "Antigua & Barbuda", country_ar: "أنتيغوا وبربودا"        },
  { code: "+54",  country: "Argentina", country_ar: "الأرجنتين"                  },
  { code: "+374", country: "Armenia", country_ar: "أرمينيا"                    },
  { code: "+297", country: "Aruba", country_ar: "أروبا"                      },
  { code: "+994", country: "Azerbaijan", country_ar: "أذربيجان"                 },
  { code: "+1-242", country: "Bahamas", country_ar: "جزر البهاما"                  },
  { code: "+973", country: "Bahrain", country_ar: "البحرين"                    },
  { code: "+880", country: "Bangladesh", country_ar: "بنغلاديش"                 },
  { code: "+1-246", country: "Barbados", country_ar: "بربادوس"                 },
  { code: "+375", country: "Belarus", country_ar: "بيلاروسيا"                    },
  { code: "+32",  country: "Belgium", country_ar: "بلجيكا"                    },
  { code: "+501", country: "Belize", country_ar: "بليز"                     },
  { code: "+229", country: "Benin", country_ar: "بنين"                      },
  { code: "+1-441", country: "Bermuda", country_ar: "برمودا"                  },
  { code: "+975", country: "Bhutan", country_ar: "بوتان"                     },
  { code: "+591", country: "Bolivia", country_ar: "بوليفيا"                    },
  { code: "+387", country: "Bosnia & Herzegovina", country_ar: "البوسنة والهرسك"       },
  { code: "+267", country: "Botswana", country_ar: "بوتسوانا"                   },
  { code: "+673", country: "Brunei", country_ar: "بروناي"                     },
  { code: "+359", country: "Bulgaria", country_ar: "بلغاريا"                   },
  { code: "+226", country: "Burkina Faso", country_ar: "بوركينا فاسو"               },
  { code: "+257", country: "Burundi", country_ar: "بوروندي"                    },
  { code: "+855", country: "Cambodia", country_ar: "كمبوديا"                   },
  { code: "+237", country: "Cameroon", country_ar: "الكاميرون"                   },
  { code: "+238", country: "Cape Verde", country_ar: "الرأس الأخضر"                 },
  { code: "+1-345", country: "Cayman Islands", country_ar: "جزر كايمان"           },
  { code: "+236", country: "Central African Republic", country_ar: "جمهورية أفريقيا الوسطى"   },
  { code: "+235", country: "Chad", country_ar: "تشاد"                       },
  { code: "+56",  country: "Chile", country_ar: "شيلي"                      },
  { code: "+57",  country: "Colombia", country_ar: "كولومبيا"                   },
  { code: "+269", country: "Comoros", country_ar: "جزر القمر"                    },
  { code: "+242", country: "Congo (Republic)", country_ar: "الكونغو (الجمهورية)"           },
  { code: "+243", country: "Congo (DR)", country_ar: "الكونغو (الجمهورية الديمقراطية)"                 },
  { code: "+682", country: "Cook Islands", country_ar: "جزر كوك"               },
  { code: "+506", country: "Costa Rica", country_ar: "كوستاريكا"                 },
  { code: "+385", country: "Croatia", country_ar: "كرواتيا"                    },
  { code: "+53",  country: "Cuba", country_ar: "كوبا"                       },
  { code: "+599", country: "Curaçao", country_ar: "كوراساو"                    },
  { code: "+357", country: "Cyprus", country_ar: "قبرص"                     },
  { code: "+420", country: "Czech Republic", country_ar: "الجمهورية التشيكية"             },
  { code: "+45",  country: "Denmark", country_ar: "الدنمارك"                    },
  { code: "+253", country: "Djibouti", country_ar: "جيبوتي"                   },
  { code: "+1-767", country: "Dominica", country_ar: "دومينيكا"                 },
  { code: "+1-809", country: "Dominican Republic", country_ar: "جمهورية الدومينيكان"       },
  { code: "+670", country: "East Timor", country_ar: "تيمور الشرقية"                 },
  { code: "+593", country: "Ecuador", country_ar: "الاكوادور"                    },
  { code: "+503", country: "El Salvador", country_ar: "السلفادور"                },
  { code: "+240", country: "Equatorial Guinea", country_ar: "غينيا الاستوائية"          },
  { code: "+291", country: "Eritrea", country_ar: "إريتريا"                    },
  { code: "+372", country: "Estonia", country_ar: "إستونيا"                    },
  { code: "+268", country: "Eswatini (Swaziland)", country_ar: "إيسواتيني (سوازيلاند)"       },
  { code: "+251", country: "Ethiopia", country_ar: "أثيوبيا"                   },
  { code: "+298", country: "Faroe Islands", country_ar: "جزر فارو"              },
  { code: "+679", country: "Fiji", country_ar: "فيجي"                       },
  { code: "+358", country: "Finland", country_ar: "فنلندا"                    },
  { code: "+241", country: "Gabon", country_ar: "الجابون"                      },
  { code: "+220", country: "Gambia", country_ar: "غامبيا"                     },
  { code: "+995", country: "Georgia", country_ar: "جورجيا"                    },
  { code: "+233", country: "Ghana", country_ar: "غانا"                      },
  { code: "+350", country: "Gibraltar", country_ar: "جبل طارق"                  },
  { code: "+30",  country: "Greece", country_ar: "اليونان"                     },
  { code: "+299", country: "Greenland", country_ar: "جرينلاند"                  },
  { code: "+1-473", country: "Grenada", country_ar: "غرينادا"                  },
  { code: "+590", country: "Guadeloupe", country_ar: "جوادلوب"                 },
  { code: "+1-671", country: "Guam", country_ar: "غوام"                     },
  { code: "+502", country: "Guatemala", country_ar: "غواتيمالا"                  },
  { code: "+224", country: "Guinea", country_ar: "غينيا"                     },
  { code: "+245", country: "Guinea-Bissau", country_ar: "غينيا بيساو"              },
  { code: "+592", country: "Guyana", country_ar: "غيانا"                     },
  { code: "+509", country: "Haiti", country_ar: "هايتي"                      },
  { code: "+504", country: "Honduras", country_ar: "هندوراس"                   },
  { code: "+852", country: "Hong Kong", country_ar: "هونج كونج"                  },
  { code: "+36",  country: "Hungary", country_ar: "هنغاريا"                    },
  { code: "+354", country: "Iceland", country_ar: "أيسلندا"                    },
  { code: "+62",  country: "Indonesia", country_ar: "أندونيسيا"                  },
  { code: "+98",  country: "Iran", country_ar: "إيران"                       },
  { code: "+353", country: "Ireland", country_ar: "أيرلندا"                    },
  { code: "+972", country: "Israel", country_ar: "إسرائيل"                     },
  { code: "+225", country: "Ivory Coast", country_ar: "ساحل العاج"                },
  { code: "+1-876", country: "Jamaica", country_ar: "جامايكا"                  },
  { code: "+962", country: "Jordan", country_ar: "الأردن"                     },
  { code: "+254", country: "Kenya", country_ar: "كينيا"                      },
  { code: "+686", country: "Kiribati", country_ar: "كيريباتي"                   },
  { code: "+965", country: "Kuwait", country_ar: "الكويت"                     },
  { code: "+996", country: "Kyrgyzstan", country_ar: "قيرغيزستان"                 },
  { code: "+856", country: "Laos", country_ar: "لاوس"                       },
  { code: "+371", country: "Latvia", country_ar: "لاتفيا"                     },
  { code: "+266", country: "Lesotho", country_ar: "ليسوتو"                    },
  { code: "+231", country: "Liberia", country_ar: "ليبيريا"                    },
  { code: "+218", country: "Libya", country_ar: "ليبيا"                      },
  { code: "+423", country: "Liechtenstein", country_ar: "ليختنشتاين"              },
  { code: "+370", country: "Lithuania", country_ar: "ليتوانيا"                  },
  { code: "+352", country: "Luxembourg", country_ar: "لوكسمبورغ"                 },
  { code: "+853", country: "Macau", country_ar: "ماكاو"                      },
  { code: "+261", country: "Madagascar", country_ar: "مدغشقر"                 },
  { code: "+265", country: "Malawi", country_ar: "ملاوي"                     },
  { code: "+60",  country: "Malaysia", country_ar: "ماليزيا"                   },
  { code: "+960", country: "Maldives", country_ar: "جزر المالديف"                   },
  { code: "+223", country: "Mali", country_ar: "مالي"                       },
  { code: "+356", country: "Malta", country_ar: "مالطا"                      },
  { code: "+692", country: "Marshall Islands", country_ar: "جزر مارشال"           },
  { code: "+596", country: "Martinique", country_ar: "مارتينيك"                 },
  { code: "+222", country: "Mauritania", country_ar: "موريتانيا"                 },
  { code: "+230", country: "Mauritius", country_ar: "موريشيوس"                  },
  { code: "+262", country: "Mayotte / Réunion", country_ar: "مايوت / ريونيون"          },
  { code: "+52",  country: "Mexico", country_ar: "المكسيك"                     },
  { code: "+691", country: "Micronesia", country_ar: "ميكرونيزيا"                 },
  { code: "+373", country: "Moldova", country_ar: "مولدوفا"                    },
  { code: "+377", country: "Monaco", country_ar: "موناكو"                     },
  { code: "+976", country: "Mongolia", country_ar: "منغوليا"                   },
  { code: "+382", country: "Montenegro", country_ar: "الجبل الأسود"                 },
  { code: "+1-664", country: "Montserrat", country_ar: "مونتسيرات"               },
  { code: "+258", country: "Mozambique", country_ar: "موزمبيق"                 },
  { code: "+95",  country: "Myanmar", country_ar: "ميانمار"                    },
  { code: "+264", country: "Namibia", country_ar: "ناميبيا"                    },
  { code: "+674", country: "Nauru", country_ar: "ناورو"                      },
  { code: "+977", country: "Nepal", country_ar: "نيبال"                      },
  { code: "+31",  country: "Netherlands", country_ar: "هولندا"                },
  { code: "+64",  country: "New Zealand", country_ar: "نيوزيلندا"                },
  { code: "+505", country: "Nicaragua", country_ar: "نيكاراغوا"                  },
  { code: "+227", country: "Niger", country_ar: "النيجر"                      },
  { code: "+234", country: "Nigeria", country_ar: "نيجيريا"                    },
  { code: "+683", country: "Niue", country_ar: "نيوي"                       },
  { code: "+850", country: "North Korea", country_ar: "كوريا الشمالية"                },
  { code: "+389", country: "North Macedonia", country_ar: "مقدونيا الشمالية"            },
  { code: "+1-670", country: "Northern Mariana Islands", country_ar: "جزر ماريانا الشمالية" },
  { code: "+47",  country: "Norway", country_ar: "النرويج"                     },
  { code: "+968", country: "Oman", country_ar: "عمان"                       },
  { code: "+680", country: "Palau", country_ar: "بالاو"                      },
  { code: "+970", country: "Palestine", country_ar: "فلسطين"                  },
  { code: "+507", country: "Panama", country_ar: "بنما"                     },
  { code: "+675", country: "Papua New Guinea", country_ar: "بابوا غينيا الجديدة"           },
  { code: "+595", country: "Paraguay", country_ar: "باراجواي"                   },
  { code: "+51",  country: "Peru", country_ar: "بيرو"                       },
  { code: "+63",  country: "Philippines", country_ar: "فيلبيني"                },
  { code: "+48",  country: "Poland", country_ar: "بولندا"                     },
  { code: "+351", country: "Portugal", country_ar: "البرتغال"                   },
  { code: "+1-787", country: "Puerto Rico", country_ar: "بورتوريكو"              },
  { code: "+974", country: "Qatar", country_ar: "قطر"                      },
  { code: "+40",  country: "Romania", country_ar: "رومانيا"                    },
  { code: "+250", country: "Rwanda", country_ar: "رواندا"                     },
  { code: "+290", country: "Saint Helena", country_ar: "سانت هيلانة"               },
  { code: "+1-869", country: "Saint Kitts & Nevis", country_ar: "سانت كيتس ونيفيس"      },
  { code: "+1-758", country: "Saint Lucia", country_ar: "سانت لوسيا"              },
  { code: "+508", country: "Saint Pierre & Miquelon", country_ar: "سان بيير وميكلون"    },
  { code: "+1-784", country: "Saint Vincent & Grenadines", country_ar: "سانت فنسنت وجزر غرينادين" },
  { code: "+685", country: "Samoa", country_ar: "ساموا"                      },
  { code: "+378", country: "San Marino", country_ar: "سان مارينو"                 },
  { code: "+239", country: "São Tomé & Príncipe", country_ar: "ساو تومي وبرينسيبي"        },
  { code: "+221", country: "Senegal", country_ar: "السنغال"                    },
  { code: "+381", country: "Serbia", country_ar: "صربيا"                     },
  { code: "+248", country: "Seychelles", country_ar: "سيشيل"                 },
  { code: "+232", country: "Sierra Leone", country_ar: "سيراليون"               },
  { code: "+65",  country: "Singapore", country_ar: "سنغافورة"                  },
  { code: "+1-721", country: "Sint Maarten", country_ar: "سينت مارتن"             },
  { code: "+421", country: "Slovakia", country_ar: "سلوفاكيا"                   },
  { code: "+386", country: "Slovenia", country_ar: "سلوفينيا"                   },
  { code: "+677", country: "Solomon Islands", country_ar: "جزر سليمان"            },
  { code: "+252", country: "Somalia", country_ar: "الصومال"                    },
  { code: "+27",  country: "South Africa", country_ar: "جنوب أفريقيا"               },
  { code: "+211", country: "South Sudan", country_ar: "جنوب السودان"                },
  { code: "+94",  country: "Sri Lanka", country_ar: "سريلانكا"                  },
  { code: "+249", country: "Sudan", country_ar: "السودان"                      },
  { code: "+597", country: "Suriname", country_ar: "سورينام"                   },
  { code: "+46",  country: "Sweden", country_ar: "السويد"                     },
  { code: "+41",  country: "Switzerland", country_ar: "سويسرا"                },
  { code: "+963", country: "Syria", country_ar: "سوريا"                      },
  { code: "+886", country: "Taiwan", country_ar: "تايوان"                     },
  { code: "+992", country: "Tajikistan", country_ar: "طاجيكستان"                 },
  { code: "+255", country: "Tanzania", country_ar: "تنزانيا"                   },
  { code: "+66",  country: "Thailand", country_ar: "تايلاند"                   },
  { code: "+1-649", country: "Turks & Caicos", country_ar: "تركس وكايكوس"           },
  { code: "+228", country: "Togo", country_ar: "توغو"                       },
  { code: "+676", country: "Tonga", country_ar: "تونغا"                      },
  { code: "+1-868", country: "Trinidad & Tobago", country_ar: "ترينيداد وتوباغو"        },
  { code: "+216", country: "Tunisia", country_ar: "تونس"                    },
  { code: "+993", country: "Turkmenistan", country_ar: "تركمانستان"               },
  { code: "+688", country: "Tuvalu", country_ar: "توفالو"                     },
  { code: "+256", country: "Uganda", country_ar: "أوغندا"                     },
  { code: "+380", country: "Ukraine", country_ar: "أوكرانيا"                    },
  { code: "+598", country: "Uruguay", country_ar: "أوروغواي"                    },
  { code: "+1-340", country: "US Virgin Islands", country_ar: "جزر فيرجن الأمريكية"        },
  { code: "+998", country: "Uzbekistan", country_ar: "أوزبكستان"                 },
  { code: "+678", country: "Vanuatu", country_ar: "فانواتو"                    },
  { code: "+58",  country: "Venezuela", country_ar: "فنزويلا"                  },
  { code: "+84",  country: "Vietnam", country_ar: "فيتنام"                    },
  { code: "+681", country: "Wallis & Futuna", country_ar: "واليس وفوتونا"            },
  { code: "+967", country: "Yemen", country_ar: "اليمن"                      },
  { code: "+260", country: "Zambia", country_ar: "زامبيا"                     },
  { code: "+263", country: "Zimbabwe", country_ar: "زيمبابوي"                   },
];

// Expected local number digit count (excluding country code). Countries with variable
// length are omitted so they fall back to the 6-15 digit range check.
const PHONE_DIGIT_MAP = {
  "+20":  10,  // Egypt
  "+1":   10,  // USA / Canada
  "+44":  10,  // UK
  "+33":   9,  // France
  "+39":  10,  // Italy
  "+34":   9,  // Spain
  "+971":  9,  // UAE
  "+966":  9,  // Saudi Arabia
  "+91":  10,  // India
  "+86":  11,  // China
  "+7":   10,  // Russia / Kazakhstan
  "+55":  11,  // Brazil
  "+61":   9,  // Australia
  "+81":  10,  // Japan
  "+82":  10,  // South Korea
  "+90":  10,  // Turkey
  "+212":  9,  // Morocco
  "+962":  9,  // Jordan
  "+961":  8,  // Lebanon
  "+964": 10,  // Iraq
  "+92":  10,  // Pakistan
  "+93":   9,  // Afghanistan
  "+355":  9,  // Albania
  "+213":  9,  // Algeria
  "+54":  10,  // Argentina
  "+374":  8,  // Armenia
  "+994":  9,  // Azerbaijan
  "+973":  8,  // Bahrain
  "+880": 10,  // Bangladesh
  "+375":  9,  // Belarus
  "+32":   9,  // Belgium
  "+501":  7,  // Belize
  "+591":  8,  // Bolivia
  "+387":  8,  // Bosnia & Herzegovina
  "+267":  7,  // Botswana
  "+673":  7,  // Brunei
  "+359":  9,  // Bulgaria
  "+226":  8,  // Burkina Faso
  "+257":  8,  // Burundi
  "+855":  9,  // Cambodia
  "+237":  9,  // Cameroon
  "+56":   9,  // Chile
  "+57":  10,  // Colombia
  "+242":  9,  // Congo (Republic)
  "+243":  9,  // Congo (DR)
  "+506":  8,  // Costa Rica
  "+385":  9,  // Croatia
  "+53":   8,  // Cuba
  "+357":  8,  // Cyprus
  "+420":  9,  // Czech Republic
  "+45":   8,  // Denmark
  "+253":  8,  // Djibouti
  "+593":  9,  // Ecuador
  "+503":  8,  // El Salvador
  "+372":  8,  // Estonia
  "+251":  9,  // Ethiopia
  "+679":  7,  // Fiji
  "+358": 10,  // Finland
  "+241":  7,  // Gabon
  "+220":  7,  // Gambia
  "+995":  9,  // Georgia
  "+233":  9,  // Ghana
  "+30":  10,  // Greece
  "+502":  8,  // Guatemala
  "+224":  9,  // Guinea
  "+509":  8,  // Haiti
  "+504":  8,  // Honduras
  "+852":  8,  // Hong Kong
  "+36":   9,  // Hungary
  "+354":  7,  // Iceland
  "+62":  10,  // Indonesia
  "+98":  10,  // Iran
  "+353":  9,  // Ireland
  "+972":  9,  // Israel
  "+225":  9,  // Ivory Coast
  "+254":  9,  // Kenya
  "+965":  8,  // Kuwait
  "+996":  9,  // Kyrgyzstan
  "+856":  8,  // Laos
  "+371":  8,  // Latvia
  "+231":  7,  // Liberia
  "+218":  9,  // Libya
  "+370":  8,  // Lithuania
  "+352":  9,  // Luxembourg
  "+853":  8,  // Macau
  "+261":  9,  // Madagascar
  "+265":  9,  // Malawi
  "+60":   9,  // Malaysia
  "+960":  7,  // Maldives
  "+223":  8,  // Mali
  "+356":  8,  // Malta
  "+222":  8,  // Mauritania
  "+230":  8,  // Mauritius
  "+52":  10,  // Mexico
  "+373":  8,  // Moldova
  "+976":  8,  // Mongolia
  "+382":  8,  // Montenegro
  "+258":  9,  // Mozambique
  "+95":   9,  // Myanmar
  "+264":  9,  // Namibia
  "+977": 10,  // Nepal
  "+31":   9,  // Netherlands
  "+64":   9,  // New Zealand
  "+505":  8,  // Nicaragua
  "+227":  8,  // Niger
  "+234": 10,  // Nigeria
  "+47":   8,  // Norway
  "+968":  8,  // Oman
  "+970":  9,  // Palestine
  "+507":  8,  // Panama
  "+595":  9,  // Paraguay
  "+51":   9,  // Peru
  "+63":  10,  // Philippines
  "+48":   9,  // Poland
  "+351":  9,  // Portugal
  "+974":  8,  // Qatar
  "+40":  10,  // Romania
  "+250":  9,  // Rwanda
  "+221":  9,  // Senegal
  "+381":  9,  // Serbia
  "+248":  7,  // Seychelles
  "+232":  8,  // Sierra Leone
  "+65":   8,  // Singapore
  "+421":  9,  // Slovakia
  "+386":  8,  // Slovenia
  "+252":  8,  // Somalia
  "+27":   9,  // South Africa
  "+94":   9,  // Sri Lanka
  "+249":  9,  // Sudan
  "+46":   9,  // Sweden
  "+41":   9,  // Switzerland
  "+963":  9,  // Syria
  "+886":  9,  // Taiwan
  "+992":  9,  // Tajikistan
  "+255":  9,  // Tanzania
  "+66":   9,  // Thailand
  "+228":  8,  // Togo
  "+216":  8,  // Tunisia
  "+993":  8,  // Turkmenistan
  "+256":  9,  // Uganda
  "+380":  9,  // Ukraine
  "+598":  8,  // Uruguay
  "+998":  9,  // Uzbekistan
  "+58":  10,  // Venezuela
  "+84":   9,  // Vietnam
  "+967":  9,  // Yemen
  "+260":  9,  // Zambia
  "+263":  9,  // Zimbabwe
};

// Real-world passport-number length per country, keyed the same way as
// PHONE_DIGIT_MAP — [minLen, maxLen]. Most countries land in the 8–9
// alphanumeric-character range (ICAO standard); India's fixed 8-character
// format ("+91": [8, 8]) is the one the admin specifically called out.
// Any country code not listed here falls back to the generic [6, 9] ICAO
// range in validatePassportId rather than blocking the traveler outright.
const PASSPORT_LEN_MAP = {
  "+1":[8,9],"+7":[9,9],"+20":[9,9],"+27":[9,9],"+30":[8,9],"+31":[9,9],"+32":[8,9],
  "+33":[9,9],"+34":[9,9],"+36":[8,9],"+39":[9,9],"+40":[8,9],"+41":[8,9],"+43":[8,9],
  "+44":[9,9],"+45":[9,9],"+46":[8,9],"+47":[8,9],"+48":[9,9],"+49":[9,9],"+51":[9,9],
  "+52":[9,10],"+54":[8,9],"+55":[8,9],"+56":[9,9],"+57":[9,9],"+58":[9,9],"+60":[8,9],
  "+61":[8,9],"+62":[8,9],"+63":[9,9],"+64":[8,9],"+65":[8,9],"+66":[8,9],"+81":[9,9],
  "+82":[9,9],"+84":[8,9],"+86":[9,9],"+90":[9,9],"+91":[8,8],"+92":[9,9],"+93":[8,9],
  "+94":[8,9],"+95":[8,9],"+98":[8,9],"+212":[8,9],"+213":[9,9],"+216":[8,9],
  "+218":[8,9],"+220":[8,9],"+221":[8,9],"+222":[8,9],"+223":[8,9],"+224":[8,9],
  "+225":[8,9],"+226":[8,9],"+227":[8,9],"+228":[8,9],"+229":[8,9],"+230":[8,9],
  "+231":[8,9],"+232":[8,9],"+233":[8,9],"+234":[9,9],"+237":[8,9],"+249":[8,9],
  "+250":[8,9],"+251":[8,9],"+252":[8,9],"+254":[8,9],"+255":[8,9],"+256":[8,9],
  "+260":[8,9],"+261":[8,9],"+263":[8,9],"+264":[8,9],"+265":[8,9],"+267":[8,9],
  "+291":[8,9],"+297":[8,9],"+351":[8,9],"+352":[8,9],"+353":[8,9],"+354":[8,9],
  "+355":[8,9],"+356":[8,9],"+357":[8,9],"+358":[8,9],"+359":[8,9],"+370":[8,9],
  "+371":[8,9],"+372":[8,9],"+374":[8,9],"+375":[8,9],"+380":[8,9],"+381":[8,9],
  "+385":[8,9],"+386":[8,9],"+387":[8,9],"+420":[8,9],"+421":[8,9],"+501":[8,9],
  "+502":[8,9],"+503":[8,9],"+504":[8,9],"+505":[8,9],"+506":[8,9],"+507":[8,9],
  "+509":[8,9],"+591":[8,9],"+592":[8,9],"+593":[8,9],"+595":[8,9],"+598":[8,9],
  "+670":[8,9],"+673":[8,9],"+675":[8,9],"+679":[8,9],"+850":[8,9],"+852":[8,9],
  "+853":[8,9],"+855":[8,9],"+856":[8,9],"+880":[9,9],"+886":[8,9],"+960":[8,9],
  "+961":[8,9],"+962":[8,9],"+963":[8,9],"+964":[8,9],"+965":[8,9],"+966":[8,9],
  "+967":[8,9],"+968":[8,9],"+971":[8,9],"+972":[8,9],"+973":[8,9],"+974":[8,9],
  "+975":[8,9],"+977":[8,9],"+992":[8,9],"+993":[8,9],"+994":[8,9],"+995":[8,9],
  "+996":[8,9],"+998":[8,9],
};
const DEFAULT_PASSPORT_LEN = [6, 9];

// Per-person price before the cabin: the cruise's own base price — the same
// figure the backend charges (base + cabin). Older API responses don't carry
// it, so fall back to the card price.
const cruiseBasePrice = (cruise) =>
  cruise?.base_price
  ?? cruise?.price_raw
  ?? (parseInt((cruise?.price || "$0").replace(/[^0-9]/g, ""), 10) || 0);

const DEFAULT_CABINS = [
  { name: "Standard", price: "$1,200", price_raw: 1200, sleeps: 2, available: 20, features: ["Basic room", "Standard meals", "Access to common areas"] },
  { name: "Deluxe",   price: "$1,400", price_raw: 1400, sleeps: 2, available: 15, features: ["Sea view room", "Premium room", "Free WiFi"] },
  { name: "Suite",    price: "$1,800", price_raw: 1800, sleeps: 2, available: 8,  features: ["Luxury Suite", "Private balcony", "VIP services"] },
];

// ─── Shared back button ────────────────────────────────────────────────────

function BackButton({ onClick, label, light = false, disabled = false }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="group flex items-center gap-1.5 disabled:opacity-50"
    >
      <span className={`w-7 h-7 rounded-full flex items-center justify-center shadow transition-all duration-200 group-hover:scale-110 group-hover:shadow-md ${
        light
          ? "bg-white/20 border border-white/40 text-white"
          : "bg-gradient-to-br from-[#041F6C] to-[#0160B5] text-white"
      }`}>
        <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
        </svg>
      </span>
      <span className={`text-xs font-semibold transition-colors ${
        light
          ? "text-white/90 group-hover:text-white"
          : "text-[#1E293B] group-hover:text-[#0160B5]"
      }`}>{label || t("cb_back")}</span>
    </button>
  );
}

// ─── Validation helpers ────────────────────────────────────────────────────

function validateName(val, fieldLabel, t, max = 30) {
  const v = (val || "").trim();
  if (!v) return t("cb_field_required", { field: fieldLabel });
  if (!/^[a-zA-Z؀-ۿ\s]+$/.test(v)) return t("cb_field_letters_only", { field: fieldLabel });
  if (v.length < 3) return t("cb_field_min3", { field: fieldLabel });
  if (v.length > max) return t(max > 30 ? "cb_field_max50" : "cb_field_max30", { field: fieldLabel });
  if (/(.)\1{3,}/.test(v.replace(/\s/g, ""))) return t("cb_field_invalid", { field: fieldLabel.toLowerCase() });
  let seq = 1;
  const lower = v.toLowerCase().replace(/\s/g, "");
  for (let i = 1; i < lower.length; i++) {
    if (lower.charCodeAt(i) === lower.charCodeAt(i - 1) + 1) { seq++; if (seq >= 5) return t("cb_field_invalid", { field: fieldLabel.toLowerCase() }); }
    else seq = 1;
  }
  return "";
}

// Full name exactly as printed on the passport — same character rules as
// validateName, but up to 50 characters since full passport names run long.
function validatePassportName(val, t) {
  return validateName(val, t("cb_passport_name"), t, 50);
}

function validateAge(val, t) {
  const v = (val || "").trim();
  if (!v) return t("cb_field_required", { field: t("cb_age") });
  if (!/^\d+$/.test(v)) return t("cb_age_invalid");
  const n = parseInt(v, 10);
  if (n < 1 || n > 120) return t("cb_age_range");
  return "";
}

// Expected passport length depends on the traveler's (primary's) selected
// country — e.g. India ("+91") issues a fixed 8-character passport number.
// Additional travelers share the primary's country code since they don't
// have their own country selector.
function validatePassportId(val, t, countryCode) {
  const v = (val || "").trim();
  if (!v) return t("cb_field_required", { field: t("cb_passport_id") });
  if (!/^[a-zA-Z0-9]+$/.test(v)) return t("cb_passport_invalid");
  const [min, max] = PASSPORT_LEN_MAP[countryCode] || DEFAULT_PASSPORT_LEN;
  if (min === max && v.length !== min) return t("cb_passport_len_exact", { count: min, code: countryCode });
  if (min !== max && (v.length < min || v.length > max)) return t("cb_passport_len_range", { min, max, code: countryCode });
  return "";
}

// Same rules as signup (utils/emailDomains): "@", format, allowed email providers
function validateEmail(val, t) {
  const v = (val || "").trim();
  const problem = emailProblem(v);
  if (problem === "required") return t("cb_email_required");
  if (problem === "at") return t("err_email_at");
  if (problem === "invalid") return t("cb_email_invalid");
  if (problem === "domain") return t("err_email_domain");
  if (v.length > 50) return t("cb_email_max50");
  return "";
}

function validatePhone(val, countryCode, t) {
  const v = (val || "").trim();
  if (!v) return t("err_phone_required", "Mobile number is required.");
  
  const isAr = typeof document !== "undefined" && document.documentElement.dir === "rtl";
  const invalidMsg = isAr ? "أدخل رقم جوال صحيح." : "Enter a valid mobile number.";

  if (!/^\d+$/.test(v)) return t("err_invalid_mobile", invalidMsg);
  
  const expected = PHONE_DIGIT_MAP[countryCode];
  if (expected) {
    if (v.length !== expected)
      return t("err_invalid_mobile", invalidMsg);
  } else {
    if (v.length < 6 || v.length > 15) return t("err_invalid_mobile", invalidMsg);
  }
  return "";
}

// The cruise sails on its own dates — there's no date to pick. It can be
// booked until its booking closes (N days before it departs).
function validateSailing(cruise, t, isAr = false) {
  if (canBookSailing(cruise)) return "";
  const closed = t("se_booking_closed_long", {
    closed: formatDay(bookingClosesOn(cruise), isAr),
    start: formatDay(cruise?.sailing_start_date, isAr),
    count: Number(cruise?.booking_close_days) || 1,
  });
  return { booking_closed: closed, sailing_now: t("se_sailing_now_long"), sailed: t("se_sailed") }[sailingStatus(cruise)]
    || t("se_dates_tba_long");
}

// Every traveler has their own passport: a number already given for an
// earlier traveler (the primary first) is flagged on the later one — as they
// type, alongside the number's own format checks.
function passportDuplicateErrors(formData, t) {
  const norm = (v) => String(v || "").replace(/\s+/g, "").toUpperCase();
  const firstAt = new Map();   // number → 0 (primary) or n (Traveler n + 1)
  const primary = norm(formData.passportId);
  if (primary) firstAt.set(primary, 0);
  return (formData.travelers || []).map((tr, i) => {
    const v = norm(tr.passportId);
    if (!v) return "";
    if (firstAt.has(v)) {
      const at = firstAt.get(v);
      return at === 0 ? t("cb_passport_duplicate_primary") : t("cb_passport_duplicate_traveler", { n: at + 1 });
    }
    firstAt.set(v, i + 1);
    return "";
  });
}

function validateSpecialRequests(val, t) {
  if (!val) return "";
  if (val.length < 3)   return t("cb_min3chars");
  if (val.length > 100) return t("cb_max100chars");
  if (/(.)\1{4,}/.test(val)) return t("cb_special_req_invalid");
  // Letters (Latin + Arabic), numbers, basic punctuation, and currency-adjacent
  // symbols travelers actually need here (budgets, room/cabin refs, contact info).
  if (/[^a-zA-Z0-9؀-ۿ\s.,!?;:'\-()$@%+/₠-⃏]/u.test(val)) return t("cb_special_req_charset");
  return "";
}

function validateAll(formData, t, cruise) {
  return {
    fullName:        validatePassportName(formData.fullName, t),
    age:             validateAge(formData.age, t),
    passportId:      validatePassportId(formData.passportId, t, formData.countryCode),
    email:           validateEmail(formData.email, t),
    phone:           validatePhone(formData.phone, formData.countryCode, t),
    travelDate:      validateSailing(cruise, t),
    specialRequests: validateSpecialRequests(formData.specialRequests, t),
    // Additional travelers (passengers 2+) — identity fields only (name, age,
    // passport). Email, phone, travel date and special requests are
    // primary-only: only the primary receives the confirmation email and
    // handles payment. Passport length is checked against the primary's
    // selected country code — additional travelers have no country selector
    // of their own.
    travelers: (formData.travelers || []).map((tr) => ({
      fullName:  validatePassportName(tr.fullName, t),
      age:       validateAge(tr.age, t),
      passportId: validatePassportId(tr.passportId, t, formData.countryCode),
    })),
  };
}

// True when validateAll()'s result has any non-empty error, including inside
// the per-traveler `travelers` array (a plain Object.values().some(Boolean)
// would treat that array itself as always-truthy and never catch real errors).
function hasAnyError(errs) {
  const { travelers, ...flat } = errs;
  if (Object.values(flat).some(Boolean)) return true;
  return (travelers || []).some((e) => Object.values(e).some(Boolean));
}

// ─── Booking Countdown — starts on mount, stops when payment is shown ──────

const BOOKING_WINDOW_MS = 10 * 60 * 1000;

// The 10-minute booking window. Counted against a deadline, so a throttled
// background tab still expires on time. `stopped` freezes it (the booking is
// paid); restart() opens a fresh window after it ran out.
function useBookingCountdown(stopped, onExpire) {
  const [remaining, setRemaining] = useState(BOOKING_WINDOW_MS);
  const [round, setRound] = useState(0);
  const stoppedRef  = useRef(stopped);
  const onExpireRef = useRef(onExpire);

  useEffect(() => { stoppedRef.current = stopped; }, [stopped]);
  useEffect(() => { onExpireRef.current = onExpire; }, [onExpire]);

  useEffect(() => {
    const deadline = Date.now() + BOOKING_WINDOW_MS;
    const tick = setInterval(() => {
      if (stoppedRef.current) return;
      const left = Math.max(0, deadline - Date.now());
      setRemaining(left);
      if (left === 0) {
        clearInterval(tick);
        onExpireRef.current?.();
      }
    }, 1000);
    return () => clearInterval(tick);
  }, [round]);

  const restart = useCallback(() => {
    setRemaining(BOOKING_WINDOW_MS);
    setRound((n) => n + 1);
  }, []);

  const mins = Math.floor(remaining / 60000);
  const secs = Math.floor((remaining % 60000) / 1000);
  return { remaining, mins, secs, expired: remaining === 0, restart };
}

// ─── (CabinSelectStep removed — cabin is chosen in CruiseDetails Cabins tab) ─

// ─── Stepper ──────────────────────────────────────────────────────────────

function Stepper({ currentStep }) {
  const { t } = useTranslation();
  const steps = [
    { key: "traveler", label: t("cb_step_traveler") },
    { key: "review",   label: t("cb_step_review")   },
    { key: "payment",  label: t("cb_step_payment")  },
  ];
  const currentIdx = steps.findIndex((s) => s.key === currentStep);

  return (
    <div className="flex items-center justify-center gap-4 mb-12 max-w-2xl mx-auto">
      {steps.map((step, idx) => {
        const isDone   = idx < currentIdx;
        const isActive = idx === currentIdx;
        return (
          <div key={step.key} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center gap-2">
              <div className={`w-12 h-12 rounded-full flex items-center justify-center ${isActive || isDone ? "bg-[#2962FF] text-white" : "bg-[#E5E7EB] text-gray-400"}`}>
                {isDone ? (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                ) : step.key === "traveler" ? (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <rect x="3" y="6" width="18" height="14" rx="2" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18" />
                  </svg>
                )}
              </div>
              <span className={`text-sm font-medium ${isActive ? "text-black" : "text-gray-500"}`}>{step.label}</span>
            </div>
            {idx < steps.length - 1 && (
              <div className={`flex-1 h-[2px] mx-3 mb-6 ${idx < currentIdx ? "bg-[#2962FF]" : "bg-gray-300"}`} />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Booking Summary ────────────────────────────────────────────────────────

function BookingSummary({ cruise, passengers, selectedCabin, cabinCodes = [], ages = [] }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const title = arField(isAr, cruise?.title, cruise?.title_ar);
  const badge = arField(isAr, cruise?.badge, cruise?.badge_ar);
  const cabinPrice = selectedCabin?.price_raw
    || parseInt((selectedCabin?.price || "$0").replace(/[^0-9]/g, ""), 10)
    || 0;
  // Same calculation and breakdown as SeShat AI (utils/bookingPrice, PriceBreakdown)
  const price = computeBookingPrice({
    basePrice: cruiseBasePrice(cruise),
    cabinPrice,
    passengers,
    discountType: cruise?.discount_type || null,
    discountValue: cruise?.discount_value || 0,
    ages,
    childFares: childFaresOf(cruise),
  });

  const carouselImages = (cruise?.images && cruise.images.length > 0)
    ? cruise.images
    : (cruise?.image ? [cruise.image] : []);

  return (
    <div className="bg-white rounded-2xl p-6 shadow-sm h-fit">
      <h3 className="text-xl font-bold mb-4">{t("cb_booking_summary")}</h3>

      <div className="rounded-xl overflow-hidden mb-4">
        <ImageCarousel images={carouselImages} fallback={bookingCruiseImg} title={title} height="h-44" />
      </div>

      <h4 className="text-xl font-bold text-[#1E293B] leading-snug">
        {title || t("cb_default_cruise_title")}
      </h4>
      <p className="text-sm text-gray-500 mb-3">{badge || t("cb_default_badge")}</p>

      {/* Price breakdown — shared with SeShat AI */}
      <div className="border-t border-gray-200 pt-4">
        <PriceBreakdown
          price={price}
          cabinLabel={arCabinName(isAr, selectedCabin?.name)}
          cabinCodes={cabinCodes}
        />
      </div>
    </div>
  );
}

// ─── Traveler Info Step ────────────────────────────────────────────────────

// Same Male/Female choice as the SeShat AI traveler form. The value is always
// the English word (what the backend stores); only the label is translated.
function GenderSelect({ value, onChange, className = "" }) {
  const { t } = useTranslation();
  return (
    <select
      value={value}
      onChange={onChange}
      className={`w-full rounded-lg px-4 py-3 text-sm font-medium outline-none ${className}`}
    >
      <option value="Male">{t("cb_male")}</option>
      <option value="Female">{t("cb_female")}</option>
    </select>
  );
}

// "Male" → translated label; anything else (older bookings) → "—".
function genderLabel(value, t) {
  if (value === "Male") return t("cb_male");
  if (value === "Female") return t("cb_female");
  return "—";
}

function TravelerInfoStep({ cruise, formData, setFormData, errors, setErrors, onProceed, onBack, onPassengersChange }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  // A passport number another traveler already uses (shown with the field's own errors)
  const duplicatePassports = passportDuplicateErrors(formData, t);

  // Additional travelers are identity-only — no email/phone (primary-only, see
  // validateAll's comment above).
  const emptyTraveler = () => ({ fullName: "", age: "", gender: "Male", passportId: "" });
  const emptyTravelerErrors = () => ({ fullName: "", age: "", passportId: "" });

  const update = (field) => (e) => {
    let value = field === "passengers" ? Number(e.target.value) : e.target.value;
    if (field === "phone" || field === "age") value = value.replace(/\D/g, "");
    if (field === "email") value = sanitizeEmail(value);   // as on signup

    if (field === "passengers") {
      // Resize the additional-travelers list (passengers − 1, the primary
      // traveler is tracked separately via the fields above) so the form
      // always shows exactly as many traveler blocks as were selected.
      setFormData((prev) => {
        const extraCount = Math.max(0, value - 1);
        const travelers = Array.from({ length: extraCount }, (_, i) => prev.travelers[i] || emptyTraveler());
        return { ...prev, passengers: value, travelers };
      });
      setErrors((prev) => {
        const extraCount = Math.max(0, value - 1);
        const travelers = Array.from({ length: extraCount }, (_, i) => (prev.travelers || [])[i] || emptyTravelerErrors());
        return { ...prev, travelers };
      });
      onPassengersChange?.(value);
      return;
    }

    setFormData((prev) => ({ ...prev, [field]: value }));

    // Real-time validation
    let err = "";
    if (field === "fullName")        err = validatePassportName(value, t);
    if (field === "age")             err = validateAge(value, t);
    if (field === "passportId")      err = validatePassportId(value, t, formData.countryCode);
    if (field === "email")           err = validateEmail(value, t);
    if (field === "phone")     err = validatePhone(value, formData.countryCode, t);
    if (field === "specialRequests") err = validateSpecialRequests(value, t);
    if (field === "countryCode") {
      // Passport length rules are keyed by this same country code — re-check
      // the primary's own passport AND every additional traveler's (they all
      // share the primary's country, having no selector of their own).
      setErrors((prev) => ({
        ...prev,
        phone:      validatePhone(formData.phone, value, t),
        passportId: validatePassportId(formData.passportId, t, value),
        // every additional traveler that has typed a passport number
        travelers: formData.travelers.map((tr, i) => ({
          ...((prev.travelers || [])[i] || emptyTravelerErrors()),
          ...(tr.passportId ? { passportId: validatePassportId(tr.passportId, t, value) } : {}),
        })),
      }));
      return;
    }
    setErrors((prev) => ({ ...prev, [field]: err }));
  };

  // Updates one additional traveler's field (passengers 2+) — name/age/passport
  // only, same validation rules as the primary traveler's own fields. Passport
  // length uses the primary's country code (see validateAll's comment).
  const updateTraveler = (idx, field) => (e) => {
    let value = e.target.value;
    if (field === "age") value = value.replace(/\D/g, "");
    
    setFormData((prev) => ({
      ...prev,
      travelers: prev.travelers.map((tr, i) => (i === idx ? { ...tr, [field]: value } : tr)),
    }));

    let err = "";
    if (field === "fullName")   err = validatePassportName(value, t);
    if (field === "age")        err = validateAge(value, t);
    if (field === "passportId") err = validatePassportId(value, t, formData.countryCode);
    // Sized to the traveler list itself: the form opens with 2 passengers but
    // an empty error list, so mapping over that list stored nothing and the
    // extra passengers' errors only appeared after pressing Book.
    setErrors((prev) => {
      const travelers = formData.travelers.map((_, i) => (prev.travelers || [])[i] || emptyTravelerErrors());
      travelers[idx] = { ...travelers[idx], [field]: err };
      return { ...prev, travelers };
    });
  };

  // Child fares: the cruise's offer, and a child fare needs an adult on the booking
  const childFares = childFaresOf(cruise);
  const adultProblem = childFareAdultProblem(
    [formData.age, ...(formData.travelers || []).map((tr) => tr.age)], childFares, isAr,
  );

  const handleProceed = () => {
    const errs = validateAll(formData, t, cruise);
    setErrors(errs);
    // (duplicate passports are worked out live — see duplicatePassports)
    if (hasAnyError(errs) || duplicatePassports.some(Boolean) || adultProblem) return;
    onProceed();
  };

  const inputCls = (field) =>
    `w-full rounded-lg px-4 py-3 text-sm outline-none placeholder-gray-500 ${errors[field] ? "bg-red-50 border border-red-300" : "bg-[#E5E5E5]"}`;

  return (
    <div className="flex-1 bg-white rounded-2xl p-8 shadow-sm">
      <h3 className="text-xl font-bold mb-6">{t("cb_traveler_info")}</h3>

      <div className="space-y-5">
        <div>
          <label className="block text-sm font-semibold mb-2">{t("cb_num_passengers")}</label>
          <select value={formData.passengers} onChange={update("passengers")} className="w-full bg-[#E5E5E5] rounded-lg px-4 py-3 text-sm font-medium outline-none">
            {PASSENGER_OPTIONS.map((n) => <option key={n} value={n}>{n} {n === 1 ? t("cb_passenger_singular") : t("cb_passenger_plural")}</option>)}
          </select>
        </div>

        {hasChildFares(childFares) && (
          <div className="rounded-lg bg-blue-50 border border-blue-100 px-3.5 py-2.5 text-xs text-[#1E3A8A] space-y-1.5">
            <p className="flex items-start gap-2">
              <svg className="w-4 h-4 shrink-0 mt-px" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path strokeLinecap="round" d="M12 11v5M12 8h.01" /></svg>
              <span>{t("cb_child_fare_note", { offer: childFareText(childFares, isAr) })}</span>
            </p>
            {adultProblem && <p className="text-[#FF0D0D] font-semibold ps-6">{adultProblem}</p>}
          </div>
        )}

        <h4 className="text-[15px] font-bold text-[#1E293B] pt-1">{t("cb_primary_contact")}</h4>

        <div>
          <label className="block text-sm font-semibold mb-2">{t("cb_passport_name")} <span className="text-red-500">*</span></label>
          <input type="text" value={formData.fullName} onChange={update("fullName")} placeholder={t("cb_passport_name_ph")} maxLength={55} className={inputCls("fullName")} />
          {errors.fullName && <p className="text-[#FF0D0D] text-xs mt-1">{errors.fullName}</p>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-semibold mb-2">{t("cb_age")} <span className="text-red-500">*</span></label>
            <input type="text" inputMode="numeric" value={formData.age} onChange={update("age")} placeholder={t("cb_age_ph")} maxLength={3} className={inputCls("age")} />
            {errors.age && <p className="text-[#FF0D0D] text-xs mt-1">{errors.age}</p>}
          </div>
          <div>
            <label className="block text-sm font-semibold mb-2">{t("cb_gender")} <span className="text-red-500">*</span></label>
            <GenderSelect value={formData.gender} onChange={update("gender")} className="bg-[#E5E5E5]" />
          </div>
          <div className="sm:col-span-2 md:col-span-1">
            <label className="block text-sm font-semibold mb-2">{t("cb_passport_id")} <span className="text-red-500">*</span></label>
            <input type="text" value={formData.passportId} onChange={update("passportId")} placeholder={t("cb_passport_id_ph")} maxLength={20} className={inputCls("passportId")} />
            {errors.passportId && <p className="text-[#FF0D0D] text-xs mt-1">{errors.passportId}</p>}
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold mb-2">{t("cb_email")} <span className="text-red-500">*</span></label>
          <input type="email" value={formData.email} onChange={update("email")} placeholder="example@email.com" maxLength={55} className={inputCls("email")} />
          {errors.email && <p className="text-[#FF0D0D] text-xs mt-1">{errors.email}</p>}
          {!errors.email && formData.email.length > 50 && <p className="text-[#FF0D0D] text-xs mt-1">{t("cb_email_max50")}</p>}
        </div>

        <div>
          <label className="block text-sm font-semibold mb-2">{t("cb_phone_number")} <span className="text-red-500">*</span></label>
          <div className={`flex rounded-lg overflow-hidden ${errors.phone ? "border border-red-300 bg-red-50" : "bg-[#E5E5E5]"}`}>
            <select
              value={formData.countryCode}
              onChange={update("countryCode")}
              className="bg-transparent text-sm font-medium outline-none px-3 py-3 border-r border-gray-300 max-w-[130px] shrink-0"
            >
              {COUNTRY_CODES.map(({ code, country, country_ar }) => (
                <option key={code} value={code}>{code} {arField(isAr, country, country_ar)}</option>
              ))}
            </select>
            <input
              type="tel"
              value={formData.phone}
              onChange={update("phone")}
              placeholder={t("cb_phone_ph")}
              maxLength={15}
              className="flex-1 bg-transparent text-sm outline-none px-3 py-3 placeholder-gray-500"
            />
          </div>
          {errors.phone && <p className="text-[#FF0D0D] text-xs mt-1">{errors.phone}</p>}
        </div>

        {/* One card per additional passenger (passengers 2+) — identity only
            (name, age, passport). Email, phone, travel date and special
            requests all stay primary-only — only the primary receives the
            confirmation email and handles payment. */}
        {formData.travelers.length > 0 && (
          <div className="space-y-4">
            <h4 className="text-[15px] font-bold text-[#1E293B]">{t("cb_additional_travelers")}</h4>
            {formData.travelers.map((tr, idx) => {
              const ownErrs = errors.travelers?.[idx] || {};
              // Format errors first; otherwise a number another traveler already uses
              const errs = { ...ownErrs, passportId: ownErrs.passportId || duplicatePassports[idx] };
              return (
                <div key={idx} className="bg-[#F7F9FC] border border-gray-100 rounded-xl p-4 space-y-4">
                  <p className="text-sm font-semibold text-[#1E293B]">{t("cb_traveler_n", { n: idx + 2 })}</p>
                  <div>
                    <label className="block text-sm font-semibold mb-2">{t("cb_passport_name")} <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      value={tr.fullName}
                      onChange={updateTraveler(idx, "fullName")}
                      placeholder={t("cb_passport_name_ph")}
                      maxLength={55}
                      className={`w-full rounded-lg px-4 py-3 text-sm outline-none placeholder-gray-500 ${errs.fullName ? "bg-red-50 border border-red-300" : "bg-white"}`}
                    />
                    {errs.fullName && <p className="text-[#FF0D0D] text-xs mt-1">{errs.fullName}</p>}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm font-semibold mb-2">{t("cb_age")} <span className="text-red-500">*</span></label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={tr.age}
                        onChange={updateTraveler(idx, "age")}
                        placeholder={t("cb_age_ph")}
                        maxLength={3}
                        className={`w-full rounded-lg px-4 py-3 text-sm outline-none placeholder-gray-500 ${errs.age ? "bg-red-50 border border-red-300" : "bg-white"}`}
                      />
                      {errs.age && <p className="text-[#FF0D0D] text-xs mt-1">{errs.age}</p>}
                    </div>
                    <div>
                      <label className="block text-sm font-semibold mb-2">{t("cb_gender")} <span className="text-red-500">*</span></label>
                      <GenderSelect value={tr.gender || "Male"} onChange={updateTraveler(idx, "gender")} className="bg-white" />
                    </div>
                    <div className="sm:col-span-2 md:col-span-1">
                      <label className="block text-sm font-semibold mb-2">{t("cb_passport_id")} <span className="text-red-500">*</span></label>
                      <input
                        type="text"
                        value={tr.passportId}
                        onChange={updateTraveler(idx, "passportId")}
                        placeholder={t("cb_passport_id_ph")}
                        maxLength={20}
                        className={`w-full rounded-lg px-4 py-3 text-sm outline-none placeholder-gray-500 ${errs.passportId ? "bg-red-50 border border-red-300" : "bg-white"}`}
                      />
                      {errs.passportId && <p className="text-[#FF0D0D] text-xs mt-1">{errs.passportId}</p>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* The cruise sails on its own dates — nothing to pick */}
        <div>
          <label className="block text-sm font-semibold mb-2">{t("se_sailing_dates")}</label>
          {cruise?.sailing_start_date && <SailingDatesPanel cruise={cruise} showTitle={false} />}
          {canBookSailing(cruise)
            ? <p className="text-xs text-gray-500 mt-1.5">{t("cb_sailing_fixed_note")}</p>
            : <div className="mt-2"><SailingClosedNote cruise={cruise} /></div>}
        </div>

        <div>
          <label className="block text-sm font-semibold mb-2">{t("cb_special_requests")} <span className="text-gray-400 font-normal">{t("cb_optional")}</span></label>
          <textarea
            value={formData.specialRequests}
            onChange={update("specialRequests")}
            placeholder={t("cb_special_req_ph")}
            maxLength={110}
            rows={3}
            className={`w-full rounded-lg px-4 py-3 text-sm outline-none placeholder-gray-500 resize-none ${errors.specialRequests ? "bg-red-50 border border-red-300" : "bg-[#E5E5E5]"}`}
          />
          <div className="flex justify-between mt-1">
            {errors.specialRequests ? <p className="text-[#FF0D0D] text-xs">{errors.specialRequests}</p> : <span />}
            <span className={`text-xs ${formData.specialRequests.length > 100 ? "text-red-500" : "text-gray-400"}`}>{formData.specialRequests.length}/100</span>
          </div>
        </div>

        <div className="flex items-center gap-4 pt-2">
          <BackButton onClick={onBack} label={t("cb_back")} />
          <button type="button" onClick={handleProceed} className="flex-1 bg-gradient-to-r from-[#2563EB] to-[#041F6C] text-white font-semibold rounded-xl py-3 flex items-center justify-center gap-2 shadow-md hover:shadow-lg transition">
            {t("cb_proceed_review")}
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Review Step ────────────────────────────────────────────────────────────

function ReviewCard({ title, rows, className = "", compact = false }) {
  return (
    <div className={`rounded-xl ${compact ? "p-4" : "p-6"} ${className}`}>
      <p className={`font-bold text-[#1E293B] ${compact ? "text-sm mb-3" : "text-[15px] mb-4"}`}>{title}</p>
      <div className={compact ? "space-y-2.5" : "space-y-4"}>
        {rows.map((row, i) => (
          <div key={i} className={`flex items-start justify-between gap-3 ${compact ? "text-sm" : "text-[15px]"}`}>
            <span className="text-gray-500 shrink-0">{row.label}</span>
            <span className="font-semibold text-[#1E293B] text-end break-words min-w-0" dir={row.ltr ? "ltr" : undefined}>{row.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ReviewStep({ cruise, formData, cabinCodes = [], onProceed, onBack }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const fullName      = formData.fullName?.trim() || "—";
  // Start sailing → return sailing
  const longDate = { year: "numeric", month: "long", day: "numeric" };
  const formattedDate = cruise?.sailing_start_date
    ? `${formatDay(cruise.sailing_start_date, isAr, longDate)} → ${formatDay(cruise.sailing_end_date, isAr, longDate)}`
    : "—";
  // Under the dates: "(1 Night / 2 Days)" — a same-day sailing is just "(1 Day)"
  const nights = cruise?.sailing_start_date ? daysBetween(cruise.sailing_start_date, cruise.sailing_end_date || cruise.sailing_start_date) : null;
  const stayLength = nights == null || nights < 0 ? null
    : nights === 0 ? t("cb_days_n", { count: 1 })
      : `${t("se_hs_nights_n", { count: nights })} / ${t("cb_days_n", { count: nights + 1 })}`;
  const sailingValue = stayLength ? (
    <>
      {formattedDate}
      <span className="block text-[13px] font-medium text-gray-500 mt-0.5">({stayLength})</span>
    </>
  ) : formattedDate;
  // The ports in order (as on the cruise cards), e.g. "Chennai → Goa"; the
  // destination when a cruise lists no ports
  const portsEn = Array.isArray(cruise?.ports) ? cruise.ports.filter(Boolean) : [];
  const portsAr = Array.isArray(cruise?.ports_ar) && cruise.ports_ar.length === portsEn.length ? cruise.ports_ar : [];
  const routePorts = isAr && portsAr.length ? portsAr : portsEn;
  const routeList = routePorts.length ? routePorts
    : [isAr ? cruise?.location_ar || cruise?.location : cruise?.location].filter(Boolean);
  const route = routeList.join(isAr ? " ← " : " → ");
  // Every additional traveler gets the same identity rows as the primary
  // (name, gender, age, passport); email/phone stay primary-only.
  const identityRows = (tr) => [
    { label: t("cb_name_colon"),  value: tr.fullName?.trim() || "—" },
    { label: t("cb_gender"),      value: genderLabel(tr.gender, t) },
    { label: t("cb_age"),         value: tr.age || "—" },
    { label: t("cb_passport_id"), value: tr.passportId || "—", ltr: true },
  ];
  const primaryRows = [
    ...identityRows({ ...formData, fullName }),
    { label: t("cb_email_colon"), value: formData.email || "—", ltr: true },
    { label: t("cb_phone_colon"), value: `${formData.countryCode} ${formData.phone}`, ltr: true },
  ];
  const tripRows = [
    { label: t("se_sailing_dates"), value: sailingValue },
    ...(route ? [{ label: t("cb_route_covered"), value: route }] : []),
    { label: t("cb_passengers_colon"),  value: formData.passengers },
    ...(cabinCodes.length > 0 ? [{ label: t("cb_selected_cabins"), value: cabinCodes.join(", "), ltr: true }] : []),
    { label: t("cb_special_req_colon"), value: formData.specialRequests || t("cb_none") },
  ];
  const additionalTravelers = formData.travelers || [];

  return (
    <div className="flex-1 bg-white rounded-2xl p-8 shadow-sm">
      <h3 className="text-xl font-bold mb-6">{t("cb_review_booking")}</h3>

      <ReviewCard title={t("cb_primary_contact")} rows={primaryRows} className="bg-[#EFEFEF] mb-5" />

      {additionalTravelers.length > 0 && (
        <div className="mb-5">
          <h4 className="text-[15px] font-bold text-[#1E293B] mb-3">{t("cb_additional_travelers")}</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {additionalTravelers.map((tr, idx) => (
              <ReviewCard
                key={idx}
                title={t("cb_traveler_n", { n: idx + 2 })}
                rows={identityRows(tr)}
                className="bg-[#F7F9FC] border border-gray-100"
                compact
              />
            ))}
          </div>
        </div>
      )}

      <ReviewCard title={t("cb_trip_details")} rows={tripRows} className="bg-[#EFEFEF] mb-6" />
      <div className="flex items-center gap-4">
        <BackButton onClick={onBack} label={t("cb_back")} />
        <button onClick={onProceed} className="flex-1 bg-gradient-to-r from-[#2563EB] to-[#041F6C] text-white font-semibold rounded-xl py-3 flex items-center justify-center gap-2 shadow-md hover:shadow-lg transition">
          {t("cb_proceed_payment")}
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>
    </div>
  );
}

// ─── Payment Step ────────────────────────────────────────────────────────────

function PaymentStep({ total, onPay, onBack, submitting, termsAccepted, setTermsAccepted, termsErr, setTermsErr }) {
  const { t } = useTranslation();
  return (
    <div className="flex-1 bg-white rounded-2xl p-8 shadow-sm">
      <h3 className="text-xl font-bold mb-6">{t("cb_payment_info")}</h3>

      <div className="flex items-center gap-2 bg-[#E9FBEE] rounded-lg px-4 py-3 mb-6">
        <svg className="w-4 h-4 text-green-600 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l7 3v6c0 5-3.5 8-7 9-3.5-1-7-4-7-9V6l7-3z" />
        </svg>
        <span className="text-sm text-gray-700">{t("cb_secure_payment")}</span>
      </div>

      <div className="bg-[#F8F9FA] rounded-xl p-5 mb-6">
        <div className="flex justify-between items-center">
          <span className="text-gray-600 text-sm">{t("cb_total_amount")}</span>
          <span className="text-2xl font-bold text-[#1E3A8A]">${total}</span>
        </div>
      </div>

      <div className="border-t border-gray-200 pt-6">
        <label className={`flex items-start gap-3 cursor-pointer mb-1 ${termsErr ? "text-red-600" : "text-gray-700"}`}>
          <input
            type="checkbox"
            checked={termsAccepted}
            onChange={(e) => {
              setTermsAccepted(e.target.checked);
              setTermsErr(!e.target.checked);
            }}
            className="w-4 h-4 mt-0.5 accent-[#2563EB] shrink-0"
          />
          <span className="text-sm">{t("cb_terms_agree")}</span>
        </label>
        {termsErr && <p className="text-[#FF0D0D] text-xs ml-7">{t("cb_terms_required")}</p>}

        <div className="flex items-center gap-4 mt-6">
          <BackButton onClick={onBack} label={t("cb_back")} disabled={submitting} />
          <button
            type="button"
            onClick={onPay}
            disabled={submitting}
            className="flex-1 bg-gradient-to-r from-[#22C55E] via-[#38BDF8] to-[#2563EB] text-white font-semibold rounded-xl py-3 disabled:opacity-60 flex items-center justify-center gap-2 shadow-md hover:shadow-lg transition"
          >
            {submitting ? (
              <><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" /> {t("cb_processing")}</>
            ) : (
              t("cb_pay_amount", { amount: total })
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Session Expired Modal ───────────────────────────────────────────────────

// The booking window ran out. The traveler stays signed in — the picked
// cabins were given back, and Start Again opens a fresh 10-minute window
// with everything they typed still filled in.
function BookingExpiredModal({ onStartAgain, onExit }) {
  const { t } = useTranslation();
  return (
    <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/60 px-4" role="alertdialog" aria-modal="true" aria-labelledby="cb-expired-title">
      <div className="bg-white rounded-2xl max-w-sm w-full p-8 text-center shadow-xl">
        <div className="w-14 h-14 rounded-full bg-amber-100 flex items-center justify-center mx-auto mb-4">
          <svg className="w-7 h-7 text-amber-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <h2 id="cb-expired-title" className="text-xl font-bold mb-2">{t("cb_booking_expired")}</h2>
        <p className="text-sm text-gray-600 mb-6">{t("cb_booking_expired_msg")}</p>
        <div className="flex gap-3">
          <button onClick={onExit} className="flex-1 border border-gray-300 rounded-lg py-2.5 font-semibold text-gray-800 hover:bg-gray-50 text-sm">{t("cb_back_to_cruises")}</button>
          <button onClick={onStartAgain} className="flex-1 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-lg py-2.5 font-semibold text-sm">{t("cb_start_again")}</button>
        </div>
      </div>
    </div>
  );
}

// ─── Main CruiseBooking ────────────────────────────────────────────────────

export default function CruiseBooking({ cruise, selectedCabin, currentUser, onBack, onExit }) {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  // activeCabin: cabin selected in CruiseDetails Cabins tab, passed as prop
  const [activeCabin, setActiveCabin] = useState(selectedCabin || null);
  // Always start at traveler info — cabin is selected before reaching this page
  const [step, setStep]           = useState("traveler");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError]         = useState(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsErr, setTermsErr]   = useState(false);
  const [errors, setErrors]       = useState({});
  const [bookingData, setBookingData] = useState(null);
  const [showPaymentFlow, setShowPaymentFlow] = useState(false);
  const [realBookingRef, setRealBookingRef] = useState(null);
  // The traveler tried to continue before picking a cabin for every passenger
  const [seatPrompt, setSeatPrompt] = useState(false);
  const seatMapRef = useRef(null);

  // The booking is paid — the countdown stops and closing the success screen
  // leaves the booking page
  const [paid, setPaid] = useState(false);
  const markPaid = useCallback(() => setPaid(true), []);
  // Called when the countdown below runs out (set once the inventory exists)
  const expireRef = useRef(null);
  const onCountdownExpire = useCallback(() => expireRef.current?.(), []);

  // 10-minute booking countdown — runs throughout booking including payment
  const { remaining, mins, secs, expired, restart: restartCountdown } = useBookingCountdown(paid, onCountdownExpire);

  const [formData, setFormData] = useState({
    passengers: 2,
    fullName: "", age: "", gender: "Male", passportId: "", email: "",
    countryCode: "+20", phone: "",
    // The cruise's start sailing date — the booking's travel date
    travelDate: String(cruise?.sailing_start_date || "").slice(0, 10), specialRequests: "",
    // One entry per additional passenger (passengers − 1) — the primary
    // traveler above already accounts for passenger #1. Email, phone, travel
    // date and special requests are primary-only (only the primary receives
    // the confirmation email and handles payment); additional passengers are
    // just identity details.
    travelers: [{ fullName: "", age: "", gender: "Male", passportId: "" }],
  });

  // Pre-fill from currentUser — detect country code from stored mobile_number
  useEffect(() => {
    if (!currentUser) return;
    const fullName = ((isAr && currentUser.full_name_ar) || currentUser.full_name || "").trim();

    const mobile = (currentUser.mobile_number || "").replace(/\s/g, "");
    let detectedCode = "+20";
    let localPhone = "";

    if (mobile.startsWith("+")) {
      const withoutPlus = mobile.slice(1);
      // Only use standard codes (no dashes), sorted longest-first to avoid prefix clashes
      const standardCodes = COUNTRY_CODES
        .filter(c => !c.code.includes("-"))
        .sort((a, b) => b.code.length - a.code.length);
      for (const { code } of standardCodes) {
        const digits = code.slice(1);
        if (withoutPlus.startsWith(digits)) {
          detectedCode = code;
          localPhone = withoutPlus.slice(digits.length);
          break;
        }
      }
      if (!localPhone) localPhone = withoutPlus;
    } else {
      localPhone = mobile;
    }

    setFormData((prev) => ({
      ...prev,
      fullName,
      email:       currentUser.email || "",
      phone:       localPhone,
      countryCode: detectedCode,
    }));
  }, [currentUser]);

  // Live ship seat map (cruises with cabin inventory): one cabin per passenger.
  // Cruises without inventory have no map and book exactly as before.
  const inventory = useMultiInventoryHold({ cruiseId: cruise?.id, requiredCount: formData.passengers });
  const cabinCodes = inventory.holds.map((h) => h.cabin_code);
  const seatsMissing = inventory.hasInventory && !inventory.isComplete;

  // The cabins on the map decide the cabin type (and price) of the booking;
  // without any, it is the type chosen on the cruise details page.
  const heldCabin = inventory.holds[0] || null;
  const bookingCabin = heldCabin
    ? {
        name: heldCabin.cabin_type,
        price_raw: Number(heldCabin.price) || 0,
        price: `$${(Number(heldCabin.price) || 0).toLocaleString()}`,
      }
    : activeCabin;

  // Leaving the page gives back the cabins that were not paid for
  const cruiseId = cruise?.id;
  useEffect(() => {
    if (!cruiseId) return undefined;
    return () => { releaseAllHolds(cruiseId, { keepalive: true }).catch(() => {}); };
  }, [cruiseId]);

  // Time is up: close the payment popup and give the cabins back right away,
  // so other travelers can book them. Nobody is signed out.
  expireRef.current = () => {
    setShowPaymentFlow(false);
    setSubmitting(false);
    setSeatPrompt(false);
    setError(null);
    inventory.releaseAll().catch(() => {});
  };

  // Start Again: a fresh window from the traveler step; typed details stay
  const startAgain = () => {
    setBookingData(null);
    setRealBookingRef(null);
    setTermsAccepted(false);
    setTermsErr(false);
    setStep("traveler");
    restartCountdown();
    inventory.refresh();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const exitBooking = () => (onExit || onBack)?.();

  // Fewer passengers than cabins picked → give the surplus cabins back
  const trimSeatSelection = (count) => {
    inventory.holds.slice(count).forEach((h) => { inventory.release(h.hold_id).catch(() => {}); });
  };

  // false (and the map scrolled into view) while a cabin is still missing
  const ensureSeatsPicked = () => {
    if (!seatsMissing) return true;
    setSeatPrompt(true);
    setStep("traveler");
    setTimeout(() => seatMapRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    return false;
  };

  const cabinPriceRaw = bookingCabin?.price_raw
    || parseInt((bookingCabin?.price || "$0").replace(/[^0-9]/g, ""), 10)
    || 0;
  // The amount charged — the same calculation the summary card shows
  // Every traveler's age (primary first) — the cruise's child fares go by it
  const travelerAges = [formData.age, ...(formData.travelers || []).map((tr) => tr.age)];
  const { total } = computeBookingPrice({
    basePrice: cruiseBasePrice(cruise),
    cabinPrice: cabinPriceRaw,
    passengers: formData.passengers,
    discountType: cruise?.discount_type || null,
    discountValue: cruise?.discount_value || 0,
    ages: travelerAges,
    childFares: childFaresOf(cruise),
  });

  const handlePay = async () => {
    if (!termsAccepted) { setTermsErr(true); return; }
    setTermsErr(false);
    if (!ensureSeatsPicked()) { setError(t("cb_cabins_expired")); return; }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`${API}/traveler/book`, {
        method: "POST",
        // Without this, the browser never sends the access_token cookie, so
        // the backend can never see who's logged in here — the booking gets
        // created with no account link at all (breaks traveler push
        // notifications, and "My Bookings" by account rather than by email).
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cruise_id:        cruise?.id,
          passengers:       formData.passengers,
          // Single "name as per passport" field — the backend joins
          // first_name + last_name, so the whole name rides in first_name.
          first_name:       formData.fullName.trim(),
          last_name:        "",
          email:            formData.email,
          phone:            `${formData.countryCode}${formData.phone}`,
          travel_date:      formData.travelDate || null,
          special_requests: formData.specialRequests || null,
          cabin_name:       bookingCabin?.name || null,
          cabin_price:      cabinPriceRaw || null,
          payment_method:   "card",
          locale:           i18n.language,
          // Cabins picked on the ship map + the token that holds them
          ...(inventory.holds.length > 0 ? {
            hold_token:     getHoldToken(),
            cabin_unit_ids: inventory.holds.map((h) => h.inventory_unit_id),
          } : {}),
          // Every passenger — primary first — so the e-ticket, confirmation
          // email and admin views all show every traveler filled in.
          travelers: [
            {
              first_name: formData.fullName.trim(), last_name: "",
              age: formData.age, gender: formData.gender, passport_id_no: formData.passportId,
              email: formData.email, phone: `${formData.countryCode}${formData.phone}`,
            },
            ...formData.travelers.map((tr) => ({
              first_name: tr.fullName.trim(), last_name: "",
              age: tr.age, gender: tr.gender, passport_id_no: tr.passportId,
            })),
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(typeof data.detail === "string" ? data.detail : t("cb_booking_failed"));
        if (res.status === 409) {
          // A picked cabin was taken meanwhile → show the live map again
          await inventory.refresh();
          setSeatPrompt(true);
          setStep("traveler");
        }
        return;
      }
      // Keep showing the booked cabin type once its cabins stop being "picks"
      if (bookingCabin) setActiveCabin(bookingCabin);
      setBookingData(data);
      setRealBookingRef(data.booking_reference);
      setShowPaymentFlow(true);
    } catch {
      setError(t("cb_network_error"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <section className="w-full bg-[#F7F9FC] min-h-screen py-10 text-[#1E293B] font-poppins">
        {/* Back button + timer row — back is at the very left edge */}
        <div className="flex items-center justify-between px-3 mb-6">
          <BackButton onClick={onBack} label={t("cb_back")} />

          {/* Compact session timer — top right */}
          <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border ${
            remaining < 2 * 60 * 1000
              ? "bg-red-50 border-red-300 text-red-600"
              : "bg-blue-50 border-blue-200 text-[#0160B5]"
          }`}>
            <svg className="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span className="font-mono font-bold">{String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}</span>
          </div>
        </div>
        <div className="max-w-6xl mx-auto px-4 lg:px-8">

          <Stepper currentStep={step} />

          {error && (
            <div className="mb-4 bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">{error}</div>
          )}

          {/* Ship seat map — above the traveler information */}
          {step === "traveler" && inventory.hasInventory && (
            <div ref={seatMapRef} className="mb-8 scroll-mt-6">
              {seatPrompt && seatsMissing && (
                <div className="mb-3 bg-amber-50 border border-amber-300 text-amber-800 rounded-xl px-4 py-3 text-sm font-medium" role="alert">
                  {t("cb_select_cabins_error", { selected: inventory.selectedCount, count: formData.passengers })}
                </div>
              )}
              <CabinSeatPicker
                inventory={inventory}
                isAr={isAr}
                preferredCabinType={bookingCabin?.name}
                // Continuing with a seat of another cabin type makes it the booked cabin
                onCabinTypeChange={(type, cabin) => setActiveCabin({
                  name: type,
                  price_raw: Number(cabin.price) || 0,
                  price: `$${(Number(cabin.price) || 0).toLocaleString()}`,
                })}
              />
            </div>
          )}

          <div className="flex flex-col lg:flex-row gap-8">
            {step === "traveler" && (
              <TravelerInfoStep
                cruise={cruise}
                formData={formData}
                setFormData={setFormData}
                errors={errors}
                setErrors={setErrors}
                onProceed={() => { if (ensureSeatsPicked()) setStep("review"); }}
                onBack={onBack}
                onPassengersChange={trimSeatSelection}
              />
            )}
            {step === "review" && (
              <ReviewStep
                cruise={cruise}
                formData={formData}
                cabinCodes={cabinCodes}
                onProceed={() => { if (ensureSeatsPicked()) setStep("payment"); }}
                onBack={() => setStep("traveler")}
              />
            )}
            {step === "payment" && (
              <PaymentStep
                total={total}
                onPay={handlePay}
                onBack={() => setStep("review")}
                submitting={submitting}
                termsAccepted={termsAccepted}
                setTermsAccepted={setTermsAccepted}
                termsErr={termsErr}
                setTermsErr={setTermsErr}
              />
            )}

            <div className="w-full lg:w-[360px]">
              <BookingSummary cruise={cruise} passengers={formData.passengers} selectedCabin={bookingCabin} cabinCodes={cabinCodes}
                ages={travelerAges} />
            </div>
          </div>
        </div>
      </section>

      {expired && <BookingExpiredModal onStartAgain={startAgain} onExit={exitBooking} />}

      {showPaymentFlow && bookingData && !expired && (
        <PaymentFlow
          total={bookingData.total_amount}
          bookingRef={bookingData.booking_reference}
          realBookingRef={realBookingRef}
          setRealBookingRef={setRealBookingRef}
          bookingPayload={{
            cruise_id:      cruise?.id,
            cruise_name:    cruise?.title,
            cabin_type:     bookingCabin?.name || null,
            cabin_price:    cabinPriceRaw,
            departure_date: formData.travelDate || null,
            return_date:    cruise?.sailing_end_date || null,
            duration:       cruise?.Duration || cruise?.duration || null,
            duration_text:  cruise?.Duration || cruise?.duration || null,
          }}
          travelerData={{
            name:    formData.fullName.trim(),
            email:   formData.email,
            contact: `${formData.countryCode}${formData.phone}`,
          }}
          cruiseName={(isAr && cruise?.title_ar) || cruise?.title || ""}
          image={cruise?.image || null}
          destination={cruise?.location || ""}
          nights={parseInt((cruise?.nights || "4").replace(/[^0-9]/g, ""), 10)}
          duration={cruise?.Duration || cruise?.duration || null}
          travelDates={formData.travelDate || ""}
          selectedCabin={bookingCabin?.name || "Standard"}
          countdown={paid ? null : remaining}
          initialPhase={5}
          onClose={() => {
            setShowPaymentFlow(false);
            // Booked → back to the cruise list (still signed in); otherwise
            // stay on the payment step to try again
            if (paid) exitBooking();
          }}
          onBack={() => { setShowPaymentFlow(false); setStep("payment"); }}
          onPaymentSuccess={markPaid}
        />
      )}
    </>
  );
}

