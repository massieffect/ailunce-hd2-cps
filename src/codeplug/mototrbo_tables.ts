// AUTO-DERIVED field table for MOTOTRBO Matrix CNV_PER_CMP_TYPE (channel record).
// Our own derived offset map (like hd2.ts / anytone.ts) — no vendor source. 133 fields, flat base 0, len 132.
export interface TrboField { name: string; off: number; bit: number; width: number; size: number; type: string; lov?: string; }
export const CHANNEL_FIELDS: TrboField[] = [
  { name: 'RXONLYEN', off: 0, bit: 7, width: 1, size: 1, type: 'Boolean' },
  { name: 'TOCEN', off: 0, bit: 6, width: 1, size: 1, type: 'Boolean' },
  { name: 'UTOSCANEN', off: 0, bit: 5, width: 1, size: 1, type: 'Boolean' },
  { name: 'BUSYLEDEN', off: 0, bit: 4, width: 1, size: 1, type: 'Boolean' },
  { name: 'TXINHXPLEN', off: 0, bit: 3, width: 2, size: 1, type: 'Byte', lov: 'TXINHXPLEN' },
  { name: 'UNMUTETYPE', off: 0, bit: 1, width: 2, size: 1, type: 'Byte', lov: 'UNMUTETYPE' },
  { name: 'PERSTYPE', off: 1, bit: 7, width: 8, size: 1, type: 'Byte', lov: 'PERSTYPE' },
  { name: 'TXREFFREQ', off: 2, bit: 7, width: 4, size: 1, type: 'Byte', lov: 'TXREFFREQ' },
  { name: 'RXREFFREQ', off: 2, bit: 3, width: 4, size: 1, type: 'Byte', lov: 'RXREFFREQ' },
  { name: 'TOTREKEYDELAY', off: 3, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'GPSRVRTPERSIT', off: 4, bit: -1, width: -1, size: 4, type: 'Int32', lov: 'GPSRVRTPERSIT' },
  { name: 'MLTSTPSNLTIND', off: 8, bit: 7, width: 1, size: 1, type: 'Boolean' },
  { name: 'RXSIGSQL', off: 8, bit: 6, width: 1, size: 1, type: 'Byte', lov: 'RXSIGSQL' },
  { name: 'ALLSYSCALLEN', off: 8, bit: 5, width: 1, size: 1, type: 'Boolean' },
  { name: 'VOXSTATE', off: 8, bit: 4, width: 1, size: 1, type: 'Boolean' },
  { name: 'TALKAROUNDEN', off: 8, bit: 3, width: 1, size: 1, type: 'Boolean' },
  { name: 'SLTASSGMNT', off: 8, bit: 2, width: 2, size: 1, type: 'Byte', lov: 'SLTASSGMNT' },
  { name: 'LONEWORKEN', off: 8, bit: 0, width: 1, size: 1, type: 'Boolean' },
  { name: 'TXCOMPUDPIPHEADEN', off: 9, bit: 7, width: 1, size: 1, type: 'Boolean', lov: 'TXCOMPUDPIPHEADEN' },
  { name: 'INTRPTMSGDLY', off: 9, bit: 6, width: 4, size: 1, type: 'Byte' },
  { name: 'VOICEPRIVACYEN', off: 9, bit: 2, width: 1, size: 1, type: 'Boolean' },
  { name: 'EMPHASEL', off: 9, bit: 1, width: 2, size: 1, type: 'Byte', lov: 'EMPHASEL' },
  { name: 'AFCEN', off: 10, bit: 7, width: 1, size: 1, type: 'Byte' },
  { name: 'OBTRUNKMODE', off: 10, bit: 6, width: 1, size: 1, type: 'Boolean' },
  { name: 'DEVMEDFORINDDATACALL', off: 10, bit: 5, width: 1, size: 1, type: 'Boolean' },
  { name: 'OPONTICH', off: 10, bit: 4, width: 1, size: 1, type: 'Boolean' },
  { name: 'TOTWRN', off: 10, bit: 3, width: 4, size: 1, type: 'Byte' },
  { name: 'DATALMT', off: 11, bit: 7, width: 2, size: 1, type: 'Byte' },
  { name: 'VOICELMT', off: 11, bit: 5, width: 2, size: 1, type: 'Byte' },
  { name: 'REVBURST', off: 11, bit: 3, width: 2, size: 1, type: 'Byte', lov: 'REVBURST' },
  { name: 'SQCHSET', off: 11, bit: 1, width: 1, size: 1, type: 'Byte' },
  { name: 'OPBEN', off: 11, bit: 0, width: 1, size: 1, type: 'Boolean' },
  { name: 'SCANPERSLISTIT', off: 12, bit: -1, width: -1, size: 4, type: 'Int32', lov: 'SCANPERSLISTIT' },
  { name: 'PLREQDATA', off: 16, bit: 7, width: 1, size: 1, type: 'Boolean' },
  { name: 'COMPSTATE', off: 16, bit: 6, width: 1, size: 1, type: 'Boolean' },
  { name: 'CHASSGNTYPE', off: 16, bit: 5, width: 1, size: 1, type: 'Byte', lov: 'CHASSGNTYPE' },
  { name: 'TXPWR', off: 16, bit: 4, width: 1, size: 1, type: 'Byte' },
  { name: 'SQCHCONT', off: 16, bit: 3, width: 4, size: 1, type: 'Byte' },
  { name: 'MLTSTSLTEN', off: 17, bit: 7, width: 2, size: 1, type: 'Byte', lov: 'MLTSTSLTEN' },
  { name: 'SYNCMODE', off: 17, bit: 5, width: 1, size: 1, type: 'Byte', lov: 'SYNCMODE' },
  { name: 'ADVRFAGC', off: 17, bit: 4, width: 3, size: 1, type: 'Byte', lov: 'ADVRFAGC' },
  { name: 'RXUNMUTE', off: 17, bit: 1, width: 2, size: 1, type: 'Byte', lov: 'RXUNMUTE' },
  { name: 'COLORCODE', off: 18, bit: 7, width: 4, size: 1, type: 'Byte' },
  { name: 'RXSIGTY', off: 18, bit: 3, width: 2, size: 1, type: 'Byte', lov: 'RXSIGTY' },
  { name: 'PRVTCLSTPOP', off: 18, bit: 1, width: 2, size: 1, type: 'Byte' },
  { name: 'RDIPCSINHSTT', off: 19, bit: 7, width: 1, size: 1, type: 'Boolean' },
  { name: 'HCS', off: 19, bit: 6, width: 2, size: 1, type: 'Byte', lov: 'HCS' },
  { name: 'LOSTAUDTONEINTERVAL', off: 19, bit: 4, width: 5, size: 1, type: 'Byte' },
  { name: 'SPKRSTATE', off: 20, bit: 7, width: 1, size: 1, type: 'Boolean' },
  { name: 'TOT', off: 20, bit: 6, width: 6, size: 1, type: 'Byte' },
  { name: 'SCANREMCARSQCH', off: 20, bit: 0, width: 1, size: 1, type: 'Boolean' },
  { name: 'MYCALLADCRTR', off: 21, bit: 7, width: 3, size: 1, type: 'Byte', lov: 'MYCALLADCRTR' },
  { name: 'VOICECALLINT', off: 21, bit: 4, width: 1, size: 1, type: 'Boolean' },
  { name: 'CAPPLUSBEACONINTERVAL', off: 21, bit: 3, width: 4, size: 1, type: 'Byte' },
  { name: 'MTSTFCCTP1RSSITHRSHD', off: 22, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'S2SCHGPSWDSZ', off: 23, bit: 7, width: 4, size: 1, type: 'Byte', lov: 'S2SCHGPSWDSZ' },
  { name: 'SCHGPSWDSZ', off: 23, bit: 3, width: 4, size: 1, type: 'Byte', lov: 'SCHGPSWDSZ' },
  { name: 'TXSIGSYSIT', off: 24, bit: -1, width: -1, size: 4, type: 'Int32', lov: 'TXSIGSYSIT' },
  { name: 'EMSYSIT', off: 28, bit: -1, width: -1, size: 4, type: 'Int32', lov: 'EMSYSIT' },
  { name: 'TGLISTIT', off: 32, bit: -1, width: -1, size: 4, type: 'Int32', lov: 'TGLISTIT' },
  { name: 'TXFREQ', off: 36, bit: 31, width: 32, size: 4, type: 'UInt32' },
  { name: 'RXFREQ', off: 40, bit: 31, width: 32, size: 4, type: 'UInt32' },
  { name: 'PLDEV', off: 44, bit: 7, width: 4, size: 1, type: 'Byte' },
  { name: 'PHONEGWEN', off: 44, bit: 3, width: 2, size: 1, type: 'Byte', lov: 'PHONEGWEN' },
  { name: 'IFFILTER', off: 44, bit: 2, width: 1, size: 1, type: 'Byte', lov: 'IFFILTER' },
  { name: 'TXDEV', off: 44, bit: 1, width: 2, size: 1, type: 'Byte', lov: 'TXDEV' },
  { name: 'CHNLBWDTH', off: 45, bit: 7, width: 8, size: 1, type: 'Byte', lov: 'CHNLBWDTH' },
  { name: 'S2SCHGPSPRWDRSV', off: 46, bit: 7, width: 3, size: 1, type: 'Byte', lov: 'S2SCHGPSPRWDRSV' },
  { name: 'S1SCHGPSPRWDRSV', off: 46, bit: 4, width: 3, size: 1, type: 'Byte', lov: 'S1SCHGPSPRWDRSV' },
  { name: 'S2SCHGPSSLTEN', off: 46, bit: 1, width: 1, size: 1, type: 'Boolean' },
  { name: 'S1SCHGPSSLTEN', off: 46, bit: 0, width: 1, size: 1, type: 'Boolean' },
  { name: 'S2SCHGPSSLBRDKTOT', off: 47, bit: 7, width: 3, size: 1, type: 'Byte' },
  { name: 'S1SCHGPSSLBRDKTOT', off: 47, bit: 4, width: 3, size: 1, type: 'Byte' },
  { name: 'RGSTONRMG', off: 47, bit: 1, width: 1, size: 1, type: 'Boolean' },
  { name: 'TRTEN', off: 47, bit: 0, width: 1, size: 1, type: 'Boolean' },
  { name: 'TXTTPLFREQ', off: 48, bit: 15, width: 16, size: 2, type: 'UInt16' },
  { name: 'RXTPLFREQ', off: 50, bit: 15, width: 16, size: 2, type: 'UInt16' },
  { name: 'TXSQCHTY', off: 52, bit: 7, width: 2, size: 1, type: 'Byte', lov: 'TXSQCHTY' },
  { name: 'XSQCHTY', off: 52, bit: 5, width: 2, size: 1, type: 'Byte', lov: 'XSQCHTY' },
  { name: 'USELD', off: 52, bit: 3, width: 1, size: 1, type: 'Byte', lov: 'USELD' },
  { name: 'ARSEN', off: 52, bit: 2, width: 1, size: 1, type: 'Boolean' },
  { name: 'TXDPLINV', off: 52, bit: 1, width: 1, size: 1, type: 'Boolean' },
  { name: 'RXDPLINV', off: 52, bit: 0, width: 1, size: 1, type: 'Boolean' },
  { name: 'S2SCHGPSDLCNT', off: 53, bit: 7, width: 4, size: 1, type: 'Byte' },
  { name: 'S1SCHGPSDLCNT', off: 53, bit: 3, width: 4, size: 1, type: 'Byte' },
  { name: 'UKPPERS', off: 54, bit: -1, width: -1, size: 4, type: 'Int32', lov: 'UKPPERS' },
  { name: 'SYSTEMCONTROLLERMODE', off: 58, bit: 7, width: 1, size: 1, type: 'Boolean' },
  { name: 'LCPRPTDRWACEN', off: 58, bit: 6, width: 1, size: 1, type: 'Boolean' },
  { name: 'LCPALATRM', off: 58, bit: 5, width: 1, size: 1, type: 'Boolean' },
  { name: 'SCHGPSEN', off: 58, bit: 4, width: 1, size: 1, type: 'Boolean' },
  { name: 'EMCALINDEN', off: 58, bit: 3, width: 1, size: 1, type: 'Boolean' },
  { name: 'EMALRMINDEN', off: 58, bit: 2, width: 1, size: 1, type: 'Boolean' },
  { name: 'EMACKALERTEN', off: 58, bit: 1, width: 1, size: 1, type: 'Boolean' },
  { name: 'EMACKEN', off: 58, bit: 0, width: 1, size: 1, type: 'Boolean' },
  { name: 'DIGITALORANALOGBSI', off: 59, bit: 4, width: 1, size: 1, type: 'Byte', lov: 'DIGITALORANALOGBSI' },
  { name: 'PHONEGWEN', off: 59, bit: 3, width: 3, size: 1, type: 'Byte', lov: 'PHONEGWEN' },
  { name: 'NAIPHONEEN', off: 59, bit: 0, width: 1, size: 1, type: 'Boolean' },
  { name: 'CNVPERSALIAS', off: 60, bit: -1, width: -1, size: 32, type: 'String' },
  { name: 'RXSIGSYSIT', off: 92, bit: -1, width: -1, size: 4, type: 'Int32', lov: 'RXSIGSYSIT' },
  { name: 'TXTDPLCD', off: 96, bit: 15, width: 16, size: 2, type: 'UInt16' },
  { name: 'RXDPLCD', off: 98, bit: 15, width: 16, size: 2, type: 'UInt16' },
  { name: 'ENHCPRVCYIT', off: 100, bit: -1, width: -1, size: 4, type: 'Int32', lov: 'ENHCPRVCYIT' },
  { name: 'STSRCHLSTIT', off: 104, bit: -1, width: -1, size: 4, type: 'Int32', lov: 'STSRCHLSTIT' },
  { name: 'TRUNKCHANLISTIT', off: 108, bit: -1, width: -1, size: 4, type: 'Int32', lov: 'TRUNKCHANLISTIT' },
  { name: 'DATAREVCHANLISTIT', off: 112, bit: -1, width: -1, size: 4, type: 'Int32', lov: 'DATAREVCHANLISTIT' },
  { name: 'CAPPLUSCHANNUMSLOT1', off: 116, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'CAPPLUSCHANNUMSLOT2', off: 117, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'SQUELCHLEVELSETTING', off: 118, bit: 7, width: 4, size: 1, type: 'Byte' },
  { name: 'CAPPLUSPREFLEV', off: 118, bit: 3, width: 4, size: 1, type: 'Byte', lov: 'CAPPLUSPREFLEV' },
  { name: 'REPEATERSQUELCHSETTING', off: 119, bit: 7, width: 2, size: 1, type: 'Byte' },
  { name: 'S2SCF', off: 119, bit: 5, width: 1, size: 1, type: 'Boolean' },
  { name: 'S1SCF', off: 119, bit: 4, width: 1, size: 1, type: 'Boolean' },
  { name: 'WIRELINEMUTEGPIOINDEX', off: 119, bit: 3, width: 4, size: 1, type: 'Byte', lov: 'WIRELINEMUTEGPIOINDEX' },
  { name: 'PHONESYSIT', off: 120, bit: -1, width: -1, size: 4, type: 'Int32', lov: 'PHONESYSIT' },
  { name: 'LCPSTLSTIT', off: 124, bit: -1, width: -1, size: 4, type: 'Int32', lov: 'LCPSTLSTIT' },
  { name: 'RASDATAITEM', off: 128, bit: -1, width: -1, size: 4, type: 'Int32', lov: 'RASDATAITEM' },
  { name: 'EMERALDREPEATERIDENTIFICATION', off: 132, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'NRANDWAIT', off: 133, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'TREGWINDOW', off: 134, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'RFCOMONENTROLE', off: 135, bit: 7, width: 8, size: 1, type: 'Byte', lov: 'RFCOMONENTROLE' },
  { name: 'PHYSICALCHANNELNUMBER', off: 136, bit: 15, width: 16, size: 2, type: 'UInt16' },
  { name: 'CONTROLCHANNELTYPE', off: 138, bit: 4, width: 1, size: 1, type: 'Byte' },
  { name: 'CHANPRELEVEL', off: 138, bit: 3, width: 3, size: 1, type: 'Byte' },
  { name: 'EMERALDREPEATERREDUNDANCYGROUPID', off: 138, bit: 0, width: 1, size: 1, type: 'Byte', lov: 'EMERALDREPEATERREDUNDANCYGROUPID' },
  { name: 'ROUTEGATEWAYIP0', off: 140, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'ROUTEGATEWAYIP1', off: 141, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'ROUTEGATEWAYIP2', off: 142, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'ROUTEGATEWAYIP3', off: 143, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'SUBSETMASK0', off: 144, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'SUBSETMASK1', off: 145, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'SUBSETMASK2', off: 146, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'SUBSETMASK3', off: 147, bit: 7, width: 8, size: 1, type: 'Byte' },
  { name: 'EMERALDSITEALIAS', off: 148, bit: -1, width: -1, size: 32, type: 'String' },
];
// AUTO-DERIVED enum tables for MOTOTRBO channel fields (our own map; readable labels).
export interface TrboEnum { value: number; label: string; }
export const CHANNEL_ENUMS: Record<string, TrboEnum[]> = {
  "ADVRFAGC": [{ value: 1, label: "Standard" }, { value: 2, label: "Enhanced" }, { value: 0, label: "Disabled" }],
  "CAPPLUSPREFLEV": [{ value: 1, label: "Id1" }, { value: 2, label: "Id2" }, { value: 3, label: "Id3" }, { value: 4, label: "Id4" }, { value: 5, label: "Id5" }, { value: 6, label: "Id6" }, { value: 7, label: "Id7" }, { value: 8, label: "Id8" }, { value: 9, label: "Id9" }, { value: 10, label: "Id10" }, { value: 0, label: "Id0" }],
  "CHASSGNTYPE": [{ value: 0, label: "Domestic" }, { value: 1, label: "Intrntionl" }],
  "CHNLBWDTH": [{ value: 50, label: "12.5 kHz" }, { value: 80, label: "20 kHz" }, { value: 100, label: "25 kHz" }],
  "DATAREVCHANLISTIT": [{ value: 0, label: "None" }],
  "DIGITALORANALOGBSI": [{ value: 0, label: "Analogbsi" }, { value: 1, label: "Digitalbsi" }],
  "EMERALDREPEATERREDUNDANCYGROUPID": [{ value: 0, label: "Str 0" }, { value: 1, label: "Str 1" }],
  "EMPHASEL": [{ value: 0, label: "None" }, { value: 3, label: "De+Pre-emphasis" }, { value: 1, label: "De-emphasis" }, { value: 2, label: "Pre-emphasis" }],
  "EMSYSIT": [{ value: 0, label: "None" }],
  "ENHCPRVCYIT": [{ value: 0, label: "None" }],
  "GPSRVRTPERSIT": [{ value: 0, label: "None" }, { value: 65535, label: "Selected" }],
  "HCS": [{ value: 0, label: "None" }, { value: 1, label: "Companding" }, { value: 2, label: "Flutter Fighter" }, { value: 3, label: "HearClear" }],
  "IFFILTER": [{ value: 0, label: "Wide" }, { value: 1, label: "Narrow" }],
  "LCPSTLSTIT": [{ value: 0, label: "None" }],
  "MLTSTSLTEN": [{ value: 0, label: "None" }, { value: 1, label: "Multisiteslot1" }, { value: 2, label: "Multisiteslot2" }, { value: 3, label: "Slot1And2" }],
  "MYCALLADCRTR": [{ value: 0, label: "Always" }, { value: 1, label: "Follow Admit Criteria" }, { value: 2, label: "Transmitter Interrupt" }],
  "PERSTYPE": [{ value: 0, label: "Analog" }, { value: 1, label: "Digital" }, { value: 2, label: "Capplussysconv" }, { value: 3, label: "Capplusvoiceconv" }, { value: 4, label: "Capplusdataconv" }, { value: 6, label: "Linkedcapplussysconv" }, { value: 5, label: "Dmm" }, { value: 7, label: "Linkedcapplusvoiceconv" }, { value: 8, label: "Linkedcapplusdataconv" }, { value: 9, label: "Dmr3Trunking" }, { value: 10, label: "Wave" }],
  "PHONEGWEN": [{ value: 0, label: "None" }, { value: 1, label: "Multisiteslot1" }, { value: 2, label: "Multisiteslot2" }, { value: 3, label: "Slot1And2" }, { value: 4, label: "Slot1And2Withpreconf1" }, { value: 5, label: "Slot1And2Withpreconf2" }],
  "PHONESYSIT": [{ value: 0, label: "None" }],
  "RASDATAITEM": [{ value: 0, label: "None" }],
  "REVBURST": [{ value: 0, label: "None" }, { value: 1, label: "Nonstndrd" }, { value: 2, label: "Standard" }],
  "RFCOMONENTROLE": [{ value: 0, label: "Trafficchannel" }, { value: 1, label: "Candidatecontrolchanne" }, { value: 2, label: "Datarevert" }],
  "RXREFFREQ": [{ value: 0, label: "Default" }, { value: 2, label: "Str 5Pt6Mhz" }, { value: 1, label: "Str 8Pt4Mhz" }, { value: 4, label: "Str 3Pt36Mhz" }, { value: 3, label: "Str 4Pt2Mhz" }],
  "RXSIGSQL": [{ value: 0, label: "And" }, { value: 1, label: "Or" }],
  "RXSIGSYSIT": [{ value: 0, label: "None" }],
  "RXSIGTY": [{ value: 0, label: "Normal" }, { value: 1, label: "Limited" }, { value: 2, label: "Digital" }],
  "RXUNMUTE": [{ value: 0, label: "Nosqchnormsqch" }, { value: 1, label: "Dataorsqchorselsqch" }, { value: 2, label: "Dataandsquelch" }, { value: 3, label: "Dgtlcarrsqch" }],
  "S1SCHGPSPRWDRSV": [{ value: 0, label: "None" }, { value: 1, label: "Str 45" }, { value: 2, label: "Str 60" }, { value: 3, label: "Str 75" }, { value: 4, label: "Str 90" }],
  "S2SCHGPSPRWDRSV": [{ value: 0, label: "None" }, { value: 1, label: "Str 45" }, { value: 2, label: "Str 60" }, { value: 3, label: "Str 75" }, { value: 4, label: "Str 90" }],
  "S2SCHGPSWDSZ": [{ value: 0, label: "Id0" }, { value: 1, label: "Id1" }, { value: 2, label: "Id2" }, { value: 5, label: "Id5" }, { value: 6, label: "Id6" }, { value: 7, label: "Id7" }, { value: 8, label: "Id8" }, { value: 9, label: "Id9" }, { value: 10, label: "Id10" }],
  "SCANPERSLISTIT": [{ value: 0, label: "Id None" }],
  "SCHGPSWDSZ": [{ value: 1, label: "Id1" }, { value: 2, label: "Id2" }, { value: 5, label: "Id5" }, { value: 6, label: "Id6" }, { value: 7, label: "Id7" }, { value: 8, label: "Id8" }, { value: 9, label: "Id9" }, { value: 10, label: "Id10" }],
  "SLTASSGMNT": [{ value: 1, label: "Slot1" }, { value: 2, label: "Slot2" }],
  "STSRCHLSTIT": [{ value: 0, label: "Id None" }],
  "SYNCMODE": [{ value: 0, label: "Synchrnous" }, { value: 1, label: "Asynchrnous" }],
  "TGLISTIT": [{ value: 0, label: "None" }],
  "TRUNKCHANLISTIT": [{ value: 0, label: "None" }],
  "TXCOMPUDPIPHEADEN": [{ value: 0, label: "None" }, { value: 1, label: "Msi Udp Header" }, { value: 2, label: "Dmr Udp Header" }],
  "TXDEV": [{ value: 0, label: "Str Disabled" }, { value: 1, label: "Id4" }, { value: 2, label: "Id5" }, { value: 3, label: "Id2Pt5" }],
  "TXINHXPLEN": [{ value: 0, label: "Always" }, { value: 1, label: "Correct PL" }, { value: 2, label: "Channel Free" }, { value: 3, label: "Color Code Free" }, { value: 4, label: "Pasttpldpllockout" }, { value: 5, label: "Carriergonetimerexpired" }, { value: 6, label: "Tpldplnotdetected" }, { value: 7, label: "Notpldplorpasttpldpl" }, { value: 8, label: "Chnlfreeornotpldplbutpasttpldpl" }],
  "TXREFFREQ": [{ value: 0, label: "Default" }, { value: 2, label: "Str 5Pt6Mhz" }, { value: 1, label: "Str 8Pt4Mhz" }, { value: 4, label: "Str 3Pt36Mhz" }, { value: 3, label: "Str 4Pt2Mhz" }],
  "TXSIGSYSIT": [{ value: 0, label: "None" }],
  "TXSQCHTY": [{ value: 0, label: "None (CSQ)" }],
  "UKPPERS": [{ value: 0, label: "None" }],
  "UNMUTETYPE": [{ value: 0, label: "Std Unmute, Mute" }, { value: 1, label: "And Unmute, Mute" }, { value: 2, label: "And Unmute, Or Mute" }],
  "USELD": [{ value: 0, label: "Off" }, { value: 1, label: "On" }],
  "WIRELINEMUTEGPIOINDEX": [{ value: 0, label: "None" }, { value: 2, label: "Gpio2" }, { value: 3, label: "Gpio3" }, { value: 5, label: "Gpio5" }, { value: 6, label: "Gpio6" }, { value: 7, label: "Gpio7" }, { value: 8, label: "Gpio8" }, { value: 10, label: "Gpio10" }],
  "XSQCHTY": [{ value: 0, label: "None (CSQ)" }],
};
// AUTO-DERIVED General Settings (RAD_CFG 0x000A) field table — our own map; labels = exact CPS
// UINames (FieldAttribute.PCR.GeneralSettings), offsets/bits from RAD_CFG_CMP_TYPE. Visible+editable.
// blk = source ISH item type (default RAD_CFG_CMP_TYPE 0x0a). min/step: CPS value = min + raw*step
// (FieldAttribute.PCR.GeneralSettings Min/Step; raw is the stored bitfield/int). Power (Numeric) step 0.1 W.
export const GENSET_FIELDS: Array<{ name: string; label: string; off: number; bit: number; width: number; size: number; type: string; ftype: string; lov?: string; min?: number; step?: number; max?: number; blk?: number }> = [
  // Top section (OEM General Settings): Radio Name (UTF-16 @0x82), Radio ID (u32 @0xa2), Site Search Timer.
  { name: "RC_RADIONAME", label: "Radio Name", off: 130, bit: -1, width: -1, size: 32, type: "String", ftype: "String" },
  { name: "RC_RADIOID", label: "Radio ID", off: 162, bit: -1, width: -1, size: 4, type: "UInt32", ftype: "Int", min: 1, step: 1, max: 16776415 },
  { name: "RC_DISENLED", label: "Disable All LEDs", off: 0, bit: 7, width: 1, size: 1, type: "Boolean", ftype: "Bool" },
  { name: "RC_DIGCFIENABLE", label: "Channel Free Indication Tone", off: 1, bit: 7, width: 1, size: 1, type: "Boolean", ftype: "Bool" },
  { name: "RC_DISABLEALLT", label: "Disable All Tones", off: 1, bit: 3, width: 1, size: 1, type: "Boolean", ftype: "Bool" },
  { name: "RC_ESCALRTEN", label: "Escalert Tone", off: 1, bit: 2, width: 1, size: 1, type: "Boolean", ftype: "Bool" },
  // Talk Permit Tone — on his Matrix radio the CPS shows ONE dropdown (RC_GUITPT_Lov None/Digital/Analog/
  // Analog and Digital) but there is NO flat RC_GUITPT field in the Matrix CPLayout: it is a UI COMPOSITE of
  // two stored bits, RC_TPTEN (byte1 b5 = digital) + RC_ANLGTPTEN (byte254 b1 = analog). value = TPTEN |
  // (ANLGTPTEN<<1) → matches the lov (NONE=0/DIGITALCHOICE=1/ANALOGCHOICE=2/ANALOGANDDIGITAL=3). Both bit
  // offsets byte-validated from the Matrix CPLayout; composite read/write is special-cased in the codec by
  // name (the off/bit here = the digital TPTEN bit, used only as its block/display anchor). His sample reads
  // TPTEN=1/ANLGTPTEN=0 → "Digital". Labels: lov tokens + OEM help wording ("Analog and Digital").
  { name: "RC_GUITPT", label: "Talk Permit Tone", off: 1, bit: 5, width: 1, size: 1, type: "Byte", ftype: "List", lov: "RC_GUITPT_Lov" },
  { name: "RC_OORIND", label: "Out of Range Indication", off: 1, bit: 1, width: 2, size: 1, type: "Byte", ftype: "List", lov: "RC_OORIND" },
  { name: "RC_LBATCHIRPINT", label: "RX Low Battery Interval (sec)", off: 2, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 5, max: 930 },
  { name: "RC_STALRTONE", label: "Self Test Pass Tone", off: 3, bit: 7, width: 1, size: 1, type: "Boolean", ftype: "Bool" },
  { name: "RC_INTMICAGCEN", label: "Analog Mic AGC", off: 4, bit: 6, width: 1, size: 1, type: "Boolean", ftype: "Bool" },
  { name: "RC_GRPCALLTB", label: "Talkaround Group Call Hang Time (ms)", off: 12, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 500, max: 7000 },
  { name: "RC_PRIVCALLTB", label: "Talkaround Private Call Hang Time (ms)", off: 13, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 500, max: 7000 },
  { name: "RC_PCENEN", label: "Private Calls", off: 17, bit: 0, width: 1, size: 1, type: "Byte", ftype: "Bool" },
  { name: "RC_VOXSENT", label: "VOX Sensitivity", off: 18, bit: 2, width: 3, size: 1, type: "Byte", ftype: "List", lov: "RC_VOXSENT" },
  { name: "RC_ALRTONEVOLOFF", label: "Volume Offset (dB)", off: 20, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: -25, step: 1, max: 25 },
  { name: "RC_INTANLGFX", label: "Analog Mic Gain (dB)", off: 26, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: -20, step: 1, max: 31 },
  { name: "RC_IXTDIGFX", label: "Digital Mic Gain (dB)", off: 28, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: -30, step: 1, max: 45 },
  { name: "RC_SIT", label: "SIT (ms)", off: 94, bit: 7, width: 4, size: 1, type: "Byte", ftype: "Int", min: 1000, step: 500, max: 7000 },
  { name: "RC_GRPCALLHT", label: "Group Call Hang Time (ms)", off: 94, bit: 3, width: 4, size: 1, type: "Byte", ftype: "Int", min: 0, step: 500, max: 7000 },
  { name: "RC_PRVTCALLHT", label: "Private Call Hang Time (ms)", off: 95, bit: 7, width: 4, size: 1, type: "Byte", ftype: "Int", min: 0, step: 500, max: 7000 },
  { name: "RC_EMERCALLHT", label: "Emergency Call Hang Time (ms)", off: 95, bit: 3, width: 4, size: 1, type: "Byte", ftype: "Int", min: 0, step: 500, max: 7000 },
  { name: "RC_ACTMICSRC", label: "Hot Mic Source", off: 96, bit: 7, width: 2, size: 1, type: "Byte", ftype: "List", lov: "RC_ACTMICSRC" },
  { name: "RC_DROPOUTDELAYTMR", label: "Call Hang Time (sec)", off: 96, bit: 5, width: 4, size: 1, type: "Byte", ftype: "Int", min: 0, step: 1, max: 7 },
  { name: "RC_MICOHDISPLEN", label: "Off-Hook Disables PL", off: 96, bit: 0, width: 1, size: 1, type: "Boolean", ftype: "Bool" },
  { name: "RC_BATTERYSAVEPREEN", label: "Preamble", off: 97, bit: 4, width: 1, size: 1, type: "Boolean", ftype: "Bool" },
  { name: "RC_DELPERSISLRRPREQ", label: "Delete", off: 97, bit: 3, width: 1, size: 1, type: "Boolean", ftype: "Bool" },
  { name: "RC_SAVEPLRRPREQ", label: "Save", off: 97, bit: 2, width: 1, size: 1, type: "Boolean", ftype: "Bool" },
  { name: "RC_DCONLYMODE", label: "DC Operation Only", off: 99, bit: 7, width: 1, size: 1, type: "Boolean", ftype: "Bool" },
  { name: "RC_DCADCRWMNTEN", label: "Unlink Monitor", off: 99, bit: 4, width: 1, size: 1, type: "Boolean", ftype: "Bool" },
  { name: "RC_DGTLMICAGCEN", label: "Digital Mic AGC", off: 99, bit: 3, width: 1, size: 1, type: "Boolean", ftype: "Bool" },
  { name: "RC_MICSELRULE", label: "Mic Selection Rule", off: 106, bit: 7, width: 2, size: 1, type: "Byte", ftype: "List", lov: "RC_MICSELRULE" },
  { name: "RC_BEACONINT", label: "Beacon Interval (sec)", off: 106, bit: 5, width: 6, size: 1, type: "Byte", ftype: "Int", min: 10, step: 10, max: 600 },
  { name: "RC_CPPASSWORD", label: "Codeplug Password", off: 108, bit: -1, width: -1, size: 16, type: "String", ftype: "String" },
  { name: "RC_TXLOWPWR1", label: "Band 1 TX Low Power (W)", off: 126, bit: 15, width: 16, size: 2, type: "UInt16", ftype: "Numeric", min: 0, step: 0.1 },
  { name: "RC_TXHGHPWR1", label: "Band 1 TX High Power (W)", off: 128, bit: 15, width: 16, size: 2, type: "UInt16", ftype: "Numeric", min: 0, step: 0.1 },
  { name: "RC_DMBATTSVROPEN", label: "Receive", off: 254, bit: 2, width: 1, size: 1, type: "Boolean", ftype: "Bool" },
  { name: "RC_STFNDWTTMR", label: "Site Search Timer (sec)", off: 288, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 1, max: 255 },
  { name: "RC_LONEWORKRESPTMR", label: "Response Timer (min)", off: 292, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 1, max: 255 },
  { name: "RC_LONEWORKREMTMR", label: "Reminder Timer (sec)", off: 293, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 1, max: 255 },
  { name: "RC_TXLOWPWR2", label: "Band 2 TX Low Power (W)", off: 304, bit: 15, width: 16, size: 2, type: "UInt16", ftype: "Numeric", min: 0, step: 0.1 },
  { name: "RC_TXHGHPWR2", label: "Band 2 TX High Power (W)", off: 306, bit: 15, width: 16, size: 2, type: "UInt16", ftype: "Numeric", min: 0, step: 0.1 },
  { name: "RC_CODEPLUGPASSWORDPOLICY", label: "Check for Password", off: 310, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "RC_CODEPLUGPASSWORDPOLICY" },
  // ── cross-block General Settings fields (singleton config blocks present in his codeplug) ──
  { name: "GPS_GPSEN", label: "GPS", off: 1, bit: 0, width: 1, size: 1, type: "Boolean", ftype: "Bool", blk: 0x6f },
  { name: "PSWD_RADIOLCEN", label: "Radio Lock Enable", off: 8, bit: 0, width: 1, size: 1, type: "Boolean", ftype: "Bool", blk: 0x7c },
  { name: "PSWD_PSWDDATA", label: "Radio Lock Password", off: 0, bit: -1, width: -1, size: 8, type: "String", ftype: "String", blk: 0x7c },
  { name: "SURC_HWLSPRSEN", label: "AF Suppressor", off: 1, bit: 7, width: 1, size: 1, type: "Boolean", ftype: "Bool", blk: 0x7d },
  { name: "SURC_TSTMDEN", label: "Test Mode", off: 6, bit: 6, width: 1, size: 1, type: "Boolean", ftype: "Bool", blk: 0x7d },
  { name: "SURC_ARSINITDLY", label: "ARS Initialization Delay (min)", off: 3, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 30, max: 240, blk: 0x7d },
  { name: "SURC_CALLALTTNDUR", label: "Call Alert Tone Duration (sec)", off: 4, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 5, max: 1200, blk: 0x7d },
  { name: "SURC_TXTMSGALTTNDUR", label: "Text Message Alert Tone Duration (min)", off: 11, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 1, max: 60, blk: 0x7d },
  { name: "CTMSG_SCANPREAMBLEDUR", label: "TX Preamble Duration (ms)", off: 2, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 60, max: 8640, blk: 0x6b },
  // Monitor Type (CNV_RAD_CMP_TYPE 0x26, "All" models incl. Matrix; CR_MONTYPE byteOff0 bit4 1-bit).
  { name: "CR_MONTYPE", label: "Monitor Type", off: 0, bit: 4, width: 1, size: 1, type: "Byte", ftype: "List", lov: "CR_MONTYPE", blk: 0x26 },
  // Privacy Type (RC_PRVCYSVCTP, RAD_CFG off3 bits1:0) — the radio's voice-privacy scheme. Shown by
  // the OEM CPS report+help; his CFS_ENHPRIVACY=1 so all 3 options apply. 0 None / 1 Basic / 2 Enhanced
  // (Lov RC_PRVCYSVCTP_Lov, labels from RF resx). His = None. The Enhanced key LIST is read-only/absent
  // here (PRIVACY_SERVICE 0x73 / ENHPRI 0xFAB expose 0 editable fields in the metadata).
  { name: "RC_PRVCYSVCTP", label: "Privacy Type", off: 3, bit: 1, width: 2, size: 1, type: "Byte", ftype: "List", lov: "RC_PRVCYSVCTP_Lov" },
  // Quik-Call II / Sel-Call radio-wide behaviour (RAD_CFG). The QCII/Sel-Call SYSTEM block (3998) is
  // NEO/Morpheus-only (not shown on a_MATRIX), but these 5 RAD_CFG fields ARE a_MATRIX-visible AND
  // rendered on his XPR 6550 (OEM IMG_0387 Signaling Systems > Analog section). Validated byte-exact vs
  // his real RAD_CFG (= the IMG_0387 codeplug): byte301=0x58 → Call Alert on / Sel Call Encode on /
  // Sel Call Tone bit5=0=Always / Hang Time 4000 ms; byte302=10 → Auto Reset 10 s. (Massi groups these
  // RAD_CFG analog fields on the General Settings screen, per the one-canonical-nav rule.)
  // ⚠️ CORRECTION 2026-12-17: RC_QCIIBASICSELCALL "Sel Call Tone" was previously called "ModelTiering-
  // hidden for a_MATRIX, so correctly omitted" — WRONG. IMG_0387 shows it on his radio as a dropdown
  // (Always/Pre). The ModelTiering inference lost to the actual CPS screen (THE MAIN RULE).
  { name: "RC_QCIICALLALERTENCODE", label: "Call Alert Encode", off: 301, bit: 6, width: 1, size: 1, type: "Byte", ftype: "Bool" },
  { name: "RC_QCIISELCALLENCODE", label: "Sel Call Encode", off: 301, bit: 4, width: 1, size: 1, type: "Byte", ftype: "Bool" },
  // Sel Call Tone (RC_QCIIBASICSELCALL @301 bit5): Lov 0=Always / 1=Pre (help order; his real bit5=0 reads
  // "Always", matching IMG_0387). Defines when the Radio ID is sent during a Selective Call.
  { name: "RC_QCIIBASICSELCALL", label: "Sel Call Tone", off: 301, bit: 5, width: 1, size: 1, type: "Byte", ftype: "List", lov: "RC_QCIIBASICSELCALL_Lov" },
  { name: "RC_SECAHTTIMER", label: "Sel Call Hang Time (ms)", off: 301, bit: 3, width: 4, size: 1, type: "Byte", ftype: "Int", min: 0, step: 500, max: 7000 },
  { name: "RC_QCIIAUTORESETTIMER", label: "Auto Reset Timer (sec)", off: 302, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 1, max: 255 },
];
// ── Accessories screen ── the only accessory-connector fields a portable (XPR 6550) actually
// exposes: Volume Control (ACCESSORY_CONNECTOR 0x6d), and the accessory mic gains (RAD_CFG).
// The vendor's Accessories page is mostly repeater/wireline/GPIO (GCAI_MAP/BASE_REPEATER) and
// newer-model (NEO/MORPHEUS) blocks — none present in a portable's codeplug. Cable Type
// (ACCY_3RDPPCBLMD) IS a_MATRIX-visible (ModelTiering Share: <IsVisible option="a_MATRIX"/>) and
// present in the Matrix CPLayout — his real codeplug stores it in the 0x6d block (byteOff1, =0
// Motorola Solutions). The value list is the single-connector subset for his portable: MBPTT is
// a_MATRIX-hidden, DEFAULT is subscriber-hidden, and FRONT/REAR variants are mobile dual-connector.
export const ACCY_FIELDS: typeof GENSET_FIELDS = [
  { name: "ACCY_VOLCTRLEN", label: "Volume Control", off: 0, bit: 0, width: 1, size: 1, type: "Byte", ftype: "Bool", blk: 0x6d },
  { name: "ACCY_3RDPPCBLMD", label: "Cable Type", off: 1, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "ACCY_3RDPPCBLMD", blk: 0x6d },
  { name: "RC_EXTANLGFX", label: "Analog Accessory Mic Gain (dB)", off: 27, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: -30, step: 1, max: 45 },
  { name: "RC_EXTDIGFX", label: "Digital Accessory Mic Gain (dB)", off: 29, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: -30, step: 1, max: 45 },
  // GPIO Physical Pins — block GCAI_MAP_CONNECTOR_CMP_TYPE (Type 108 / 0x6c, Size 28), offsets straight from the
  // decrypted Matrix CPLayout, HW-validated against his radio (item 108) and OEM IMG_0379. Portable pin map:
  // Pin #4=GPIO1, Pin #9=GPIO3, Pin #12=GPIO4 (Pin #5=GPIO2 hidden in Basic View). Feature = per-pin enum; Active
  // Level = Low/High (0/1); Debounce = bool. Rendered as the OEM "GPIO Physical Pins" table in the renderer.
  // Pin direction (AC_GPIOn, byte 0 bit n-1, Input 0 / Output 1): not shown by the OEM, set by its GPIO_ValueSetter from the
  // pin's Feature (Accessories_Internal). Massi keeps it in step the same way (renderer trboSettingValueSetters).
  { name: "AC_GPIO1", label: "Pin #4 Direction", off: 0, bit: 0, width: 1, size: 1, type: "Byte", ftype: "List", lov: "AC_GPIO_DIR", blk: 0x6c },
  { name: "AC_GPIO3", label: "Pin #9 Direction", off: 0, bit: 2, width: 1, size: 1, type: "Byte", ftype: "List", lov: "AC_GPIO_DIR", blk: 0x6c },
  { name: "AC_GPIO4", label: "Pin #12 Direction", off: 0, bit: 3, width: 1, size: 1, type: "Byte", ftype: "List", lov: "AC_GPIO_DIR", blk: 0x6c },
  { name: "AC_GPIO1FS", label: "Pin #4 Feature",      off: 6,  bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "AC_GPIO1FS", blk: 0x6c },
  { name: "AC_GPIO1AL", label: "Pin #4 Active Level", off: 7,  bit: 7, width: 1, size: 1, type: "Byte", ftype: "List", lov: "AC_GPIO_AL", blk: 0x6c },
  { name: "AC_GPIO1DB", label: "Pin #4 Debounce",     off: 7,  bit: 6, width: 1, size: 1, type: "Byte", ftype: "Bool", blk: 0x6c },
  { name: "AC_GPIO3FS", label: "Pin #9 Feature",      off: 10, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "AC_GPIO3FS", blk: 0x6c },
  { name: "AC_GPIO3AL", label: "Pin #9 Active Level", off: 11, bit: 7, width: 1, size: 1, type: "Byte", ftype: "List", lov: "AC_GPIO_AL", blk: 0x6c },
  { name: "AC_GPIO3DB", label: "Pin #9 Debounce",     off: 11, bit: 6, width: 1, size: 1, type: "Byte", ftype: "Bool", blk: 0x6c },
  { name: "AC_GPIO4FS", label: "Pin #12 Feature",      off: 12, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "AC_GPIO4FS", blk: 0x6c },
  { name: "AC_GPIO4AL", label: "Pin #12 Active Level", off: 13, bit: 7, width: 1, size: 1, type: "Byte", ftype: "List", lov: "AC_GPIO_AL", blk: 0x6c },
  { name: "AC_GPIO4DB", label: "Pin #12 Debounce",     off: 13, bit: 6, width: 1, size: 1, type: "Byte", ftype: "Bool", blk: 0x6c },
];
// ── Scan (radio-wide) screen (SCAN_RAD_CMP_TYPE 0x34, 12 bytes, singleton) ──
// The radio-wide scan parameters (NOT per-scan-list). Fields + labels = FieldAttribute.PCR.Scan.xml
// (UIName, Visible+Editable); offsets/bits = SCAN_RAD_CMP_TYPE in the Matrix CPLayout; per-model
// visibility = ModelTiering against his a_MATRIX / CFS_DIGITAL token set.
//   Digital Hang Time: ModelTiering MinValue(a_MATRIX)=500, step 500, max 10000.
//   Analog Hang Time: no a_MATRIX MinValue → 0, step 500, max 10000.
// AUTHORITATIVE UI SOURCE = the OEM CPS's own help topics + DetailedReport.xsl (keyed by field
// token). A field appears on the CPS page IFF the report template emits its token. For SCAN_RAD the
// report emits exactly: SC_PSCANALERTEN, SC_OHSUSPSCAN, SC_HANGTIME_DIGITAL, SC_ALGHANGTIME — and
// the labels are the help <title>s (verified: "Priority Alert" / "Digital Hang Time (ms)" /
// "Analog Hang Time (ms)"). On his a_MATRIX portable:
//   SC_OHSUSPSCAN ("Off-Hook Suspends") is ModelTiering-hidden (Morpheus/Paradise-mobile/Tahiti only).
// EXCLUDED because the CPS does NOT expose them (absent from help AND the report — present only in
// the field-definition DLLs cptags/Consts/RFResource): SC_PSDEFSIGEN (the FieldAttribute UIName
// "PL Required" is NOT a CPS-shown field for any model here), SC_NUMPRISAM, SC_NUIDELEN. The six
// Editable=false fields (SC_RADSCANMONHT/SC_RADDTCSQ/SC_USERINITSCANRT/SCAN_RAD_DTPL/
// SCAN_RAD_DATAHOLDTIME/SC_DGTSCANDTTM) are internal, not editable in the CPS.
export const SCAN_FIELDS: typeof GENSET_FIELDS = [
  { name: "SC_PSCANALERTEN", label: "Priority Alert", off: 0, bit: 5, width: 1, size: 1, type: "Byte", ftype: "Bool", blk: 0x34 },
  { name: "SC_HANGTIME_DIGITAL", label: "Digital Hang Time (ms)", off: 1, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 500, step: 500, max: 10000, blk: 0x34 },
  { name: "SC_ALGHANGTIME", label: "Analog Hang Time (ms)", off: 9, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 500, max: 10000, blk: 0x34 },
];
// ── Digital Signaling screen (DIGITAL_SIG_SYS_CMP_TYPE 0xFBD, 60 B singleton) ──
// The radio-wide digital signaling features. Fields + labels = help <title>s; offsets/bits from the
// Matrix CPLayout; all editable + a_MATRIX-visible (CFS_DIGITAL). No dropdowns/strings in this block.
// Int ranges from FieldAttribute (Min/Step/Max). Validated vs his block (Remote Monitor off,
// Emergency Remote Monitor on, Radio Disable on, wakeup timers 275 ms / 3).
export const DIGSIG_FIELDS: typeof GENSET_FIELDS = [
  { name: "DSS_RMOTDECEN", label: "Remote Monitor Decode", off: 0, bit: 1, width: 1, size: 1, type: "Byte", ftype: "Bool", blk: 0xfbd },
  { name: "DSS_EMRMOTEN", label: "Emergency Remote Monitor Decode", off: 0, bit: 0, width: 1, size: 1, type: "Byte", ftype: "Bool", blk: 0xfbd },
  // Remote Monitor Duration (sec): CPLayout DSS_RMOTTXTMR Byte @1 (BitOffset 7 / BitSize 8 = whole byte);
  // raw byte = seconds (sample = 10). Help DSS_RMOTDUR: min 10 / max 120 / increment 10. OEM IMG_0387 Digital section.
  { name: "DSS_RMOTTXTMR", label: "Remote Monitor Duration (sec)", off: 1, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 10, step: 10, max: 120, blk: 0xfbd },
  { name: "DSS_RDDISDECEN", label: "Radio Disable Decode", off: 3, bit: 1, width: 1, size: 1, type: "Byte", ftype: "Bool", blk: 0xfbd },
  { name: "DSS_TXSYNCWAKETOT", label: "TX Sync Wakeup Time Out Timer (ms)", off: 50, bit: 3, width: 4, size: 1, type: "Byte", ftype: "Int", min: 125, step: 25, max: 375, blk: 0xfbd },
  { name: "DSS_TXWAKEMSGLMT", label: "TX Wakeup Message Limit", off: 52, bit: 5, width: 3, size: 1, type: "Byte", ftype: "Int", min: 1, step: 1, max: 4, blk: 0xfbd },
];
// ── Digital Emergency System screen (DIGITAL_ESS_CMP_TYPE 0xFB6, 40 B, StartID 0, MaxBlockNum 4) ──
// His codeplug has 1 instance. Fields + labels = FieldAttribute.PCR.DigitalEmergencySystems (UIName,
// Editable=true, Visible=true); offsets/bits straight from DIGITAL_ESS_CMP_TYPE in the Matrix CPLayout
// (Motorola BitOffset = the field's HIGH bit, matching rdGenBits' `hi`). All 8 fields are emitted by
// the OEM CPS report AND help (authoritative "the CPS shows it" test) for his a_MATRIX model.
//   Enums (ChoicesMap *_Lov, friendly labels from the RF resx):
//     DESS_EMGCYALRMTYPE "Alarm Type": 0 Disabled / 1 Regular / 2 Silent / 3 Silent w/ Voice
//     DESS_EMALRTSEL     "Mode":       0 Emergency Alarm / 1 …w/ Call / 2 …w/ Voice To Follow
//   Ints: Hot Mic Duration min10 step10 max120 (sec); Impolite Retries min1 step1 max15 (literal);
//     Polite Retries min0 step1 max15 (literal; 15 = "Infinite" in the CPS combo).
// DESS_DIGITEMRVRTPERSIT "Revert Channel" (Refer → CNV_PER 0x0FFB) is NOT in this table — it is an
// item reference (Int32 = [refType:2 BE][refId:2 BE], the SAME encoding the HW-proven zone list uses);
// digEmerFromItems appends it as a dynamic dropdown (None=0 / Selected=0xFFFF / each channel). His = 0
// (None), validated. Validated vs his real block: AlarmType Disabled, TX Interrupt off, Hot Mic 10 s,
// Mode Emergency Alarm, Impolite 15, Polite 5, System Name "Sys1".
export const DIGEMER_FIELDS: typeof GENSET_FIELDS = [
  { name: "DESS_ALIAS", label: "System Name", off: 8, bit: 7, width: 8, size: 32, type: "String", ftype: "String", blk: 0xfb6 },
  { name: "DESS_EMGCYALRMTYPE", label: "Alarm Type", off: 0, bit: 4, width: 2, size: 1, type: "Byte", ftype: "List", lov: "DESS_EMGCYALRMTYPE_Lov", blk: 0xfb6 },
  { name: "DESS_EMALRTSEL", label: "Mode", off: 1, bit: 2, width: 3, size: 1, type: "Byte", ftype: "List", lov: "DESS_EMALRTSEL_Lov", blk: 0xfb6 },
  { name: "DESS_EMERINT", label: "TX Interrupt", off: 0, bit: 0, width: 1, size: 1, type: "Byte", ftype: "Bool", blk: 0xfb6 },
  { name: "DESS_EMHOTMICDUR", label: "Hot Mic Duration (sec)", off: 1, bit: 7, width: 4, size: 1, type: "Byte", ftype: "Int", min: 10, step: 10, max: 120, blk: 0xfb6 },
  { name: "DESS_IMPOLITERETRYNUM", label: "Impolite Retries", off: 6, bit: 7, width: 4, size: 1, type: "Byte", ftype: "Int", min: 1, step: 1, max: 15, blk: 0xfb6 },
  { name: "DESS_POLITERETRYNUM", label: "Polite Retries", off: 6, bit: 3, width: 4, size: 1, type: "Byte", ftype: "Int", min: 0, step: 1, max: 15, blk: 0xfb6 },
];
// ── Capacity Plus Emergency System (CAPACITY_PLUS_ESS_CMP_TYPE 0x0F9F, 40 B) ──
// The Capacity Plus System's emergency config. Same field family as the Digital Emergency System
// (DIGEMER) — identical enum VALUES (CAPPLUSESS_*_Lov == DESS_*_Lov), so we reuse the DESS_*_Lov
// label maps the renderer already ships. Labels + ranges from FieldAttribute.PCR.CapacityPlusEmergencySystems
// (System Name, Alarm Type, Mode, TX Interrupt, Hot Mic Duration (sec) 10-120 step10, Number of Retries 0-15).
// CAPPLUSESS_CAPPLUSEAWT (off7, Editable=false, token-only UIName) is an internal non-user field → excluded.
// CAPPLUSESS_CAPPLUSECALLIDITEM (off2, "Contact", Int32 ref) is an emergency-call contact ref — appended as a
// Refer dropdown by capPlusSystemFromItems (same mechanism as the DigEmer Revert Channel).
// Field order mirrors the OEM CPS (FieldAttribute.PCR.CapacityPlusEmergencySystems):
// System Name → Alarm Type → Mode → [Contact, inserted at runtime] → Number of Retries →
// Hot Mic Duration → TX Interrupt. (off/bit are byte positions, independent of this display order.)
// EMHOTMICCLCNT / TXDUR / RXDUR are Paradise-family-only (no Matrix OriginalVersion) ⇒ not on the
// XPR6550; CAPPLUSEAWT is Editable=false / IsNonCPSField ⇒ not shown. Both correctly omitted.
export const CAPPLUS_ESS_FIELDS: typeof GENSET_FIELDS = [
  { name: "CAPPLUSESS_ALIAS", label: "System Name", off: 8, bit: 7, width: 8, size: 32, type: "String", ftype: "String", blk: 0xf9f },
  { name: "CAPPLUSESS_EMGCYALRMTYPE", label: "Alarm Type", off: 0, bit: 4, width: 2, size: 1, type: "Byte", ftype: "List", lov: "DESS_EMGCYALRMTYPE_Lov", blk: 0xf9f },
  { name: "CAPPLUSESS_EMALRTSEL", label: "Mode", off: 1, bit: 2, width: 3, size: 1, type: "Byte", ftype: "List", lov: "DESS_EMALRTSEL_Lov", blk: 0xf9f },
  { name: "CAPPLUSESS_POLITERETRYNUM", label: "Number of Retries", off: 6, bit: 3, width: 4, size: 1, type: "Byte", ftype: "Int", min: 0, step: 1, max: 15, blk: 0xf9f },
  { name: "CAPPLUSESS_EMHOTMICDUR", label: "Hot Mic Duration (sec)", off: 1, bit: 7, width: 4, size: 1, type: "Byte", ftype: "Int", min: 10, step: 10, max: 120, blk: 0xf9f },
  { name: "CAPPLUSESS_EMERINT", label: "TX Interrupt", off: 0, bit: 0, width: 1, size: 1, type: "Byte", ftype: "Bool", blk: 0xf9f },
];

