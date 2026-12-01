# Printer connection setup (YAMY RP21)

## What this update supports

- Windows Chrome/Edge: experimental direct ESC/POS output through the Web Serial API, if Windows exposes the paired RP21 Bluetooth SPP connection as a selectable COM/serial port.
- Other browsers/devices: the existing browser/system print window remains the fallback.
- Android PWA: direct Bluetooth Classic SPP is not available to ordinary browser JavaScript. A native Android wrapper/bridge is still required for one-tap direct Bluetooth printing.

## Windows setup

1. Confirm the RP21 actually has its optional Bluetooth module.
2. Pair the printer in Windows Bluetooth settings.
3. In Windows Bluetooth device/advanced COM port settings, identify the printer's outgoing serial COM port (if Windows creates one).
4. Open the POS over HTTPS in a supported Chrome or Edge browser.
5. Open Settings > Printer and Receipts > Connect Bluetooth / Serial Printer.
6. Choose the RP21's outgoing COM port in the browser chooser.
7. Tap Test Print. If it does not print, disconnect and use the device's normal print option while checking the printer's serial settings/driver with the seller.

The current direct serial profile opens at 9600 baud, 8 data bits, no parity, 1 stop bit. Some RP21 variants or COM adapters may use different settings. This is an initial profile, not a verified setting for every RP21 unit.

## Android

Use the existing system print flow for now. Android direct Bluetooth Classic SPP requires a native Android component with Bluetooth permissions and a JavaScript bridge; this repository currently contains a browser PWA and no native Android project. Do not show a successful direct-connection state on Android.

## Important limitations

- Bluetooth is optional on the RP21; a USB-only unit cannot be connected wirelessly.
- Web Serial support depends on browser, OS, secure HTTPS context, and whether the Bluetooth COM port is exposed to the browser.
- Direct serial output is plain-text ESC/POS with 58mm-oriented line wrapping. Verify receipt alignment, supported characters, and paper feed on the actual unit before routine use.
- The direct path sends no cutter command (the RP21 manual describes manual tear-off).
- Sales, payments, inventory, and accounting data flows are not changed by this feature.
- No real printer hardware test has been performed as part of this code change.
