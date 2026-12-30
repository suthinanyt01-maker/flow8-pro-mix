import CoreBluetooth
import Foundation
import WebKit

/// Native iOS/iPadOS CoreBluetooth bridge for Behringer FLOW 8.
/// Unconditionally forwards ALL `didUpdateValueFor` frames to JavaScript even though
/// FLOW 8 omits the standard 0x2902 CCCD descriptor (bypassing the Web Bluetooth / Bluefy block).
final class Flow8BleBridge: NSObject, WKScriptMessageHandler {
    static let serviceUUID = CBUUID(string: "14839AD4-8D7E-415C-9A42-167340CF2339")
    static let charUUID = CBUUID(string: "0034594A-A8E7-4B1A-A6B1-CD5243059A57")

    weak var webView: WKWebView?

    private var central: CBCentralManager?
    private var peripheral: CBPeripheral?
    private var characteristic: CBCharacteristic?

    private var authData: Data?
    private var wantsConnection = false
    private var isAuthenticated = false
    private var authWritePending = false
    private var pairingRetryTimer: DispatchWorkItem?
    private var fallbackScanTimer: DispatchWorkItem?

    private var writeQueue: [Data] = []
    private var isWriting = false

    // MARK: - WKScriptMessageHandler

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any],
              let action = body["action"] as? String else { return }

        switch action {
        case "connect":
            if let b64 = body["authB64"] as? String, let data = Data(base64Encoded: b64) {
                self.authData = data
            }
            startConnect()

        case "disconnect":
            stopConnect(userInitiated: true)

        case "write":
            if let b64 = body["b64"] as? String, let data = Data(base64Encoded: b64) {
                enqueueWrite(data)
            }

        default:
            break
        }
    }

    // MARK: - Connection lifecycle

    private func startConnect() {
        wantsConnection = true
        isAuthenticated = false
        authWritePending = false
        cancelTimers()
        writeQueue.removeAll()
        isWriting = false

        if central == nil {
            emitLog("info", "เริ่มต้น CoreBluetooth CentralManager...")
            central = CBCentralManager(delegate: self, queue: .main, options: [
                CBCentralManagerOptionShowPowerAlertKey: true
            ])
            return
        }
        beginScanIfPoweredOn()
    }

    private func stopConnect(userInitiated: Bool) {
        if userInitiated {
            wantsConnection = false
        }
        cancelTimers()
        writeQueue.removeAll()
        isWriting = false
        isAuthenticated = false
        authWritePending = false
        central?.stopScan()
        if let p = peripheral {
            central?.cancelPeripheralConnection(p)
        }
        peripheral = nil
        characteristic = nil
        if userInitiated {
            emitStatus("off", name: nil, detail: nil)
        }
    }

    private func cancelTimers() {
        pairingRetryTimer?.cancel()
        pairingRetryTimer = nil
        fallbackScanTimer?.cancel()
        fallbackScanTimer = nil
    }

    private func beginScanIfPoweredOn() {
        guard let central else { return }
        switch central.state {
        case .poweredOn:
            emitStatus("connecting", name: nil, detail: "กำลังค้นหา Behringer FLOW 8 (CoreBluetooth)...")
            // First check already-connected peripherals exposing the FLOW 8 service
            let existing = central.retrieveConnectedPeripherals(withServices: [Self.serviceUUID])
            if let p = existing.first {
                connectTo(p)
                return
            }
            central.scanForPeripherals(withServices: [Self.serviceUUID], options: [
                CBCentralManagerScanOptionAllowDuplicatesKey: false
            ])
            // Fallback after 2.5s: scan all peripherals matching name prefix "FLOW 8"
            let fb = DispatchWorkItem { [weak self] in
                guard let self, self.wantsConnection, self.peripheral == nil else { return }
                self.central?.scanForPeripherals(withServices: nil, options: nil)
            }
            fallbackScanTimer = fb
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.5, execute: fb)

        case .poweredOff:
            emitLog("err", "กรุณาเปิด Bluetooth บน iPad ก่อนเชื่อมต่อ")
            emitStatus("off", name: nil, detail: nil)

        case .unauthorized:
            emitLog("err", "กรุณาอนุญาตสิทธิ์ Bluetooth ใน Settings > FLOW 8 Pro")
            emitStatus("off", name: nil, detail: nil)

        case .unsupported:
            emitLog("err", "อุปกรณ์นี้ไม่รองรับ Bluetooth LE")
            emitStatus("off", name: nil, detail: nil)

        default:
            break
        }
    }

    private func connectTo(_ p: CBPeripheral) {
        fallbackScanTimer?.cancel()
        fallbackScanTimer = nil
        central?.stopScan()
        peripheral = p
        p.delegate = self
        let name = p.name ?? "FLOW 8 LE"
        emitLog("info", "พบ \(name) — กำลังเชื่อมต่อ...")
        central?.connect(p, options: nil)
    }

    private func sendAuthPacket() {
        guard let p = peripheral, let c = characteristic, let auth = authData else { return }
        authWritePending = true
        p.writeValue(auth, for: c, type: .withResponse)
    }

    private func enqueueWrite(_ data: Data) {
        guard isAuthenticated, peripheral != nil, characteristic != nil else { return }
        writeQueue.append(data)
        drainWriteQueue()
    }

    private func drainWriteQueue() {
        guard !isWriting, let p = peripheral, let c = characteristic else { return }
        guard !writeQueue.isEmpty else { return }
        isWriting = true
        let next = writeQueue.removeFirst()
        let writeType: CBCharacteristicWriteType = c.properties.contains(.write) ? .withResponse : .withoutResponse
        p.writeValue(next, for: c, type: writeType)
        if writeType == .withoutResponse {
            isWriting = false
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.015) { [weak self] in
                self?.drainWriteQueue()
            }
        }
    }

    // MARK: - JS Bridge emitters

    private func emitRx(_ data: Data) {
        let b64 = data.base64EncodedString()
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript("window.__flow8NativeRx && window.__flow8NativeRx('\(b64)');", completionHandler: nil)
        }
    }

    private func emitStatus(_ status: String, name: String?, detail: String?) {
        let jsName = name.map { self.jsQuote($0) } ?? "undefined"
        let jsDetail = detail.map { self.jsQuote($0) } ?? "undefined"
        let script = "window.__flow8NativeStatus && window.__flow8NativeStatus(\(jsQuote(status)), \(jsName), \(jsDetail));"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(script, completionHandler: nil)
        }
    }

    private func emitLog(_ dir: String, _ text: String) {
        let script = "window.__flow8NativeLog && window.__flow8NativeLog(\(jsQuote(dir)), \(jsQuote(text)));"
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript(script, completionHandler: nil)
        }
    }

    private func jsQuote(_ s: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [s]),
              let str = String(data: data, encoding: .utf8),
              str.count >= 2 else { return "\"\"" }
        return String(str.dropFirst().dropLast())
    }
}

