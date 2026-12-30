import Capacitor
import Foundation
import Darwin

final class BastyonBridgeViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(IpfsLanPlugin())
    }
}

// Discover only the advertised peer and certificate. No file metadata enters Bonjour.
@objc(IpfsLanPlugin)
final class IpfsLanPlugin: CAPPlugin, CAPBridgedPlugin, NetServiceBrowserDelegate, NetServiceDelegate {
    let identifier = "IpfsLanPlugin"
    let jsName = "IpfsLan"
    let pluginMethods: [CAPPluginMethod] = [CAPPluginMethod(name: "discover", returnType: CAPPluginReturnPromise)]

    private var browser: NetServiceBrowser?
    private var services = [NetService]()
    private var pending = [CAPPluginCall]()
    private var addresses = Set<String>()

    @objc func discover(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.pending.append(call)
            guard self.browser == nil else { return }
            guard Self.wifi() != nil else { self.finish(); return }
            let search = NetServiceBrowser()
            self.browser = search
            search.delegate = self
            search.searchForServices(ofType: "_bst-ipfs._udp.", inDomain: "local.")
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.2) { [weak self, weak search] in
                guard let search = search, self?.browser === search else { return }
                self?.finish()
            }
        }
    }

    private func finish() {
        browser?.delegate = nil
        browser?.stop()
        browser = nil
        for service in services {
            service.delegate = nil
            service.stop()
        }
        services.removeAll()
        let result = Array(addresses.prefix(4))
        addresses.removeAll()
        for call in pending { call.resolve(["addresses": result]) }
        pending.removeAll()
    }

    func netServiceBrowser(_ browser: NetServiceBrowser, didNotSearch errorDict: [String: NSNumber]) {
        if self.browser === browser { finish() }
    }

    func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        guard self.browser === browser, services.count < 8, service.name.hasPrefix("bst-") else { return }
        services.append(service)
        service.delegate = self
        service.resolve(withTimeout: 2)
    }

    func netServiceDidResolveAddress(_ sender: NetService) {
        guard services.contains(where: { $0 === sender }), (1024...65535).contains(sender.port),
              let txt = sender.txtRecordData(), let (local, mask) = Self.wifi() else { return }
        let attrs = NetService.dictionary(fromTXTRecord: txt)
        guard let id = attrs["id"], let cert = attrs["cert"],
              let peer = String(data: id, encoding: .ascii),
              let hash = String(data: cert, encoding: .ascii),
              peer.range(of: "^[1-9A-HJ-NP-Za-km-z]{32,64}$", options: .regularExpression) != nil,
              hash.range(of: "^uEi[A-Za-z0-9_-]{44}$", options: .regularExpression) != nil else { return }
        for data in sender.addresses ?? [] where data.count == MemoryLayout<sockaddr_in>.size {
            var addr = sockaddr_in()
            _ = withUnsafeMutableBytes(of: &addr) { data.copyBytes(to: $0) }
            guard addr.sin_family == AF_INET else { continue }
            let remote = addr.sin_addr.s_addr
            guard remote != local, (local & mask) == (remote & mask),
                  Self.isPrivate(remote) else { continue }
            var text = [CChar](repeating: 0, count: Int(INET_ADDRSTRLEN))
            guard inet_ntop(AF_INET, &addr.sin_addr, &text, socklen_t(text.count)) != nil else { continue }
            addresses.insert("/ip4/\(String(cString: text))/udp/\(sender.port)/webrtc-direct/certhash/\(hash)/p2p/\(peer)")
        }
    }

    private static func isPrivate(_ address: UInt32) -> Bool {
        let ip = UInt32(bigEndian: address)
        return ip >> 24 == 10 || ip >> 20 == 0xac1 || ip >> 16 == 0xc0a8
    }

    private static func wifi() -> (UInt32, UInt32)? {
        var first: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&first) == 0, let head = first else { return nil }
        defer { freeifaddrs(head) }
        var cursor = first
        while let item = cursor?.pointee {
            cursor = item.ifa_next
            guard String(cString: item.ifa_name) == "en0",
                  let addr = item.ifa_addr, addr.pointee.sa_family == AF_INET,
                  let netmask = item.ifa_netmask else { continue }
            let ip = addr.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { $0.pointee.sin_addr.s_addr }
            let mask = netmask.withMemoryRebound(to: sockaddr_in.self, capacity: 1) { $0.pointee.sin_addr.s_addr }
            if isPrivate(ip), mask.nonzeroBitCount >= 8 { return (ip, mask) }
        }
        return nil
    }
}
