// moto_reenum — macOS-only helper for Massi CPS.
//
// Some first-gen MOTOTRBO radios (older firmware, e.g. R01.06.x) enumerate their
// RNDIS programming interface at USB *full-speed*. On Apple-Silicon Macs macOS can
// leave such a device wedged in a half-failed enumeration: it answers descriptor
// reads but STALLs SET_CONFIGURATION (kUSBHostReturnPipeStalled 0xe0005000), so no
// host software — Massi, node-usb, or otherwise — can open the link.
//
// A single IOKit USBDeviceReEnumerate (a software unplug/replug) resets macOS's
// state machine; on the clean re-enumeration the device configures normally and
// the whole RNDIS link works. This helper performs exactly that, and NO MORE:
// it never sends radio application data, never touches firmware/flash. It is a
// no-op on a radio that is already configured (e.g. the high-speed units).
//
// Exit: 0 = device configured (either already, or after re-enumerate)
//       2 = no 0cad device present   3 = still not configurable after re-enumerate
//
// Built by build.mjs on macOS into dist/native/moto_reenum (universal).
//   cc -arch arm64 -arch x86_64 native/moto_reenum.c \
//      -framework IOKit -framework CoreFoundation -o dist/native/moto_reenum
#include <stdio.h>
#include <unistd.h>
#include <IOKit/IOKitLib.h>
#include <IOKit/IOCFPlugIn.h>
#include <IOKit/usb/IOUSBLib.h>
#include <CoreFoundation/CoreFoundation.h>

#define VID 0x0cad

static IOUSBDeviceInterface500 **findDev(void) {
  io_iterator_t it;
  if (IOServiceGetMatchingServices(kIOMainPortDefault, IOServiceMatching(kIOUSBDeviceClassName), &it) != KERN_SUCCESS)
    return NULL;
  io_service_t svc; IOUSBDeviceInterface500 **dev = NULL;
  while ((svc = IOIteratorNext(it))) {
    IOCFPlugInInterface **plug = NULL; SInt32 sc;
    if (IOCreatePlugInInterfaceForService(svc, kIOUSBDeviceUserClientTypeID, kIOCFPlugInInterfaceID, &plug, &sc) == KERN_SUCCESS && plug) {
      (*plug)->QueryInterface(plug, CFUUIDGetUUIDBytes(kIOUSBDeviceInterfaceID500), (LPVOID *)&dev);
      IODestroyPlugInInterface(plug);
      if (dev) {
        UInt16 vid = 0; (*dev)->GetDeviceVendor(dev, &vid);
        if (vid == VID) { IOObjectRelease(svc); IOObjectRelease(it); return dev; }
        (*dev)->Release(dev); dev = NULL;
      }
    }
    IOObjectRelease(svc);
  }
  IOObjectRelease(it);
  // Fallback (2026-12-22, XPR 6550 on R01.12.17): a wedged full-speed radio can be MISSING from IOServiceGetMatchingServices
  // (same blind spot as node-usb) while it is present on the IOUSB registry plane — walk the plane like moto_fzbridge does.
  if (IORegistryCreateIterator(kIOMainPortDefault, kIOUSBPlane, kIORegistryIterateRecursively, &it) != KERN_SUCCESS) return NULL;
  io_registry_entry_t e;
  while ((e = IOIteratorNext(it))) {
    CFTypeRef v = IORegistryEntryCreateCFProperty(e, CFSTR("idVendor"), kCFAllocatorDefault, 0); long vid = -1;
    if (v) { if (CFGetTypeID(v) == CFNumberGetTypeID()) CFNumberGetValue(v, kCFNumberLongType, &vid); CFRelease(v); }
    if (vid == VID) {
      IOCFPlugInInterface **plug = NULL; SInt32 sc;
      if (IOCreatePlugInInterfaceForService(e, kIOUSBDeviceUserClientTypeID, kIOCFPlugInInterfaceID, &plug, &sc) == KERN_SUCCESS && plug) {
        (*plug)->QueryInterface(plug, CFUUIDGetUUIDBytes(kIOUSBDeviceInterfaceID500), (LPVOID *)&dev);
        IODestroyPlugInInterface(plug);
        if (dev) { IOObjectRelease(e); IOObjectRelease(it); return dev; }
      }
    }
    IOObjectRelease(e);
  }
  IOObjectRelease(it);
  return NULL;
}

// Open device, try to configure, return 1 if GetConfiguration()==1.
static int configured(IOUSBDeviceInterface500 **dev) {
  if ((*dev)->USBDeviceOpenSeize(dev) != kIOReturnSuccess) return 0;
  (*dev)->SetConfiguration(dev, 1);
  UInt8 cur = 0xff; (*dev)->GetConfiguration(dev, &cur);
  (*dev)->USBDeviceClose(dev);
  return cur == 1;
}

int main(void) {
  IOUSBDeviceInterface500 **dev = findDev();
  if (!dev) { printf("moto_reenum: no 0cad device present\n"); return 2; }

  if (configured(dev)) { printf("moto_reenum: already configured (no-op)\n"); (*dev)->Release(dev); return 0; }

  // Wedged: force a clean re-enumeration.
  if ((*dev)->USBDeviceOpenSeize(dev) == kIOReturnSuccess) {
    IOReturn r = (*dev)->USBDeviceReEnumerate(dev, 0);
    printf("moto_reenum: USBDeviceReEnumerate -> 0x%08x\n", r);
    (*dev)->USBDeviceClose(dev);
  }
  (*dev)->Release(dev);

  // Wait for it to detach and re-attach, then confirm it configures.
  for (int i = 0; i < 12; i++) {
    usleep(500000);
    IOUSBDeviceInterface500 **d = findDev();
    if (!d) continue;
    int ok = configured(d);
    (*d)->Release(d);
    if (ok) { printf("moto_reenum: re-enumerated + configured (%d ms)\n", (i + 1) * 500); return 0; }
  }
  printf("moto_reenum: still not configurable after re-enumerate\n");
  return 3;
}