// MARK: - CBCentralManagerDelegate

extension Flow8BleBridge: CBCentralManagerDelegate {
    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        let stateName: String
        switch central.state {
        case .poweredOn: stateName = "poweredOn"
        case .poweredOff: stateName = "poweredOff"
        case .unauthorized: stateName = "unauthorized"
        case .unsupported: stateName = "unsupported"
        case .resetting: stateName = "resetting"
        default: stateName = "unknown"
        }
        emitLog("info", "CoreBluetooth state: \(stateName)")
        if wantsConnection && peripheral == nil {
            beginScanIfPoweredOn()
        }
    }

    func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi RSSI: NSNumber) {
        let name = peripheral.name ?? (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? ""
        let advServices = advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID] ?? []
        let matches = name.uppercased().contains("FLOW 8") || advServices.contains(Self.serviceUUID)
        if matches && self.peripheral == nil {
            connectTo(peripheral)
        }
    }

    func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        emitLog("info", "GATT เชื่อมต่อแล้ว — กำลังค้นหา Service FLOW 8")
        peripheral.discoverServices([Self.serviceUUID])
    }

    func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
        emitLog("err", "เชื่อมต่อไม่สำเร็จ: \(error?.localizedDescription ?? "unknown")")
        self.peripheral = nil
        if wantsConnection {
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.0) { [weak self] in
                self?.beginScanIfPoweredOn()
            }
        } else {
            emitStatus("off", name: nil, detail: nil)
        }
    }

    func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        cancelTimers()
        self.peripheral = nil
        self.characteristic = nil
        self.isAuthenticated = false
        self.authWritePending = false
        self.writeQueue.removeAll()
        self.isWriting = false

        if wantsConnection {
            emitLog("info", "Bluetooth หลุดการเชื่อมต่อ กำลังเชื่อมต่อใหม่...")
            emitStatus("connecting", name: nil, detail: nil)
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.8) { [weak self] in
                self?.beginScanIfPoweredOn()
            }
        } else {
            emitStatus("off", name: nil, detail: nil)
        }
    }
}

