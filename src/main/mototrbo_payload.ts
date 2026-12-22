// The XPR 6550 live-read payload (what the renderer receives), built from the raw part-0x80 ISH items.
// Extracted from main.ts radio:mototrboRead so tools (e.g. the OEM .ctb oracle audit) run the exact same decode.
export async function buildTrboReadPayload(items: any[], serial: string): Promise<{ payload: any; parsed: any[] }> {
  const { findPasswordBlock, quickRecover } = await import('./mototrbo.js');
  const { channelsFromItems, contactsFromItems, zonesFromItems, radioConfigFromItems,
      scanListsFromItems, rxGroupsFromItems, capRxGroupsFromItems, radioSettingsFromItems, oneTouchFromItems, quickTextFromItems,
      networkFromItems, menuFromItems, accessoriesFromItems, controlButtonsFromItems, scanSettingsFromItems, digSigFromItems, digEmerFromItems, capPlusSystemFromItems, qciiSystemFromItems, mdcSystemFromItems, phoneSystemFromItems, programKeysFromItems, mdcSystemsFromItems, qciiSystemsFromItems, telemetryFromItems, privacyKeysFromItems, rasKeysFromItems, lastProgrammedFromItems, serialFromItems, digEmerSystemsFromItems, capSitesListsFromItems, capVoiceListsFromItems, capDataListsFromItems, roamListsFromItems, MOTOTRBO_DIGITAL_CONTACT_TYPE } = await import('../codeplug/mototrbo.js');
  const contacts = contactsFromItems(items as any);
  const zones = zonesFromItems(items as any);
  const radioCfg = radioConfigFromItems(items as any);
  const scanLists = scanListsFromItems(items as any);
  const rxGroups = rxGroupsFromItems(items as any);
  const capRxGroups = capRxGroupsFromItems(items as any);
  const settings = radioSettingsFromItems(items as any);
  // digital contact itemId → name, to resolve a channel's TGLISTIT reference to a readable name.
  const digContactById = new Map<number, string>();
  for (const ct of contacts) if (ct.kind === 'digital') digContactById.set(ct.itemId, ct.name);
  const parsed = channelsFromItems(items as any);
  const rxGroupById = new Map<number, string>();
  for (const g of rxGroups) rxGroupById.set(g.itemId, g.name);
  const chans = parsed.map((c) => {
    const refType = (c.contactRef >>> 16) & 0xffff, refId = c.contactRef & 0xffff;
    const contactName = c.contactRef === 0 ? ''
      : (refType === MOTOTRBO_DIGITAL_CONTACT_TYPE ? (digContactById.get(refId) ?? `#${refId}`) : `#${refId}`);
    const glId = c.groupListRef & 0xffff;
    const groupListName = c.groupListRef === 0 ? '' : (rxGroupById.get(glId) ?? `#${glId}`);
    return {
      number: c.number, itemId: c.itemId, name: c.name, rxMHz: c.rxMHz, txMHz: c.txMHz,
      rxOffGrid: c.rxOffGrid, txOffGrid: c.txOffGrid,
      channelType: c.channelType, bandwidth: c.bandwidth, power: c.power,
      rxOnly: c.rxOnly, talkaround: c.talkaround, admit: c.admit, tot: c.tot,
      rxSquelchTy: c.rxSquelchTy, txSquelchTy: c.txSquelchTy,
      rxToneHz: c.rxToneHz, txToneHz: c.txToneHz, rxDpl: c.rxDpl, txDpl: c.txDpl,
      rxDplInvert: c.rxDplInvert, txDplInvert: c.txDplInvert,
      colorCode: c.colorCode, timeslot: c.timeslot, contactRef: c.contactRef, contactName,
      groupListRef: c.groupListRef, groupListName,
      autoScan: c.autoScan, vox: c.vox, loneWorker: c.loneWorker, optionBoard: c.optionBoard,
      emphasis: c.emphasis, rfAgc: c.rfAgc, audioEnh: c.audioEnh, squelchLevel: c.squelchLevel,
      allowInterrupt: c.allowInterrupt, inCallCrit: c.inCallCrit,
      tocEn: c.tocEn, rxRefFreq: c.rxRefFreq, txRefFreq: c.txRefFreq, totRekeyDelay: c.totRekeyDelay,
      rxSigSql: c.rxSigSql, voicePrivacy: c.voicePrivacy, intrptMsgDly: c.intrptMsgDly,
      devMedData: c.devMedData, opOnTich: c.opOnTich, revBurst: c.revBurst, plReqData: c.plReqData,
      prvtClStPop: c.prvtClStPop, iffilter: c.iffilter,
    };
  });
  const blk = findPasswordBlock(items);
  const password = blk ? quickRecover(blk.salt, blk.hash) : null;
  // Codeplug Memory Usage (OEM Device Information ▸ Codeplug Memory Usage, IMG_0430). Used = sum of the
  // App-partition (part 0x80) ISH item data bytes read from the radio; "Channels and Zones" = channel
  // records (0x0FFB) + zone headers (0x0FFC) + zone/pool assignment lets (0x0FFD); "Other" = the rest.
  // Total = the XPR 6550 App_Partition codeplug capacity (162740 bytes, the value the OEM CPS reports for
  // this model). Computed from the real items read, so it reflects the radio's actual occupancy.
  const CPLG_CAPACITY = 162740;
  const p80 = (items as Array<{ part: number; type: number; data: Uint8Array }>).filter((it) => it.part === 0x80);
  const chZoneSet = new Set([0x0ffb, 0x0ffc, 0x0ffd]);
  const usedTotal = p80.reduce((a, it) => a + it.data.length, 0);
  const usedChZone = p80.filter((it) => chZoneSet.has(it.type)).reduce((a, it) => a + it.data.length, 0);
  const memFree = Math.max(0, CPLG_CAPACITY - usedTotal);
  const memoryUsage = { total: CPLG_CAPACITY, used: usedTotal, free: memFree, categories: [
    { desc: 'Free', bytes: memFree },
    { desc: 'Channels and Zones', bytes: usedChZone },
    { desc: 'Other', bytes: Math.max(0, usedTotal - usedChZone) },
  ] };
  const payload = {
    ok: true, model: 'Motorola XPR 6550', channelCount: chans.length, channels: chans,
    password: password ?? radioCfg?.cpsPassword ?? null,
    deviceInfo: { memoryUsage, serial, ...(lastProgrammedFromItems(items as any) ?? {}) },
    basicPrivacyAvailable: !!(await import('./mototrbo_keys.js')).loadBasicPrivacyTable(),
    radioName: radioCfg?.radioName ?? '', radioId: radioCfg?.radioId ?? 0, language: radioCfg?.language ?? '',
    contacts: contacts.map((c) => ({ itemId: c.itemId, kind: c.kind, name: c.name, callId: c.callId, callType: c.callType, anType: c.anType, mdcSysRef: c.mdcSysRef, revertRef: c.revertRef, callFormat: c.callFormat, stripTones: c.stripTones, toneA: c.toneA, toneB: c.toneB, qciiSysRef: c.qciiSysRef, ringType: c.ringType, routeType: c.routeType, callRxTone: c.callRxTone, txMsgAlertTone: c.txMsgAlertTone })),
    mdcSystems: mdcSystemsFromItems(items as any),
    qciiSystems: qciiSystemsFromItems(items as any),
    telemetry: telemetryFromItems(items as any),
    privacyKeys: privacyKeysFromItems(items as any),
    rasKeys: rasKeysFromItems(items as any),
    zones: zones.map((z) => ({ itemId: z.itemId, name: z.name, zoneIndex: z.zoneIndex, zoneType: z.zoneType, isPool: z.isPool, channelNumbers: z.channelNumbers })),
    scanLists: scanLists.map((s) => ({ itemId: s.itemId, name: s.name, memberCount: s.memberRefs.length,
      priority1: s.priority1Ref, priority2: s.priority2Ref, designatedTx: s.designatedTxRef, memberRefs: s.memberRefs,
      plType: s.plType, talkback: s.talkback, channelMarker: s.channelMarker, signalingHoldMs: s.signalingHoldMs, prioritySampleMs: s.prioritySampleMs })),
    rxGroups: rxGroups.map((g) => ({ itemId: g.itemId, name: g.name, memberCount: g.memberRefs.length, memberRefs: g.memberRefs })),
    capRxGroups: capRxGroups.map((g) => ({ itemId: g.itemId, name: g.name, memberCount: g.memberRefs.length, memberRefs: g.memberRefs })),
    settings,
    oneTouch: oneTouchFromItems(items as any),
    programKeys: programKeysFromItems(items as any),
    quickText: quickTextFromItems(items as any),
    network: networkFromItems(items as any),
    menu: menuFromItems(items as any),
    accessories: accessoriesFromItems(items as any),
    controlButtons: controlButtonsFromItems(items as any),
    scan: scanSettingsFromItems(items as any),
    digSig: digSigFromItems(items as any),
    digEmer: digEmerFromItems(items as any, chans.map((c) => ({ itemId: c.itemId, name: c.name }))),
    phoneSystemList: (items as any[]).filter((it) => it.part === 0x80 && it.type === 0x0f88 && it.data.length >= 54).map((it) => ({ itemId: it.id, name: (() => { let n = ''; for (let i = 0; i < 32; i += 2) { const c = (it.data[22 + i] << 8) | it.data[23 + i]; if (!c) break; n += String.fromCharCode(c); } return n; })() })),
    digEmerSystemList: digEmerSystemsFromItems(items as any).map((s) => ({ itemId: s.itemId, name: s.name, settings: digEmerFromItems(items as any, chans.map((c) => ({ itemId: c.itemId, name: c.name })), s.itemId) })),
    capPlusSystem: capPlusSystemFromItems(items as any, contacts.filter((c) => c.kind === 'capplus').map((c) => ({ itemId: c.itemId, name: c.name }))),   // CPLayout: CAPPLUSESS contact → CAPACITY_PLUS_UCL (4002)
    qciiSystem: qciiSystemFromItems(items as any),
    mdcSystem: mdcSystemFromItems(items as any, chans.map((c) => ({ itemId: c.itemId, name: c.name }))),
    // Per-system lists (XPR6550 allows multiple systems): one full settings set per system block.
    qciiSystemList: qciiSystemsFromItems(items as any).map((s) => ({ itemId: s.itemId, name: s.name, settings: qciiSystemFromItems(items as any, s.itemId) })),
    mdcSystemList: mdcSystemsFromItems(items as any).map((s) => ({ itemId: s.itemId, name: s.name, settings: mdcSystemFromItems(items as any, chans.map((c) => ({ itemId: c.itemId, name: c.name })), s.itemId) })),
    phone: phoneSystemFromItems(items as any),
    // Capacity Plus Voice/Data channel lists + Sites table, and the Roam view of the scan lists.
    // Display-only (write gated): his conventional radio carries the empty default "List1" of each,
    // which is exactly what the OEM shows for this codeplug. Resolve the site row's list refs to names.
    ...(() => {
      const capVoice = capVoiceListsFromItems(items as any);
      const capData = capDataListsFromItems(items as any);
      const capSites = capSitesListsFromItems(items as any);
      const voiceById = new Map(capVoice.map((v) => [v.itemId, v.name] as const));
      const dataById = new Map(capData.map((v) => [v.itemId, v.name] as const));
      const refName = (ref: number, by: Map<number, string>) => ref === 0 ? '' : (by.get(ref & 0xffff) ?? `#${ref & 0xffff}`);
      return {
        capVoice: capVoice.map((v) => ({ itemId: v.itemId, name: v.name, memberCount: v.memberRefs.length, memberRefs: v.memberRefs })),
        capData: capData.map((v) => ({ itemId: v.itemId, name: v.name, memberCount: v.memberRefs.length, memberRefs: v.memberRefs })),
        capSites: capSites.map((l) => ({ itemId: l.itemId, name: l.name, rssi: l.rssiRaw > 127 ? l.rssiRaw - 256 : l.rssiRaw, sites: l.sites.map((s) => ({
          itemId: s.itemId, name: s.name, siteId: s.siteId,
          // FULL refs ([type:2][id:2]) end-to-end — stripping the type turned List1 (0x0FA70000) into None on the
          // next list write (audit 2026-12-19). Renderer option values carry the same full refs.
          voiceRef: s.voiceRef >>> 0, dataRef: s.dataRef >>> 0, rxGroupRef: s.rxGroupRef >>> 0,
          voiceName: refName(s.voiceRef, voiceById), dataName: refName(s.dataRef, dataById), rxGroupName: refName(s.rxGroupRef, rxGroupById),
        })) })),
        roam: roamListsFromItems(items as any).map((r) => ({ itemId: r.itemId, name: r.name, memberCount: r.memberRefs.length, memberRefs: r.memberRefs, rssiRaw: r.rssiRaw })),
      };
    })(),
  };
  return { payload, parsed };
}
