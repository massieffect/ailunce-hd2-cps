import { contextBridge, ipcRenderer } from 'electron';

export interface PortInfo { path: string; manufacturer: string; vendorId?: string; productId?: string; }

contextBridge.exposeInMainWorld('radio', {
  testMode: process.env.MASSI_TEST === '1',   // E2E hook gate (see renderer `__v1test`) — off for users
  listPorts: (): Promise<PortInfo[]> => ipcRenderer.invoke('ports:list'),
  connect: (path: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('radio:connect', path),
  disconnect: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('radio:disconnect'),
  handshake: (): Promise<{ ok: boolean; error?: string; sent?: string; received?: string; bytes?: number }> =>
    ipcRenderer.invoke('radio:handshake'),
  read: (): Promise<{ ok: boolean; error?: string; model?: string; channelCount?: number; settings?: any; channels?: any[] }> =>
    ipcRenderer.invoke('radio:read'),
  applySettings: (edit: any): Promise<{ ok: boolean; error?: string; settings?: any }> =>
    ipcRenderer.invoke('radio:applySettings', edit),
  writeChannels: (edits: any[], vfos?: any[]): Promise<{ ok: boolean; error?: string; channels?: any[]; vfoChannels?: any[] }> =>
    ipcRenderer.invoke('radio:writeChannels', edits, vfos),
  applyEncryption: (keys: any[]): Promise<{ ok: boolean; error?: string; encryption?: any[] }> =>
    ipcRenderer.invoke('radio:applyEncryption', keys),
  writeRadioIds: (ids: any[]): Promise<{ ok: boolean; error?: string; radioIds?: any[] }> =>
    ipcRenderer.invoke('radio:writeRadioIds', ids),
  writeZones: (zones: any[]): Promise<{ ok: boolean; error?: string; zones?: any[] }> =>
    ipcRenderer.invoke('radio:writeZones', zones),
  writeQuickText: (items: any[]): Promise<{ ok: boolean; error?: string; quickText?: any[] }> =>
    ipcRenderer.invoke('radio:writeQuickText', items),
  writeScans: (items: any[]): Promise<{ ok: boolean; error?: string; scans?: any[] }> =>
    ipcRenderer.invoke('radio:writeScans', items),
  writeDmrBasic: (edit: any): Promise<{ ok: boolean; error?: string; dmrBasic?: any }> =>
    ipcRenderer.invoke('radio:writeDmrBasic', edit),
  writeAlarms: (items: any[]): Promise<{ ok: boolean; error?: string; alarms?: any[] }> =>
    ipcRenderer.invoke('radio:writeAlarms', items),
  writeDtmf: (items: any[]): Promise<{ ok: boolean; error?: string; dtmf?: any[] }> =>
    ipcRenderer.invoke('radio:writeDtmf', items),
  writeDtmfSetting: (edit: any): Promise<{ ok: boolean; error?: string; dtmfSetting?: any }> =>
    ipcRenderer.invoke('radio:writeDtmfSetting', edit),
  writeVfoScan: (edit: any): Promise<{ ok: boolean; error?: string; vfoScan?: any }> =>
    ipcRenderer.invoke('radio:writeVfoScan', edit),
  writeFm: (items: any[]): Promise<{ ok: boolean; error?: string; fm?: any[] }> =>
    ipcRenderer.invoke('radio:writeFm', items),
  writeFmSetting: (edit: any): Promise<{ ok: boolean; error?: string; fmSetting?: any }> =>
    ipcRenderer.invoke('radio:writeFmSetting', edit),
  writeOneTouch: (items: any[]): Promise<{ ok: boolean; error?: string; oneTouch?: any[] }> =>
    ipcRenderer.invoke('radio:writeOneTouch', items),
  readContacts: (): Promise<{ ok: boolean; error?: string; contacts?: any[] }> =>
    ipcRenderer.invoke('radio:readContacts'),
  writeContacts: (contacts: any[]): Promise<{ ok: boolean; error?: string; contacts?: any[] }> =>
    ipcRenderer.invoke('radio:writeContacts', contacts),
  readRxGroups: (): Promise<{ ok: boolean; error?: string; rxGroups?: any[] }> =>
    ipcRenderer.invoke('radio:readRxGroups'),
  writeRxGroups: (groups: any[]): Promise<{ ok: boolean; error?: string; rxGroups?: any[] }> =>
    ipcRenderer.invoke('radio:writeRxGroups', groups),
  readV1AddrBook: () => ipcRenderer.invoke('radio:readV1AddrBook'),
  writeV1AddrBook: (contacts: any[]) => ipcRenderer.invoke('radio:writeV1AddrBook', contacts),
  readAddrBook: (limit?: number, pwd?: string): Promise<{ ok: boolean; error?: string; total?: number; addrBook?: any[] }> => ipcRenderer.invoke('radio:readAddrBook', limit, pwd),
  writeAddrBook: (contacts: any[], pwd?: string): Promise<{ ok: boolean; error?: string; written?: number }> => ipcRenderer.invoke('radio:writeAddrBook', contacts, pwd),
  open: (): Promise<{ ok: boolean; error?: string; [k: string]: any }> => ipcRenderer.invoke('codeplug:open'),
  hd2Blank: (): Promise<{ ok: boolean; error?: string; [k: string]: any }> => ipcRenderer.invoke('codeplug:hd2Blank'),
  openV1: (): Promise<{ ok: boolean; error?: string; [k: string]: any }> => ipcRenderer.invoke('codeplug:openV1'),
  writeV1Image: (payload: Record<string, unknown>): Promise<{ ok: boolean; error?: string; chunksWritten?: number }> => ipcRenderer.invoke('radio:writeV1Image', payload),
  saveV1Image: (payload: Record<string, unknown>, saveAs: boolean): Promise<{ ok: boolean; error?: string; path?: string }> => ipcRenderer.invoke('codeplug:saveV1Image', payload, saveAs),
  saveV1: (edits: Array<{ name: string; rxMHz: number; txMHz: number }>): Promise<{ ok: boolean; error?: string; path?: string; skipped?: string[] }> => ipcRenderer.invoke('codeplug:saveV1', edits),
  readV1: (): Promise<{ ok: boolean; error?: string; [k: string]: any }> => ipcRenderer.invoke('radio:readV1'),
  readV1Logo: (): Promise<{ ok: boolean; error?: string; data?: string; bytes?: number; blockOffset?: number; candidates?: Array<{ block: number; ff: number; zero: number; distinct: number; ok: boolean }> }> => ipcRenderer.invoke('radio:readV1Logo'),
  writeV1Logo: (b64: string): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('radio:writeV1Logo', b64),
  readBFF8HP: (): Promise<{ ok: boolean; error?: string; model?: string; channelCount?: number; channels?: any[]; settings?: Record<string, number | boolean>; settingsSchema?: any[] }> => ipcRenderer.invoke('radio:readBFF8HP'),
  writeBFF8HP: (payload: any[] | { channels?: any[]; settings?: Record<string, number | boolean> }): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('radio:writeBFF8HP', payload),
  readRT97: (): Promise<{ ok: boolean; error?: string; model?: string; channelCount?: number; channels?: any[]; settings?: any; band?: number }> => ipcRenderer.invoke('radio:readRT97'),
  writeRT97: (payload: { channels?: any[]; settings?: any; band?: number }): Promise<{ ok: boolean; error?: string }> => ipcRenderer.invoke('radio:writeRT97', payload),
  bfCsvOpen: (): Promise<{ ok: boolean; error?: string; path?: string; text?: string }> => ipcRenderer.invoke('codeplug:bfCsvOpen'),
  bfCsvSave: (text: string, defName: string): Promise<{ ok: boolean; error?: string; path?: string }> => ipcRenderer.invoke('codeplug:bfCsvSave', text, defName),
  openBFImg: (): Promise<any> => ipcRenderer.invoke('codeplug:openBFImg'),
  saveBFImg: (payload: any): Promise<{ ok: boolean; error?: string; path?: string }> => ipcRenderer.invoke('codeplug:saveBFImg', payload),
  openRT97: (): Promise<{ ok: boolean; error?: string; path?: string; channels?: any[]; settings?: any; band?: number }> => ipcRenderer.invoke('codeplug:openRT97'),
  saveRT97: (payload: { channels: any[]; settings: any; band: number; saveAs?: boolean }): Promise<{ ok: boolean; error?: string; path?: string }> => ipcRenderer.invoke('codeplug:saveRT97', payload),
  mototrboRead: (): Promise<{ ok: boolean; error?: string; model?: string; channelCount?: number; password?: string | null; channels?: any[] }> =>
    ipcRenderer.invoke('radio:mototrboRead'),
  mototrboWrite: (edited: any[], commit: boolean, settingsEdits?: Record<string, number | string>, networkEdits?: Record<string, number | string>, menuEdits?: Record<string, number | string>, accessoryEdits?: Record<string, number | string>, controlButtonEdits?: Record<string, number | string>, scanEdits?: Record<string, number | string>, digSigEdits?: Record<string, number | string>, digEmerEdits?: Record<string, number | string>, capPlusEdits?: Record<string, number | string>, qciiEdits?: Array<{ itemId: number; edits: Record<string, number | string> }>, mdcSysEdits?: Array<{ itemId: number; edits: Record<string, number | string> }>, phoneEdits?: Record<string, number | string>, telemetryEdits?: Array<{ itemId: number; desc?: string; ioConfig?: number; mode?: number; pulseMs?: number; targetVio?: number; channelRef?: number; callRef?: number; textRef?: number }>, zoneAssignEdits?: Array<{ zoneItemId: number; recordIds: number[] }>, zoneEdits?: Array<{ itemId: number; name: string }>, contactEdits?: Array<{ itemId: number; kind: string; name: string; callId: number; callType: number; anType?: number; mdcSysRef?: number; revertRef?: number; callFormat?: number; stripTones?: boolean; toneA?: number; toneB?: number; qciiSysRef?: number; ringType?: number; routeType?: number; callRxTone?: boolean; txMsgAlertTone?: number; phoneNumber?: string }>, listEdits?: { rxGroups?: Array<{ itemId: number; name: string; memberContactIds: number[] }>; capRxGroups?: Array<{ itemId: number; name: string; memberContactIds: number[] }>; scanLists?: Array<{ itemId: number; name: string; memberChannelIds: number[]; priority1: number; priority2: number; designatedTx: number; plType?: number; talkback?: boolean; channelMarker?: boolean; signalingHoldMs?: number; prioritySampleMs?: number }>; roam?: Array<{ itemId: number; name: string; memberChannelIds: number[]; rssi?: number }>; capVoice?: Array<{ itemId: number; name: string; memberChannelIds: number[] }>; capData?: Array<{ itemId: number; name: string; memberChannelIds: number[] }>; capSites?: Array<{ itemId: number; name: string; rssi?: number; sites: Array<{ letId: number; name: string; siteId: number; voiceRef: number; dataRef: number; rxGroupRef: number }> }> }, allowStructural?: boolean, privacyEdits?: Array<{ itemId: number; keyId: number; key: string; name: string }>, quickTextEdits?: string[], oneTouchEdits?: Array<{ slot: number; callMode: number; callType: number; contactRef: number; textRef: number; channelRef?: number }>, programKeyEdits?: Array<{ key: number; mode: number; contactRef: number }>, basicPrivacyIndex?: number, digEmerSysEdits?: Array<{ itemId: number; edits: Record<string, number | string> }>, systemOps?: { adds?: Array<{ kind: 'mdc' | 'qcii' | 'digemer'; name: string }>; dels?: Array<{ kind: 'mdc' | 'qcii' | 'digemer'; itemId: number }> }, zoneOrder?: number[]): Promise<{ ok: boolean; error?: string; written?: number; message?: string; needsStructuralConfirm?: boolean; creates?: number; deletes?: number; created?: number; deleted?: number }> =>
    ipcRenderer.invoke('radio:mototrboWrite', edited, commit, settingsEdits, networkEdits, menuEdits, accessoryEdits, controlButtonEdits, scanEdits, digSigEdits, digEmerEdits, capPlusEdits, qciiEdits, mdcSysEdits, phoneEdits, telemetryEdits, zoneAssignEdits, zoneEdits, contactEdits, listEdits, allowStructural, privacyEdits, quickTextEdits, oneTouchEdits, programKeyEdits, basicPrivacyIndex, digEmerSysEdits, systemOps, zoneOrder),
  autoloadCtb: (): Promise<{ path: string; view?: string }> => ipcRenderer.invoke('app:autoloadCtb'),
  mototrboCloneSource: (): Promise<{ ok: boolean; error?: string; source?: { name: string; id: number } | null; channels?: number; zones?: number; contacts?: number }> =>
    ipcRenderer.invoke('radio:mototrboCloneSource'),
  mototrboClonePreview: (name: string, id: number): Promise<{ ok: boolean; error?: string; before?: { name: string; id: number } | null; after?: { name: string; id: number } | null; creates?: number; overwrites?: number; deletes?: number; keptTargetKeySlots?: boolean; keysLoaded?: number }> =>
    ipcRenderer.invoke('radio:mototrboClonePreview', name, id),
  mototrboCloneWrite: (): Promise<{ ok: boolean; error?: string; written?: number; created?: number; deleted?: number; message?: string; name?: string; id?: number }> =>
    ipcRenderer.invoke('radio:mototrboCloneWrite'),
  mototrboKeystoreGet: (): Promise<{ ok: boolean; keys: Record<string, string> }> => ipcRenderer.invoke('mototrbo:keystoreGet'),
  mototrboKeystoreSave: (entries: Array<{ keyId: number; key: string }>): Promise<{ ok: boolean; error?: string; keys?: Record<string, string> }> => ipcRenderer.invoke('mototrbo:keystoreSave', entries),
  mototrboLinkGet: (): Promise<{ connectIp: string; known: string[] }> => ipcRenderer.invoke('mototrbo:linkGet'),
  mototrboLinkSet: (ip: string): Promise<{ ok: boolean; error?: string; connectIp?: string; known?: string[] }> => ipcRenderer.invoke('mototrbo:linkSet', ip),
  mototrboHelp: (): Promise<{ found: boolean; path: string | null; help: Record<string, { title: string; description: string; options?: Array<{ label: string; description: string }>; notes?: string[] }>; error?: string }> =>
    ipcRenderer.invoke('mototrbo:help'),
  readDM32: (): Promise<{ ok: boolean; error?: string; model?: string; firmware?: string; channelCount?: number; channels?: any[]; zones?: any[]; scanLists?: any[]; radioIds?: any[]; contacts?: any[]; quickText?: any[]; rxGroups?: any[]; settings?: Record<string, string | number | boolean>; settingsSchema?: any[]; extras?: Record<string, string[]> }> => ipcRenderer.invoke('radio:readDM32'),
  openDM32: (): Promise<{ ok: boolean; error?: string; path?: string; model?: string; firmware?: string; channelCount?: number; channels?: any[]; zones?: any[]; scanLists?: any[]; radioIds?: any[]; contacts?: any[]; quickText?: any[]; rxGroups?: any[]; settings?: Record<string, string | number | boolean>; settingsSchema?: any[]; vfoA?: any; vfoB?: any; extras?: Record<string, string[]> }> => ipcRenderer.invoke('codeplug:openDM32'),
  dm32Blank: (): Promise<{ ok: boolean; blank?: boolean; model?: string; firmware?: string; channelCount?: number; channels?: any[]; zones?: any[]; scanLists?: any[]; radioIds?: any[]; contacts?: any[]; quickText?: any[]; rxGroups?: any[]; settings?: Record<string, string | number | boolean>; settingsSchema?: any[]; vfoA?: any; vfoB?: any; extras?: Record<string, string[]> }> => ipcRenderer.invoke('codeplug:dm32Blank'),
  reopenDM32: (path: string): Promise<{ ok: boolean; error?: string; path?: string; [k: string]: any }> => ipcRenderer.invoke('codeplug:reopenDM32', path),
  autoFindDM32: (): Promise<{ ok: boolean; error?: string; path?: string; [k: string]: any }> => ipcRenderer.invoke('codeplug:autoFindDM32'),
  saveDM32: (payload: { channels?: any[]; zones?: any[]; scanLists?: any[]; radioIds?: any[]; contacts?: any[]; quickText?: any[]; rxGroups?: any[]; settings?: Record<string, string | number | boolean>; vfoA?: any; vfoB?: any }): Promise<{ ok: boolean; error?: string; path?: string; changed?: number }> => ipcRenderer.invoke('codeplug:saveDM32', payload),
  writeDM32: (payload: { channels?: any[]; zones?: any[]; scanLists?: any[]; radioIds?: any[]; contacts?: any[]; quickText?: any[]; rxGroups?: any[]; settings?: Record<string, string | number | boolean> }): Promise<{ ok: boolean; error?: string; wrote?: number }> => ipcRenderer.invoke('radio:writeDM32', payload),
  readAnytone: (): Promise<{ ok: boolean; error?: string; model?: string; channelCount?: number; channels?: any[]; contacts?: any[]; radioIds?: any[]; zones?: any[]; groupLists?: any[]; scanLists?: any[]; settings?: Record<string, number | boolean | string>; settingsSchema?: any[] }> => ipcRenderer.invoke('radio:readAnytone'),
  openAnytoneRdt: (): Promise<{ ok: boolean; error?: string; source?: string; path?: string; model?: string; firmware?: string; channelCount?: number; channels?: any[]; contacts?: any[]; radioIds?: any[]; zones?: any[]; groupLists?: any[]; scanLists?: any[]; settings?: Record<string, number | boolean | string>; settingsSchema?: any[] }> => ipcRenderer.invoke('codeplug:openAnytoneRdt'),
  openMototrboCtb: (ctbPath?: string): Promise<{ ok: boolean; error?: string; source?: string; path?: string; model?: string; channelCount?: number; password?: string | null; radioName?: string; radioId?: number; language?: string; channels?: any[]; contacts?: any[]; zones?: any[]; scanLists?: any[]; rxGroups?: any[]; oneTouch?: any[]; quickText?: string[]; importGaps?: string[] }> => ipcRenderer.invoke('codeplug:openMototrboCtb', ctbPath),
  readAnytoneUserDb: (): Promise<{ ok: boolean; error?: string; users?: any[] }> => ipcRenderer.invoke('radio:readAnytoneUserDb'),
  exportAnytoneCsv: (files: string[], users?: any[]): Promise<{ ok: boolean; error?: string; dir?: string; wrote?: number }> => ipcRenderer.invoke('codeplug:exportAnytoneCsv', files, users),
  importAnytoneCsv: (): Promise<any> => ipcRenderer.invoke('codeplug:importAnytoneCsv'),
  anytonePicture: (op: 'read' | 'write', which: string, data?: number[]): Promise<{ ok: boolean; error?: string; data?: number[] }> => ipcRenderer.invoke('radio:anytonePicture', op, which, data),
  anytoneSatellites: (rows: any[]): Promise<{ ok: boolean; error?: string; written?: number }> => ipcRenderer.invoke('radio:anytoneSatellites', rows),
  writeAnytoneUserDb: (users: any[]): Promise<{ ok: boolean; error?: string; blocks?: number; count?: number }> => ipcRenderer.invoke('radio:writeAnytoneUserDb', users),
  writeAnytone: (payload: { channels?: any[]; contacts?: any[]; radioIds?: any[]; zones?: any[]; groupLists?: any[]; scanLists?: any[]; settings?: Record<string, number | boolean | string>; dtmf?: any[]; twoTone?: any[]; fiveTone?: any[]; aprs?: any; talkAlias?: any; roamCh?: any[] }): Promise<{ ok: boolean; error?: string; wrote?: number; warnings?: string[] }> => ipcRenderer.invoke('radio:writeAnytone', payload),
  writeV1: (payload: { channels?: Array<Record<string, unknown>>; radioIds?: Array<Record<string, unknown>>; contacts?: Array<Record<string, unknown>>; settings?: Record<string, unknown>; zones?: Array<Record<string, unknown>>; quickText?: Array<Record<string, unknown>>; oneKeyCall?: Array<Record<string, unknown>>; enc?: Record<string, Array<number | string | null>>; dtmf?: Record<string, unknown>; fm?: Record<string, unknown> }): Promise<{ ok: boolean; error?: string; chunksWritten?: number }> => ipcRenderer.invoke('radio:writeV1', payload),
  save: (): Promise<{ ok: boolean; error?: string; path?: string }> => ipcRenderer.invoke('codeplug:save'),
  fwPickBase: (): Promise<{ ok: boolean; error?: string; path?: string; name?: string; powerOnTone?: boolean }> => ipcRenderer.invoke('firmware:pickBase'),
  fwSavePatched: (patch: { bootImage?: string; powerOnTone?: boolean; zone32?: boolean }): Promise<{ ok: boolean; error?: string; path?: string }> => ipcRenderer.invoke('firmware:savePatched', patch),
  fwDfuProbe: (): Promise<{ ok: boolean; error?: string; responded?: boolean; knock?: string; link?: string; info?: string; infoAscii?: string; menu?: string }> => ipcRenderer.invoke('firmware:dfuProbe'),
  fwFlash: (patch: { bootImage?: string; powerOnTone?: boolean; zone32?: boolean }): Promise<{ ok: boolean; error?: string; log?: string[] }> => ipcRenderer.invoke('firmware:flash', patch),
  zoneSetFormat: (massiOS: boolean): Promise<{ ok: boolean }> => ipcRenderer.invoke('zone:setFormat', massiOS),
  checkUpdate: (): Promise<{ current: string; latest?: string; newer: boolean; url: string; error?: string }> => ipcRenderer.invoke('app:checkUpdate', true),
  about: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('app:about'),
  dm32CsvRead: (): Promise<{ ok: boolean; error?: string; contacts?: any[]; max?: number }> => ipcRenderer.invoke('radio:dm32CsvRead'),
  dm32CsvWrite: (list: any[]): Promise<{ ok: boolean; error?: string; pages?: number; max?: number }> => ipcRenderer.invoke('radio:dm32CsvWrite', list),
  dm32Schema: (): Promise<{ ok: boolean; settingsSchema?: any[]; recScreens?: any[] }> => ipcRenderer.invoke('codeplug:dm32Schema'),
  anytoneSchema: (gd: boolean): Promise<{ ok: boolean; settingsSchema?: any[] }> => ipcRenderer.invoke('codeplug:anytoneSchema', gd),
  dm32Info: (): Promise<{ ok: boolean; error?: string; info?: Record<string, string> }> => ipcRenderer.invoke('radio:dm32Info'),
  picOpenBin: (): Promise<{ ok: boolean; error?: string; path?: string; bytes?: number; data?: string }> => ipcRenderer.invoke('picture:openBin'),
  picSaveBin: (b64: string): Promise<{ ok: boolean; error?: string; path?: string }> => ipcRenderer.invoke('picture:saveBin', b64),
  onProgress: (cb: (p: { phase: string; done: number; total: number }) => void) =>
    ipcRenderer.on('read:progress', (_e, p) => cb(p)),
});
