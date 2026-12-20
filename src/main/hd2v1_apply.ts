// HD2 V1 write application (shared by the live radio Write, the .tw→radio Write and the E2E/offline replay tools).
// Pure orchestration over a C7000Session-like object — no Electron imports, so scripts can run it against an image.
import { writeV1Channels, writeV1Contacts, writeV1Zones, writeV1RxGroupLists, writeV1QuickText, writeV1Settings, type V1ReadResult, type V1Channel, type V1RadioId, type V1Contact, type V1Zone, type V1RxGroupList, type V1QuickText, type V1OneKeyCall, type V1Encryption, type V1Dtmf, type V1Fm, type V1Vfos, type V1Freqset } from '../codeplug/hd2v1_radio.js';

export type V1WritePayload = { updateTime?: boolean; channels?: Array<Partial<V1Channel>>; radioIds?: V1RadioId[]; contacts?: V1Contact[]; settings?: Record<string, number | string | boolean>; zones?: V1Zone[]; rxGroupLists?: V1RxGroupList[]; quickText?: V1QuickText[]; oneKeyCall?: V1OneKeyCall[]; enc?: Partial<V1Encryption>; dtmf?: V1Dtmf; fm?: V1Fm; vfos?: Partial<V1Vfos>; freqset?: V1Freqset };

export async function applyV1Writes(session: any, lv: V1ReadResult, payload: V1WritePayload, edited: V1Channel[], onProgress?: (phase: string, done: number, total: number) => void): Promise<number> {
  const chEdits = payload.channels;
  let chunks = 0;
  if (chEdits) {
    const res = await writeV1Channels(session, lv, edited, (phase, done, total) => {
      onProgress?.(phase, done, total);
    });
    if (res.failed.length) throw new Error(`some channel blocks were not acknowledged: ${res.failed.map((b) => '0x' + b.toString(16)).join(', ')}`);
    chunks += res.chunksWritten;
  }
  if (payload.contacts) {
    const r = await writeV1Contacts(session, lv, payload.contacts);
    chunks += r.written;
  }
  if (payload.zones) {
    const r = await writeV1Zones(session, lv, payload.zones);
    chunks += r.written;
  }
  if (payload.rxGroupLists) {
    const r = await writeV1RxGroupLists(session, lv, payload.rxGroupLists);
    chunks += r.written;
  }
  if (payload.quickText) {
    const r = await writeV1QuickText(session, lv, payload.quickText);
    chunks += r.written;
  }
  // Settings AND radio IDs both live in the 0x0F config partition, which the radio only commits
  // as a WHOLE on END — so they go through one full-partition write (read all config, overlay the
  // edits, write all 111 pages). A partial write silently corrupts the committed config.
  const scan = v1ScanBits(lv, payload, edited);
  if (payload.settings || payload.radioIds || payload.oneKeyCall || payload.enc || payload.dtmf || payload.fm || payload.vfos || v1Presence(lv, edited) || scan) {
    const r = await writeV1Settings(session, lv, payload.settings ?? {}, payload.radioIds, (phase, done, total) => {
      onProgress?.(phase, done, total);
    }, payload.oneKeyCall, payload.enc, payload.dtmf, payload.fm, payload.vfos, v1Presence(lv, edited), scan);
    chunks += r.written;
  }
  return chunks;
}

