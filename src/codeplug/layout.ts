// HD2 codeplug block layout: serial data-type number -> offset in the assembled blob.
export interface BlockDef { type: number; name: string; offset: number; }

export const BLOB_SIZE = 1065300;

export const BLOCKS: BlockDef[] = [
  { type: 3, name: 'radioInfo', offset: 14 },
  { type: 4, name: 'radioVer', offset: 82 },
  { type: 6, name: 'settingData', offset: 92 },
  { type: 7, name: 'zoneData', offset: 240 },
  { type: 8, name: 'chData', offset: 3442 },
  { type: 9, name: 'vfoChData', offset: 201444 },
  { type: 11, name: 'scanData', offset: 201644 },
  { type: 12, name: 'vfoScanData', offset: 205262 },
  { type: 34, name: 'dmrBasic', offset: 205330 },
  { type: 30, name: 'radioIdList', offset: 205346 },
  { type: 32, name: 'FavoriteContactList', offset: 206116 },
  { type: 33, name: 'RXGroupList', offset: 556118 },
  { type: 35, name: 'EncryptInfo', offset: 625620 },
  { type: 13, name: 'alarmData', offset: 634590 },
  { type: 14, name: 'fMData', offset: 634848 },
  { type: 15, name: 'dTMFData', offset: 635648 },
  { type: 37, name: 'OneTouchCall', offset: 636780 },
  { type: 42, name: 'roamData', offset: 636842 },
  { type: 36, name: 'QuickText', offset: 1058795 },
];