// MARK: - CBPeripheralDelegate

extension Flow8BleBridge: CBPeripheralDelegate {
    func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        if let err = error {
            emitLog("err", "Discover services error: \(err.localizedDescription)")
            return
        }
        guard let svc = peripheral.services?.first(where: { $0.uuid == Self.serviceUUID }) else {
            emitLog("err", "ไม่พบ Service FLOW 8")
            return
        }
        peripheral.discoverCharacteristics([Self.charUUID], for: svc)
    }

    func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        if let err = error {
            emitLog("err", "Discover characteristics error: \(err.localizedDescription)")
            return
        }
        guard let c = service.characteristics?.first(where: { $0.uuid == Self.charUUID }) else {
            emitLog("err", "ไม่พบ Characteristic FLOW 8")
            return
        }
        self.characteristic = c
        // Enable notifications right away AND send 0x39 auth packet
        peripheral.setNotifyValue(true, for: c)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { [weak self] in
            self?.sendAuthPacket()
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
        // FLOW 8 omits CCCD 0x2902 so CoreBluetooth may report an error here even though
        // incoming ATT notifications still arrive via didUpdateValueFor!
        if let err = error {
            emitLog("info", "CoreBluetooth notify note (ปกติสำหรับ FLOW 8): \(err.localizedDescription)")
        } else {
            emitLog("info", "CoreBluetooth Notifications active (isNotifying=\(characteristic.isNotifying))")
        }
    }

    func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
        if authWritePending {
            authWritePending = false
            if let err = error {
                // Mixer rejected unpaired clientId -> wait for MENU > PAIRING > PAIR APP
                emitLog("info", "รอจับคู่บนเครื่อง FLOW 8: กด MENU > PAIRING > PAIR APP (\(err.localizedDescription))")
                emitStatus("pairing", name: peripheral.name ?? "FLOW 8 LE", detail: nil)
                let retry = DispatchWorkItem { [weak self] in
                    guard let self, self.wantsConnection, !self.isAuthenticated else { return }
                    self.sendAuthPacket()
                }
                pairingRetryTimer?.cancel()
                pairingRetryTimer = retry
                DispatchQueue.main.asyncAfter(deadline: .now() + 2.2, execute: retry)
                return
            }

            // Auth succeeded! Re-assert setNotifyValue(true) after auth (per BLELink.swift) and mark connected
            isAuthenticated = true
            let name = peripheral.name ?? "FLOW 8 LE"
            emitLog("tx", "BLE 0x39 HandshakeClient — ยืนยันตัวตนสำเร็จ!")
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in
                guard let self, let p = self.peripheral, let c = self.characteristic else { return }
                p.setNotifyValue(true, for: c)
                self.emitStatus("connected", name: name, detail: nil)
            }
            return
        }

        // Normal command write completed -> drain next queued write
        isWriting = false
        if let err = error {
            emitLog("err", "BLE write error: \(err.localizedDescription)")
        }
        drainWriteQueue()
    }

    func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        // CRITICAL: Forward ALL incoming packets unconditionally without checking `characteristic.isNotifying`!
        guard error == nil, let value = characteristic.value, !value.isEmpty else { return }
        emitRx(value)
    }
}