// Per-slot presence for the channel bitmaps when the table's shape changed (count, holes, or order); undefined = unchanged.
// Per-slot Scan Add for the 0x2177 bitmap — only when channels were sent and a channel's Scan Add or the table shape changed.
export function v1ScanBits(lv: V1ReadResult, payload: V1WritePayload, edited: V1Channel[]): boolean[] | undefined {
  if (!payload.channels) return undefined;
  const shape = v1Presence(lv, edited) !== undefined;
  const bySlot: boolean[] = [];
  edited.forEach((c, i) => { const slot = shape ? i : (c.slotIndex ?? i); bySlot[slot] = !c.empty && !!c.scanAdd; });
  const before: boolean[] = []; lv.channels.forEach((c, i) => { before[c.slotIndex ?? i] = !!c.scanAdd; });
  const n = Math.max(bySlot.length, before.length);
  for (let k = 0; k < n; k++) bySlot[k] = !!bySlot[k];
  if (!shape && bySlot.every((v, k) => v === !!before[k])) return undefined;
  return bySlot;
}
export function v1Presence(lv: V1ReadResult, edited: V1Channel[]): boolean[] | undefined {
  const before = lv.channels.map((c, i) => c.slotIndex ?? i);
  const after: number[] = []; edited.forEach((c, i) => { if (!c.empty) after.push(i); });
  if (JSON.stringify(before) === JSON.stringify(after)) return undefined;
  return edited.map((c) => !c.empty);
}
export function mergeV1Channels(lv: V1ReadResult, payload: V1WritePayload): V1Channel[] {
  const chEdits = payload.channels;
  // Each edit carries `src` (its original index) once the list was re-ordered/inserted/deleted; a channel without a src
  // is new and starts from an empty analog channel (the codec lays it on the OEM new-channel record).
  const hasLayout = !!chEdits && (chEdits.length !== lv.channels.length || chEdits.some((e, i) => e.empty || (e.src !== undefined && e.src !== i)) || lv.channels.some((c, i) => c.slotIndex !== undefined && c.slotIndex !== i));
  const blank: V1Channel = { num: 0, name: '', rxMHz: 0, txMHz: 0, modeCode: 0, bwCode: 1, pwCode: 3, rxTone: { type: 'off' }, txTone: { type: 'off' }, colorCode: 1, slot: 0, scanAdd: false };
  // The renderer numbers `src` by SLOT (holes count — v1ReadPayload places channels at their slots); lv.channels / slotOffsets
  // are indexed by CHANNEL (holes skipped). Translate, or every channel after a hole is paired with its neighbour's record
  // (HW insert→delete test 2026-12-20: neighbouring channels swapped un-sent bytes).
  const lvIdxOfSlot = new Map<number, number>(lv.channels.map((c, i) => [c.slotIndex ?? i, i]));
  const srcIdx = (e: Partial<V1Channel>): number | undefined => (e.src === undefined ? undefined : lvIdxOfSlot.get(e.src));
  return chEdits
    ? (hasLayout ? chEdits.map((e) => { const k = srcIdx(e); return k !== undefined && lv.channels[k] ? lv.channels[k] : blank; }) : lv.channels).map((base, i) => {
      const e = chEdits[i] ?? {};
      if (e.empty) return { ...blank, empty: true };
      return {
        ...base,
        src: hasLayout ? srcIdx(e) : undefined,
        name: e.name ?? base.name, rxMHz: e.rxMHz ?? base.rxMHz, txMHz: e.txMHz ?? base.txMHz,
        modeCode: e.modeCode ?? base.modeCode, bwCode: e.bwCode ?? base.bwCode, pwCode: e.pwCode ?? base.pwCode,   // pwCode was missing → TX Power edits were dropped (fixed 2026-12-19)
        rxTone: e.rxTone ?? base.rxTone, txTone: e.txTone ?? base.txTone,
        colorCode: e.colorCode ?? base.colorCode, slot: e.slot ?? base.slot,
        scanAdd: e.scanAdd ?? base.scanAdd,
        // extended boolean fields (offsets verified / HW round-trip before each is enabled)
        workAlone: e.workAlone ?? base.workAlone,
        relay: e.relay ?? base.relay, gpsEnable: e.gpsEnable ?? base.gpsEnable, txGps: e.txGps ?? base.txGps,
        tot: e.tot ?? base.tot, voxEnable: e.voxEnable ?? base.voxEnable, voxLevel: e.voxLevel ?? base.voxLevel,
        dmrMode: e.dmrMode ?? base.dmrMode, rxGpsInfo: e.rxGpsInfo ?? base.rxGpsInfo, txAuthDigital: e.txAuthDigital ?? base.txAuthDigital,
        txAuthority: e.txAuthority ?? base.txAuthority, pttId: e.pttId ?? base.pttId, fixedKeyDec: e.fixedKeyDec ?? base.fixedKeyDec,
        rxAllPc: e.rxAllPc ?? base.rxAllPc, promiscuous: e.promiscuous ?? base.promiscuous, promiscuousMode: e.promiscuousMode ?? base.promiscuousMode, gpsTiming: e.gpsTiming ?? base.gpsTiming,
        encFamily: e.encFamily ?? base.encFamily, aesVariant: e.aesVariant ?? base.aesVariant, encKey: e.encKey ?? base.encKey,
        contact: e.contact ?? base.contact, killCode: e.killCode ?? base.killCode, wakeCode: e.wakeCode ?? base.wakeCode,
        gpsContact: e.gpsContact ?? base.gpsContact, idSetting: e.idSetting ?? base.idSetting,
        dtmfEnable: e.dtmfEnable ?? base.dtmfEnable, dtmfSignal: e.dtmfSignal ?? base.dtmfSignal,
        rxGroup: (e as any).rxGroupMembers ?? base.rxGroup,   // renderer sends members as rxGroupMembers
      };
    })
    : lv.channels;
}