// Quik Call II (QCII) analog paging/signaling System — QUIK_CALL_II_SYS_CMP (3998/0xF9E). SHOWN on the
// XPR6550 (16 ProductFamily="Matrix" FieldAttribute OriginalVersions — same validated gate as Cap+ ESS and
// EnhancedPrivacy, both driven on his radio). Enum CODES mined from the decompiled PCR consts
// (QCIISYS_*_Lov sealed classes) — never guessed. ALL grounded now (2026-12-14): the earlier deferral of
// Call Format / Tone A-D / Auto Reset ("u16 scaling ungroundable") is RESOLVED — the QuikCallIISystems
// FieldAttribute gives TONE[ABCD]RF as Numeric Min 288.5 / Max 3086.0 / Step 0.1 stored as UInt16 = Hz×10
// (so display = raw/10, matching the QCII_CODES ×10 values the Code dropdown already uses). Offsets + bit
// layout byte-validated against the real Matrix CPLayout QCII_SYS_CMP_TYPE block: byte 12 packs
// [ARTIMER b7-6][CALLTYPE b5-4][FORMATTYPE b3-0], tones are UInt16 LE-block at byte 4/6/8/10. The "Code A-D"
// the OEM shows have NO independent storage (absent from the CPLayout) — they are a pure UI pairing of the
// tone freq (same as the QCII contact modal), rendered in renderTrboSettingScreen. Field order = OEM CPS
// (QuikCallIISystems FieldAttribute). Display LABELS for the two new enums are verbatim OEM: Call Format from
// help_en-us.xml <option> tags, Auto Reset Timer Type from its help topic (OEM's own "Overide" spelling kept).
export const QCII_SYS_FIELDS: typeof GENSET_FIELDS = [
  { name: "QCIISYS_QCIISYSALIAS", label: "System Name", off: 14, bit: 7, width: 8, size: 32, type: "String", ftype: "String", blk: 0xf9e },
  { name: "QCIISYS_CALLTYPE", label: "Call Type", off: 12, bit: 5, width: 2, size: 1, type: "Byte", ftype: "List", lov: "QCIISYS_CALLTYPE_Lov", blk: 0xf9e },
  { name: "QCIISYS_FORMATTYPE", label: "Call Format", off: 12, bit: 3, width: 4, size: 1, type: "Byte", ftype: "List", lov: "QCIISYS_FORMATTYPE_Lov", blk: 0xf9e },
  // Tone A-D: UInt16 = Hz×10 (min:0/step:0.1 ⇒ codec display = raw/10; renderer clamps entry to 288.5–3086.0
  // and renders a paired "Code" dropdown). width 16 > 8 routes genReadRaw to the UInt16 path (bit ignored).
  { name: "QCIISYS_TONEARF", label: "Tone A Freq (Hz)", off: 4, bit: 15, width: 16, size: 2, type: "UInt16", ftype: "Int", min: 0, step: 0.1, max: 3086.0, blk: 0xf9e },
  { name: "QCIISYS_TONEBRF", label: "Tone B Freq (Hz)", off: 6, bit: 15, width: 16, size: 2, type: "UInt16", ftype: "Int", min: 0, step: 0.1, max: 3086.0, blk: 0xf9e },
  { name: "QCIISYS_TONECRF", label: "Tone C Freq (Hz)", off: 8, bit: 15, width: 16, size: 2, type: "UInt16", ftype: "Int", min: 0, step: 0.1, max: 3086.0, blk: 0xf9e },
  { name: "QCIISYS_TONEDRF", label: "Tone D Freq (Hz)", off: 10, bit: 15, width: 16, size: 2, type: "UInt16", ftype: "Int", min: 0, step: 0.1, max: 3086.0, blk: 0xf9e },
  { name: "QCIISYS_ARTIMERTYPE", label: "Auto Reset Timer Type", off: 12, bit: 7, width: 2, size: 1, type: "Byte", ftype: "List", lov: "QCIISYS_ARTIMERTYPE_Lov", blk: 0xf9e },
  { name: "QCIISYS_PTTSTTYPE", label: "Sidetone", off: 2, bit: 1, width: 2, size: 1, type: "Byte", ftype: "List", lov: "QCIISYS_PTTSTTYPE_Lov", blk: 0xf9e },
  { name: "QCIISYS_SYSPRETIME", label: "Pretime (ms)", off: 1, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 25, max: 4500, blk: 0xf9e },
  { name: "QCIISYS_LTONEDURAT", label: "Long Tone Duration (sec)", off: 0, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 3, step: 1, max: 33, blk: 0xf9e },
  { name: "QCIISYS_LTDPTCTIME", label: "Limited Patience Timer (sec)", off: 13, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 1, step: 1, max: 255, blk: 0xf9e },
];

