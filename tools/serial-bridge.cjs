"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// tools/serial-bridge.ts
var import_serialport = require("serialport");
var net = __toESM(require("net"));
var fs = __toESM(require("fs"));
var path = __toESM(require("path"));
var RADIO = process.env.RADIO_PORT || "/dev/cu.usbserial-210";
var BAUD = Number(process.env.RADIO_BAUD || 12e4);
var TCP_PORT = Number(process.env.BRIDGE_PORT || 7777);
var LOG = path.join(__dirname, "capture.log");
var log = fs.createWriteStream(LOG, { flags: "a" });
function stamp(dir, buf) {
  const t = (/* @__PURE__ */ new Date()).toISOString().slice(11, 23);
  const hex = [...buf].map((b) => b.toString(16).padStart(2, "0")).join(" ");
  const asc = [...buf].map((b) => b >= 32 && b < 127 ? String.fromCharCode(b) : ".").join("");
  const line = `${t} ${dir} [${buf.length}] ${hex}   |${asc}|`;
  log.write(line + "\n");
  console.log(line);
}
var radio = new import_serialport.SerialPort({ path: RADIO, baudRate: BAUD, dataBits: 8, parity: "none", stopBits: 1, rtscts: false, autoOpen: false });
var sock = null;
radio.on("data", (d) => {
  stamp("RADIO2PC", d);
  if (sock) sock.write(d);
});
radio.open((err) => {
  if (err) {
    console.error("RADIO OPEN FAIL:", err.message);
    process.exit(1);
  }
  radio.set({ dtr: true, rts: true }, () => {
  });
  console.log(`[bridge] radio ${RADIO} @ ${BAUD}, DTR/RTS high.`);
  connect2();
});
function connect2() {
  const s = net.connect(TCP_PORT, "127.0.0.1");
  s.setNoDelay(true);
  s.on("connect", () => {
    sock = s;
    console.log("[bridge] connected to VM serial :" + TCP_PORT);
  });
  s.on("data", (d) => {
    stamp("PC2RADIO", d);
    radio.write(d);
  });
  s.on("close", () => {
    sock = null;
    console.log("[bridge] VM serial closed; retrying in 1s");
    setTimeout(connect2, 1e3);
  });
  s.on("error", () => {
  });
}