// MDC (MDC-1200) analog signaling System — MDC_SYS_CMP (4044/0xFCC), 52 B, up to 4 systems. SHOWN on the
// XPR6550 (25 ProductFamily="Matrix" FieldAttribute fields; 17 genuinely-shown). The §2 "MDC false gap"
// was WRONG (bad ExistInModels gate) — MDC-1200 is a classic analog feature this radio has. Offsets from
// the CPLayout MDC block; scalings (min/step/max) from the PCR.MDCSystems FieldAttribute; enum CODES from
// the decompiled PCR.RadioFeatures.Consts MDCSYS_*_Lov sealed classes — never guessed. Order = OEM CPS
// field order. PRMID/GRPID are 16-bit IDs shown as fixed-width hex (HexU16; digit width from `max`).
// MDCEMGCYPERS (Revert Channel) is an Int32 item ref (None 0 / Selected 0xFFFF / channel ref) with options
// supplied at read time. This table drives ONE MDC system (the first block); 2nd-4th = follow-up.
export const MDC_SYS_FIELDS: typeof GENSET_FIELDS = [
  { name: "MDCSYS_MDCSYSALIAS", label: "System Name", off: 20, bit: 7, width: 8, size: 32, type: "String", ftype: "String", blk: 0xfcc },
  { name: "MDCSYS_PRMID", label: "Primary ID (Hex)", off: 2, bit: -1, width: 0, size: 2, type: "UInt16", ftype: "HexU16", max: 0xffff, blk: 0xfcc },
  { name: "MDCSYS_PTTIDTYPE", label: "PTT ID Type", off: 0, bit: 5, width: 2, size: 1, type: "Byte", ftype: "List", lov: "MDCSYS_PTTIDTYPE_Lov", blk: 0xfcc },
  { name: "MDCSYS_PTTSTTYPE", label: "PTT Sidetone", off: 0, bit: 3, width: 2, size: 1, type: "Byte", ftype: "List", lov: "MDCSYS_PTTSTTYPE_Lov", blk: 0xfcc },
  { name: "MDCSYS_GRPID", label: "Group ID (Hex)", off: 4, bit: -1, width: 0, size: 2, type: "UInt16", ftype: "HexU16", max: 0xfff, blk: 0xfcc },
  { name: "MDCSYS_PRETIME", label: "Pretime (ms)", off: 8, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 25, max: 4500, blk: 0xfcc },
  { name: "MDCSYS_PREAMBLETYPE", label: "Preamble Bit Sync", off: 17, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 1, max: 96, blk: 0xfcc },
  { name: "MDCSYS_DOSCRTTYPE", label: "Criteria Type", off: 0, bit: 0, width: 1, size: 1, type: "Byte", ftype: "List", lov: "MDCSYS_DOSCRTTYPE_Lov", blk: 0xfcc },
  { name: "MDCSYS_DOSCOASTDRT", label: "Coast Duration (ms)", off: 6, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 25, max: 500, blk: 0xfcc },
  { name: "MDCSYS_DOSAUTOMUTEDUR", label: "Auto Mute Duration (ms)", off: 1, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 0, step: 25, max: 4500, blk: 0xfcc },
  { name: "MDCSYS_DOSFIXRETRYTIME", label: "Fixed Retry Wait Time (sec)", off: 11, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Numeric", min: 0, step: 0.1, max: 17, blk: 0xfcc },
  { name: "MDCSYS_EMGCYATYPE", label: "Alarm Type", off: 9, bit: 3, width: 2, size: 1, type: "Byte", ftype: "List", lov: "MDCSYS_EMGCYATYPE_Lov", blk: 0xfcc },
  { name: "MDCSYS_EMGCYTYPE", label: "Mode", off: 9, bit: 1, width: 2, size: 1, type: "Byte", ftype: "List", lov: "MDCSYS_EMGCYTYPE_Lov", blk: 0xfcc },
  { name: "MDCSYS_MDCEMGCYPERS", label: "Revert Channel", off: 12, bit: -1, width: 0, size: 4, type: "Int32", ftype: "Refer", blk: 0xfcc },
  { name: "MDCSYS_IMPLTRET", label: "Impolite Retries", off: 16, bit: 7, width: 4, size: 1, type: "Byte", ftype: "Int", min: 1, step: 1, max: 15, blk: 0xfcc },
  { name: "MDCSYS_PLTRET", label: "Polite Retries", off: 16, bit: 3, width: 4, size: 1, type: "Byte", ftype: "Int", min: 0, step: 1, max: 15, blk: 0xfcc },
  { name: "MDCSYS_EMGCYPTTSTEN", label: "Emergency PTT Sidetone", off: 9, bit: 5, width: 1, size: 1, type: "Boolean", ftype: "Bool", blk: 0xfcc },
];

// ── Menu screen (RAD_MENU_CMP_TYPE 0x005E, 16 bytes) ──
// Which radio menu items appear + Menu Hang Time. Labels = FieldAttribute.PCR.Menu (Visible+Editable),
// offsets/bits = RAD_MENU_CMP_TYPE (CPLayout). bit = high bit.
export const MENU_FIELDS: Array<{ name: string; label: string; off: number; bit: number; width: number; ftype: string }> = [
  { name: 'MENU_HANGTM', label: "Menu Hang Time (sec)", off: 0, bit: 7, width: 8, ftype: 'Int' },
  { name: 'MENU_MSG', label: "Text Message", off: 3, bit: 3, width: 1, ftype: 'Bool' },
  { name: 'MENU_RADCHKSUB', label: "Radio Check", off: 4, bit: 7, width: 1, ftype: 'Bool' },
  { name: 'MENU_RMTMOTSUB', label: "Remote Monitor", off: 4, bit: 6, width: 1, ftype: 'Bool' },
  { name: 'MENU_RADENSUB', label: "Radio Enable", off: 4, bit: 5, width: 1, ftype: 'Bool' },
  { name: 'MENU_RSTYLESUB', label: "Ring Style", off: 4, bit: 4, width: 1, ftype: 'Bool' },
  { name: 'MENU_RADDISSUB', label: "Radio Disable", off: 4, bit: 3, width: 1, ftype: 'Bool' },
  { name: 'MENU_EDITENTRY', label: "Edit", off: 4, bit: 2, width: 1, ftype: 'Bool' },
  { name: 'MENU_CALLALTSUB', label: "Call Alert", off: 4, bit: 1, width: 1, ftype: 'Bool' },
  { name: 'MENU_QCKDLSUB', label: "Program Key", off: 4, bit: 0, width: 1, ftype: 'Bool' },
  { name: 'MENU_MDIALSUB', label: "Manual Dial", off: 5, bit: 4, width: 1, ftype: 'Bool' },
  { name: 'MENU_TXTMSGALTSUB', label: "Text Message Alert", off: 5, bit: 1, width: 1, ftype: 'Bool' },
  { name: 'MENU_PHOMDIAL', label: "Phone Manual Dial", off: 5, bit: 0, width: 1, ftype: 'Bool' },
  { name: 'MENU_EDITLSTSUB', label: "Edit List", off: 6, bit: 1, width: 1, ftype: 'Bool' },
  { name: 'MENU_SCANONOFFSUB', label: "Scan", off: 6, bit: 0, width: 1, ftype: 'Bool' },
  { name: 'MENU_OUTSUB', label: "Outgoing Radio", off: 10, bit: 2, width: 1, ftype: 'Bool' },
  { name: 'MENU_ANSWSUB', label: "Answered", off: 10, bit: 1, width: 1, ftype: 'Bool' },
  { name: 'MENU_MISSEDSUB', label: "Missed", off: 10, bit: 0, width: 1, ftype: 'Bool' },
  { name: 'MENU_WELSCRSUB', label: "Intro Screen", off: 12, bit: 7, width: 1, ftype: 'Bool' },
  { name: 'MENU_SQUSUB', label: "Squelch", off: 12, bit: 6, width: 1, ftype: 'Bool' },
  { name: 'MENU_AUTOBLSUB', label: "Backlight", off: 12, bit: 5, width: 1, ftype: 'Bool' },
  { name: 'MENU_POWERSUB', label: "Power", off: 12, bit: 4, width: 1, ftype: 'Bool' },
  { name: 'MENU_TKRNDSUB', label: "Talkaround", off: 12, bit: 3, width: 1, ftype: 'Bool' },
  { name: 'MENU_HORNLGTSUB', label: "Horn/Lights", off: 12, bit: 1, width: 1, ftype: 'Bool' },
  { name: 'MENU_PRSVC', label: "Privacy", off: 12, bit: 0, width: 1, ftype: 'Bool' },
  { name: 'MENU_CBLMDSUB', label: "Cable Type", off: 13, bit: 7, width: 1, ftype: 'Bool' },
  { name: 'MENU_TONEALTSUB', label: "Tones/Alerts", off: 13, bit: 6, width: 1, ftype: 'Bool' },
  { name: 'MENU_STLKSUB', label: "Site Lock", off: 13, bit: 5, width: 1, ftype: 'Bool' },
  { name: 'MENU_STSRCHSUB', label: "Manual Site Roam", off: 13, bit: 4, width: 1, ftype: 'Bool' },
  { name: 'MENU_VOXSUB', label: "VOX", off: 13, bit: 3, width: 1, ftype: 'Bool' },
  { name: 'MENU_LEDINDSUB', label: "LED Indicator", off: 13, bit: 2, width: 1, ftype: 'Bool' },
  { name: 'MENU_KPLOCKSUB', label: "Keypad Lock", off: 13, bit: 0, width: 1, ftype: 'Bool' },
  { name: 'MENU_HWLSPRSSUB', label: "AF Suppressor", off: 15, bit: 1, width: 1, ftype: 'Bool' },
  { name: 'MENU_PSWDLCKSUB', label: "Password and Lock", off: 15, bit: 0, width: 1, ftype: 'Bool' },
];

// ── Network screen (NETSET_CMP_TYPE 0x0072, 68 bytes) ──
// Ground truth: FieldAttribute.PCR.Network.xml (UITag→UIName, Visible/Editable) crossed with the
// Matrix CPLayout NETSET field offsets. kind: u8 | u16 (big-endian) | ip (4-byte dotted quad).
// Only fields the OEM CPS marks Visible are listed; `editable:false` ones the CPS shows read-only
// (or are system-managed). kind 'enum' = a sub-byte List at off/bit/width with resolved options.
//   CAI Network (NETSET_CAINETID) off0 whole byte, Int 1–126 (default 12).
//   Max TX PDU Size (NETSET_MAXTXPDUSZ) off2 bits3:2, List NETSET_MAXTXPDUSZ_Lov = 300/500/750/1500
//     (labels resolved from the RF resx — previously omitted as "unresolvable"; now found).
export const NETSET_FIELDS: Array<{ name: string; label: string; off: number; kind: 'u8' | 'u16' | 'ip' | 'enum'; editable: boolean; min?: number; max?: number; bit?: number; width?: number; options?: [number, string][] }> = [
  { name: 'NETSET_CAINETID', label: 'CAI Network', off: 0, kind: 'u8', editable: true, min: 1, max: 126 },
  { name: 'NETSET_CAIGRPNETID', label: 'CAI Group Network', off: 1, kind: 'u8', editable: true, min: 225, max: 239 },
  { name: 'NETSET_RDIPADDR', label: 'Radio IP', off: 8, kind: 'ip', editable: true },   // OEM Editable=true; Massi follows it via Setting ▸ Radio IP to connect
  { name: 'NETSET_ACCEIPADDR', label: 'Forward-to-PC (Accessory) IP', off: 16, kind: 'ip', editable: false },
  { name: 'NETSET_ARSSVRIPADDR', label: 'ARS IP', off: 28, kind: 'ip', editable: true },
  { name: 'NETSET_TMSGWIPADDR', label: 'TMS IP', off: 24, kind: 'ip', editable: true },
  { name: 'NETSET_TMEXTUDPPORT', label: 'TMS UDP Port', off: 32, kind: 'u16', editable: true },
  { name: 'NETSET_TELEXTUDPPORT', label: 'Telemetry UDP Port', off: 34, kind: 'u16', editable: true },
  { name: 'NETSET_ARSEXTUDPPORT', label: 'ARS UDP Port', off: 36, kind: 'u16', editable: true },
  // NETSET_LRRPUDP (LRRP Port) + NETSET_AIRTUDP (LTD Air Tracer UDP Port) removed 2026-12-14: this
  // first-gen CPS does not surface them (absent from every report XSL, help, and UI resource; present
  // only in cptags/Consts), and FieldAttribute marks them Editable=false. Exposing them over-stated parity.
  { name: 'NETSET_PROGUDPSRCDSTPORT1', label: 'User Defined UDP Port 1', off: 60, kind: 'u16', editable: true },
  { name: 'NETSET_PROGUDPSRCDSTPORT2', label: 'User Defined UDP Port 2', off: 62, kind: 'u16', editable: true },
  { name: 'NETSET_PROGUDPSRCDSTPORT3', label: 'User Defined UDP Port 3', off: 64, kind: 'u16', editable: true },
  { name: 'NETSET_MAXTXPDUSZ', label: 'Max TX PDU Size (bytes)', off: 2, kind: 'enum', editable: true, bit: 3, width: 2,
    options: [[0, '300'], [1, '500'], [2, '750'], [3, '1500']] },
];

export const GENSET_ENUMS: Record<string, Array<{ value: number; label: string }>> = {
  "RC_MICSELRULE": [{ value: 0, label: "Default" }, { value: 1, label: "Micfollowsptt" }, { value: 2, label: "Externalpttonly" }],
  "RC_VOXSENT": [{ value: 1, label: "1 (low)" }, { value: 2, label: "2" }, { value: 3, label: "3" }, { value: 4, label: "4" }, { value: 5, label: "5" }, { value: 6, label: "6" }],
  "RC_ACTMICSRC": [{ value: 0, label: "Accssrymic" }, { value: 2, label: "Intrnlmic" }, { value: 1, label: "Frontaccssrymic" }],
  "RC_OORIND": [{ value: 1, label: "Alertonly" }, { value: 2, label: "Displayonly" }, { value: 0, label: "Noindicationdisable" }, { value: 3, label: "Alertdisplay" }],
  "RC_CODEPLUGPASSWORDPOLICY": [{ value: 0, label: "None" }, { value: 1, label: "Basic Password Policy" }, { value: 2, label: "Enhanced Password Policy" }],
};// ── Control Buttons screen (CBP_CMP_TYPE 0x19 portable buttons + RAD_CFG press-duration timers) ──
// Per-button feature value lists are the CBP_*BTN{SHORT,LONG}_Lov maps (value+label from
// PCR.RadioFeatures.Consts.dll + RFResources), filtered to what his a_MATRIX radio exposes via
// ModelTiering.Fields.Button.xml ValueListIsVisible (tokens: a_MATRIX, CFS_DIGITAL on,
// CFS_IPSITECON/CFS_LCP off, CFS_ENHPRIVACY on (named privacy key present), CFS_TRANSINT on).
export const CBP_FIELDS: typeof GENSET_FIELDS = [
  { name: "CBP_TOPBTNSHORT", label: "Orange Button (Short Press)", off: 1, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_TOPBTNSHORT", blk: 0x19 },
  { name: "CBP_TOPBTNLONG", label: "Orange Button (Long Press)", off: 2, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_TOPBTNLONG", blk: 0x19 },
  { name: "CBP_S1BTNSHORT", label: "Side Button 1 (Short Press)", off: 4, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_S1BTNSHORT", blk: 0x19 },
  { name: "CBP_S1BTNLONG", label: "Side Button 1 (Long Press)", off: 5, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_S1BTNLONG", blk: 0x19 },
  { name: "CBP_S2BTNSHORT", label: "Side Button 2 (Short Press)", off: 7, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_S2BTNSHORT", blk: 0x19 },
  { name: "CBP_S2BTNLONG", label: "Side Button 2 (Long Press)", off: 8, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_S2BTNLONG", blk: 0x19 },
  { name: "CBP_S3BTNSHORT", label: "Side Button 3 (Short Press)", off: 10, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_S3BTNSHORT", blk: 0x19 },
  { name: "CBP_S3BTNLONG", label: "Side Button 3 (Long Press)", off: 11, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_S3BTNLONG", blk: 0x19 },
  { name: "CBP_F1BTNSHORT", label: "P1 Button (Short Press)", off: 13, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_F1BTNSHORT", blk: 0x19 },
  { name: "CBP_F1BTNLONG", label: "P1 Button (Long Press)", off: 14, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_F1BTNLONG", blk: 0x19 },
  { name: "CBP_F2BTNSHORT", label: "P2 Button (Short Press)", off: 16, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_F2BTNSHORT", blk: 0x19 },
  { name: "CBP_F2BTNLONG", label: "P2 Button (Long Press)", off: 17, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_F2BTNLONG", blk: 0x19 },
  { name: "CBP_ACCYORGBTNSHORT", label: "Orange Button (Short Press)", off: 28, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_ACCYORGBTNSHORT", blk: 0x19 },
  { name: "CBP_ACCYORGBTNLONG", label: "Orange Button (Long Press)", off: 29, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_ACCYORGBTNLONG", blk: 0x19 },
  { name: "CBP_ACCYNODOTBTNSHORT", label: "No Dot Button (Short Press)", off: 19, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_ACCYNODOTBTNSHORT", blk: 0x19 },
  { name: "CBP_ACCYNODOTBTNLONG", label: "No Dot Button (Long Press)", off: 20, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_ACCYNODOTBTNLONG", blk: 0x19 },
  { name: "CBP_ACCY1DOTBTNSHORT", label: "1-Dot Button (Short Press)", off: 22, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_ACCY1DOTBTNSHORT", blk: 0x19 },
  { name: "CBP_ACCY1DOTBTNLONG", label: "1-Dot Button (Long Press)", off: 23, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_ACCY1DOTBTNLONG", blk: 0x19 },
  { name: "CBP_ACCY2DOTBTNSHORT", label: "2-Dot Button (Short Press)", off: 25, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_ACCY2DOTBTNSHORT", blk: 0x19 },
  { name: "CBP_ACCY2DOTBTNLONG", label: "2-Dot Button (Long Press)", off: 26, bit: 7, width: 8, size: 1, type: "Byte", ftype: "List", lov: "CBP_ACCY2DOTBTNLONG", blk: 0x19 },
  // Press-duration timers (RAD_CFG 0x0a). EMSHRTKEYDUR Min=None→0 step50; LONGKEYDUR Min250 step250.
  { name: "RC_EMSHRTKEYDUR", label: "Emergency Short Press Duration (ms)", off: 4, bit: 3, width: 4, size: 1, type: "Byte", ftype: "Int", min: 0, step: 50, max: 750 },
  { name: "RC_LONGKEYDUR", label: "Long Press Duration (ms)", off: 7, bit: 7, width: 8, size: 1, type: "Byte", ftype: "Int", min: 250, step: 250, max: 3750 },
];
export const BUTTON_ENUMS: Record<string, [number, string][]> = {
  CBP_TOPBTNSHORT: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [132, "High/Low Power"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [136, "Emergency On"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [152, "VOX On/Off"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [137, "Emergency Off"], [198, "Phone Call"], [157, "Radio Name"], [175, "Radio/Accessory Speaker"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_TOPBTNLONG: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [132, "High/Low Power"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [137, "Emergency Off"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [176, "Permanent Monitor"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [136, "Emergency On"], [198, "Phone Call"], [157, "Radio Name"], [175, "Radio/Accessory Speaker"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_S1BTNSHORT: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [152, "VOX On/Off"], [198, "Phone Call"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [175, "Radio/Accessory Speaker"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_S1BTNLONG: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [175, "Radio/Accessory Speaker"], [176, "Permanent Monitor"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_S2BTNSHORT: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [175, "Radio/Accessory Speaker"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_S2BTNLONG: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [152, "VOX On/Off"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [175, "Radio/Accessory Speaker"], [176, "Permanent Monitor"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_S3BTNSHORT: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [175, "Radio/Accessory Speaker"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_S3BTNLONG: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [175, "Radio/Accessory Speaker"], [176, "Permanent Monitor"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_F1BTNSHORT: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [175, "Radio/Accessory Speaker"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"]],
  CBP_F1BTNLONG: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [175, "Radio/Accessory Speaker"], [176, "Permanent Monitor"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"]],
  CBP_F2BTNSHORT: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [175, "Radio/Accessory Speaker"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"]],
  CBP_F2BTNLONG: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [175, "Radio/Accessory Speaker"], [176, "Permanent Monitor"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"]],
  CBP_ACCYORGBTNSHORT: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [132, "High/Low Power"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [136, "Emergency On"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [137, "Emergency Off"], [157, "Radio Name"], [175, "Radio/Accessory Speaker"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_ACCYORGBTNLONG: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [132, "High/Low Power"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [137, "Emergency Off"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [176, "Permanent Monitor"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [136, "Emergency On"], [157, "Radio Name"], [175, "Radio/Accessory Speaker"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_ACCYNODOTBTNSHORT: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [175, "Radio/Accessory Speaker"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_ACCYNODOTBTNLONG: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [176, "Permanent Monitor"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [175, "Radio/Accessory Speaker"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_ACCY1DOTBTNSHORT: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [175, "Radio/Accessory Speaker"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_ACCY1DOTBTNLONG: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [176, "Permanent Monitor"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [175, "Radio/Accessory Speaker"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_ACCY2DOTBTNSHORT: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [175, "Radio/Accessory Speaker"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
  CBP_ACCY2DOTBTNLONG: [[128, "Backlight Auto On/Off"], [129, "Monitor"], [130, "Repeater/Talkaround"], [131, "Scan On/Off"], [133, "Nuisance Delete"], [134, "Keypad Lock"], [135, "Unassigned"], [138, "Tight/Normal Squelch"], [140, "TX Interrupt Remote Dekey"], [141, "Privacy On/Off"], [143, "Text Message"], [144, "Remote Monitor"], [145, "Radio Check"], [146, "Radio Enable"], [147, "Radio Disable"], [148, "Contacts"], [149, "Zone Selection"], [151, "Manual Dial For Private"], [157, "Radio Name"], [160, "One Touch Access 1"], [161, "One Touch Access 2"], [162, "One Touch Access 3"], [163, "One Touch Access 4"], [164, "One Touch Access 5"], [165, "One Touch Access 6"], [167, "Option Board Feature 1"], [168, "Option Board Feature 2"], [169, "Option Board Feature 3"], [170, "Option Board Feature 4"], [171, "Option Board Feature 5"], [172, "Option Board Feature 6"], [176, "Permanent Monitor"], [189, "Telemetry Button 1"], [190, "Telemetry Button 2"], [191, "Telemetry Button 3"], [193, "All Alert Tones On/Off"], [152, "VOX On/Off"], [173, "Site Lock On/Off"], [174, "Manual Site Roam"], [175, "Radio/Accessory Speaker"], [198, "Phone Call"], [153, "Phone Manual Dial"], [206, "Toggle AF Suppressor"], [207, "Site Alias"], [132, "High/Low Power"], [155, "Zone Toggle"], [199, "Phone Exit"], [192, "Battery Indicator"]],
};

// ── Device Information ▸ Device Features (the OEM "Codeplug Feature Set" / licensed entitlement table) ──
// Ground truth, NOT guessed: the row order is the OEM report's DetailedReport.xsl CFS_ROW sequence; the
// per-node labels and the status strings are the exact resource strings extracted from the OEM
// RFResourceRepository.dll (.NET .resources: GUI_LOOK(nodeName) and GUI_LOOK(value)). Each CFS node carries an
// Applicable attribute in the codeplug; the OEM shows a row only when Applicable != 'NA' (so a conventional
// XPR 6550 shows exactly: Digital → IP Site Connect / Capacity Plus - Single Site / Enhanced Privacy /
// Transmit Interrupt / Capacity Plus - Multi-Site, then Connect Plus → Connect Plus Mandown — matches IMG_0438).
// Value → status: FREE = "Free", CFS_DISABLED = "Available for Purchase", CFS_ENABLED = "Purchased".
// CFS_DIGITAL and CFS_NEPTUNE render as group headers; the rest indent beneath the most recent header.
export const CFS_FEATURE_ORDER: string[] = [
  "CFS_DIGITAL", "CFS_IPSITECON", "CFS_CAPPLUS", "CFS_ENHPRIVACY", "CFS_TRANSINT", "CFS_DMM",
  "CFS_ENHGPS", "CFS_MTRTOPHNFWCVT", "CFS_5TONE", "CFS_25KHZ", "CFS_DGTLPHNPTC", "CFS_GPSEN",
  "CFS_OTAP", "CFS_LCP", "CFS_LCPEXTENDED", "CFS_GPSPRIORITYOVERVOICE", "CFS_OTAR", "CFS_BTDATASERVICE",
  "CFS_DGTEMGR", "CFS_RDIHBT", "CFS_BTPERMANENTDISCOVERABLEMODE", "CFS_AESPRIVACY", "CFS_NEPTUNE",
  "CFS_RMTMNT", "CFS_CONNECT_PLUS_MANDOWN", "CFS_PDT", "CFS_RAS", "CFS_WIRELINEVANDDL1",
  "CFS_WIRELINEVANDDL2", "CFS_DIGITALVOTING", "CFS_SATELLITERECEIVER", "CFS_ATEXCSAMANDOWN",
  "CFS_KEEPALIVE", "CFS_EOB", "CFS_EOT", "CFS_CBFREQUENCY", "CFS_MULTIBUTTONPTT", "CFS_TTS",
  "CFS_TMSMAXSEND280", "CFS_INDOORLOCATION", "CFS_AUTHRADIODISABLE", "CFS_WIFI",
  "CFS_NOISESUPPRESSORFORSINCPLUS", "CFS_TRANSMITINHIBIT", "CFS_BLUETOOTH", "CFS_ATPTT",
  "CFS_THIRDPTYDMRLNKCTL", "CFS_DIGITALAUDIO", "CFS_SINGLEFREQUENCYREPEATER", "CFS_MUTEMODE",
  "CFS_RXAUDIOLEVELING", "CFS_RESPONSEINHIBIT", "CFS_DIGITALBACKHUALFEATURE",
];
// Group-header nodes (rendered flush-left; subsequent features indent under the current header).
// OEM IMG_0430: "Connect Plus Mandown" is a top-level row (no dash), like Connect Plus.
export const CFS_GROUP_HEADERS = new Set<string>(["CFS_DIGITAL", "CFS_NEPTUNE", "CFS_CONNECT_PLUS_MANDOWN"]);
// Node name → display label (verbatim from RFResourceRepository.dll).
export const CFS_LABELS: Record<string, string> = {
  CFS_DIGITAL: "Digital", CFS_IPSITECON: "IP Site Connect", CFS_CAPPLUS: "Capacity Plus - Single Site",
  CFS_ENHPRIVACY: "Enhanced Privacy", CFS_TRANSINT: "Transmit Interrupt", CFS_DMM: "Dynamic Mixed Mode",
  CFS_ENHGPS: "Enhanced GNSS", CFS_MTRTOPHNFWCVT: "Convert to 3600 Trunking", CFS_5TONE: "5 Tone",
  CFS_25KHZ: "20/25 kHz", CFS_DGTLPHNPTC: "Digital Phone Patch", CFS_GPSEN: "GNSS",
  CFS_OTAP: "Over-the-Air Programming", CFS_LCP: "Capacity Plus - Multi-Site",
  CFS_LCPEXTENDED: "Capacity Plus - Multi-Site Extended", CFS_GPSPRIORITYOVERVOICE: "GNSS Priority over Voice",
  CFS_OTAR: "OTAR", CFS_BTDATASERVICE: "Data Services via Bluetooth", CFS_DGTEMGR: "Digital Emergency",
  CFS_RDIHBT: "Radio Inhibit", CFS_BTPERMANENTDISCOVERABLEMODE: "Bluetooth Permanent Discoverable",
  CFS_AESPRIVACY: "AES", CFS_NEPTUNE: "Connect Plus", CFS_RMTMNT: "Remote Monitor",
  CFS_CONNECT_PLUS_MANDOWN: "Connect Plus Mandown", CFS_PDT: "PDT Option Board",
  CFS_RAS: "Restricted Access to System", CFS_WIRELINEVANDDL1: "Wireline Voice and Data Link 1",
  CFS_WIRELINEVANDDL2: "Wireline Voice and Data Link 2", CFS_DIGITALVOTING: "Digital Voting",
  CFS_SATELLITERECEIVER: "Satellite Receiver", CFS_ATEXCSAMANDOWN: "Radio Mandown",
  CFS_KEEPALIVE: "Radio Keep Alive", CFS_EOB: "Enhanced Option Board", CFS_EOT: "End Of Train",
  CFS_CBFREQUENCY: "CB Frequency", CFS_MULTIBUTTONPTT: "Multi Button PTT", CFS_TTS: "Text To Speech",
  CFS_TMSMAXSEND280: "Extended Text Messages", CFS_INDOORLOCATION: "Indoor Location Tracking",
  CFS_AUTHRADIODISABLE: "Authenticated Radio Disable & Remote Monitor", CFS_WIFI: "Wi-Fi",
  CFS_NOISESUPPRESSORFORSINCPLUS: "Enhanced Noise Suppressor", CFS_TRANSMITINHIBIT: "Transmit Inhibit",
  CFS_BLUETOOTH: "Bluetooth", CFS_ATPTT: "Bluetooth Accessory Commands",
  CFS_THIRDPTYDMRLNKCTL: "Broadcast Channel", CFS_DIGITALAUDIO: "Digital Audio",
  CFS_SINGLEFREQUENCYREPEATER: "Extended Range Direct Mode", CFS_MUTEMODE: "Mute Mode",
  CFS_RXAUDIOLEVELING: "RX Audio Leveling", CFS_RESPONSEINHIBIT: "Response Inhibit",
  CFS_DIGITALBACKHUALFEATURE: "MOTOTRBO Link",
};
// Codeplug value token → status display string (verbatim from the DLL resources).
export const CFS_STATUS_LABELS: Record<string, string> = {
  FREE: "Free", CFS_FREE: "Free",
  CFS_DISABLED: "Available for Purchase", DISABLED: "Available for Purchase",
  CFS_ENABLED: "Purchased", ENABLED: "Purchased", PURCHASED: "Purchased",
};
export interface TrboDeviceFeature { name: string; label: string; status: string; header: boolean; }
// Pure builder: given the codeplug's CFS nodes, produce the OEM Device Features rows (applicable-only, in order).
export function buildDeviceFeatures(
  nodes: Array<{ name: string; value: string; applicable: string }>,
): TrboDeviceFeature[] {
  const by = new Map(nodes.map((n) => [n.name, n]));
  const out: TrboDeviceFeature[] = [];
  for (const name of CFS_FEATURE_ORDER) {
    const n = by.get(name);
    if (!n) continue;                       // node absent from this codeplug
    if ((n.applicable || "").toUpperCase() === "NA") continue;  // OEM hides NA rows
    out.push({
      name,
      label: CFS_LABELS[name] ?? name,
      status: CFS_STATUS_LABELS[n.value] ?? n.value,
      header: CFS_GROUP_HEADERS.has(name),
    });
  }
  return out;
}
